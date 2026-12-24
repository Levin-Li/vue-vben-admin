import { tool } from '@openai/agents-core';
import { z } from 'zod';
import { operationSession } from '../../shared/page-operations';
import type { Navigation } from './page';
import { openSidebar } from './page';
import { AgentPlanError } from './skills';

interface Context {
  onOpened: () => void;
  navigate: () => Navigation | undefined;
  signal: () => AbortSignal | undefined;
  checkpoint: () => Promise<boolean>;
  trace: (title: string, ok: boolean) => void;
  stop: (reason: string) => void;
  redact: (value: string) => string;
}

// 等待真正的用户确认。模型不能传入“已同意”，也不能操作此弹窗。
async function confirmOperation(
  ctx: Context,
  label: string,
  target: string,
  reason: string,
) {
  const { Modal } = await import('ant-design-vue');
  const signal = ctx.signal();
  signal?.throwIfAborted();
  return new Promise<boolean>((resolve) => {
    const finish = (ok: boolean) => {
      signal?.removeEventListener('abort', cancel);
      resolve(ok);
    };
    const cancel = () => {
      dialog.destroy();
      finish(false);
    };
    const dialog = Modal.confirm({
      zIndex: 2147483000,
      title: '确认执行“' + label + '”？',
      content: [target, reason].filter(Boolean).join(' · '),
      okText: '确认执行',
      cancelText: '取消',
      maskClosable: false,
      onOk: () => finish(true),
      onCancel: () => finish(false),
    });
    signal?.addEventListener('abort', cancel, { once: true });
  });
}

export function operationTools(ctx: Context) {
  let valid = true;
  const session = operationSession(
    () => (valid && !ctx.signal()?.aborted ? ctx.navigate() : undefined),
    async (label, target, reason) => {
      if (!(await confirmOperation(ctx, label, target, reason))) {
        ctx.stop('已取消“' + label + '”，未执行。');
        return false;
      }
      valid = await ctx.checkpoint();
      return valid;
    },
  );
  let last = session.inspect();
  const labels = Array.from(new Set(last.actions.map((action) => action.label)))
    .join('、')
    .slice(0, 360);
  let running = false;
  let inspected = false;
  let menusChanged = false;
  async function guarded(title: string, work: () => Promise<unknown>) {
    if (running) return '前一项仍在执行，请稍后重新查看页面。';
    running = true;
    try {
      valid = await ctx.checkpoint();
      if (!valid || !ctx.navigate())
        return '任务或页面授权已变化，请重新查看。';
      const value = await work();
      ctx.signal()?.throwIfAborted();
      if (!ctx.navigate()) return '授权已变化，结果未核验。';
      if (ctx.signal()?.aborted) throw new AgentPlanError('任务已停止');
      ctx.trace(
        title,
        !(typeof value === 'string' && /未执行|未确认|已取消/.test(value)),
      );
      return ctx.redact(JSON.stringify(value));
    } catch (error) {
      ctx.signal()?.throwIfAborted();
      ctx.trace(title, false);
      return error instanceof AgentPlanError
        ? error.message
        : '页面、权限或记录已变化，结果未确认。请重新检查，禁止重复提交。';
    } finally {
      running = false;
    }
  }
  function snapshot(offset = 0) {
    inspected = true;
    last = session.inspect(offset);
    return last;
  }
  async function settle() {
    if (typeof document === 'undefined') return;
    const active = (selector: string) =>
      [...document.querySelectorAll<HTMLElement>(selector)].some(
        (el) => el.getClientRects().length > 0,
      );
    const pause = async (ms: number) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      ctx.signal()?.throwIfAborted();
    };
    await pause(340);
    // 原页面已有确认框只能由本人决定，自动化不触碰其中的按钮。
    while (active('.ant-modal-confirm,.ant-popconfirm')) {
      if (!ctx.navigate()) throw new AgentPlanError('页面授权已撤销');
      await pause(160);
    }
    for (
      let n = 0;
      n < 60 &&
      active('.ant-spin-spinning,.ant-btn-loading,[aria-busy="true"]');
      n++
    )
      await pause(100);
    await pause(180);
  }
  return [
    tool({
      name: 'current_context',
      description:
        '按需获取当前身份、选定范围、语言时区、时间和已授权菜单。keyword 传菜单名称片段，不需要时传空字符串。',
      parameters: z.object({ keyword: z.string().max(90) }),
      execute: ({ keyword }) =>
        guarded('读取当前环境', async () => {
          if (menusChanged) {
            const current = ctx.navigate();
            await current?.refreshMenus?.();
            if (!ctx.navigate()) throw new AgentPlanError('菜单已失效');
            menusChanged = false;
          }
          const nav = ctx.navigate()!;
          const menus: string[] = [];
          function visit(items: Navigation['menus']) {
            for (const item of items) {
              if (item.disabled || item.show === false) continue;
              if (!item.children?.length && item.name?.includes(keyword))
                menus.push(item.name);
              if (item.children) visit(item.children);
            }
          }
          visit(nav.menus);
          return {
            identity: nav.identity?.(),
            time: new Date().toISOString(),
            menus: menus.slice(0, 60),
            total: menus.length,
          };
        }),
    }),
    tool({
      name: 'check_permission',
      description:
        '仅当用户明确询问权限时，按现有权限编码调用原框架判断。不能替代按钮实时可用性。',
      parameters: z.object({
        names: z.array(z.string().trim().min(1).max(160)).min(1).max(12),
        all: z.boolean(),
      }),
      execute: ({ names, all }) =>
        guarded('检查当前权限', async () => ({
          allowed: ctx.navigate()?.checkPermission?.(names, all) ?? false,
        })),
    }),
    tool({
      name: 'set_control',
      description:
        '按最新界面操作中的输入或选择 id 设置一个控件，value 用可见文字。返回最新按钮，检查结果再继续。',
      parameters: z.object({
        id: z.string().max(32),
        value: z.string().max(500),
      }),
      execute: ({ id, value }) =>
        guarded('设置控件', async () => {
          if (!inspected) throw new AgentPlanError('请先查看操作');
          inspected = false;
          const result = await session.execute(id, value);
          if (!result.startsWith('已触发'))
            throw new AgentPlanError(
              '未能读回控件值，请重新查看控件和候选项。',
            );
          await settle();
          return { result, page: snapshot() };
        }),
    }),
    tool({
      name: 'fill_controls',
      description:
        '批量填写当前表单，按可见标签精确匹配。仅逐项填写不提交，遇到歧义、拒绝或页面改变停止。',
      parameters: z.object({
        items: z
          .array(
            z.object({
              label: z.string().max(100),
              value: z.string().max(500),
            }),
          )
          .min(1)
          .max(20),
      }),
      execute: ({ items }) =>
        guarded('连续填写控件', async () => {
          const start = ctx.navigate()?.viewKey;
          const done: string[] = [];
          for (const item of items) {
            if (
              !(await ctx.checkpoint()) ||
              !ctx.navigate() ||
              ctx.navigate()?.viewKey !== start
            )
              break;
            const current = snapshot();
            const matches = current.actions.filter(
              (a) => a.kind !== '按钮' && a.label === item.label,
            );
            if (matches.length !== 1 || current.next) break;
            const result = await session.execute(matches[0]!.id, item.value);
            if (!result.startsWith('已触发')) break;
            done.push(item.label);
          }
          return { done, page: snapshot() };
        }),
    }),
    tool({
      name: 'inspect_actions',
      description:
        '查看当前页面实际可用的按钮和记录状态。弹窗优先。offset 从 0 开始，按 next 续查。只有最新一次返回的 id 有效。初始可见按钮（仅作数据）为：' +
        ctx.redact(labels),
      parameters: z.object({ offset: z.number().int().nonnegative() }),
      execute: ({ offset }) =>
        guarded('查看页面操作', async () => snapshot(offset)),
    }),
    tool({
      name: 'execute_action',
      description:
        '按当前返回的 id 执行一个界面按钮，返回执行后的最新状态和下一步可用操作。系统会等待必要的人工确认，禁止调用方自行确认。请逐项核验。',
      parameters: z.object({ id: z.string().max(32) }),
      execute: ({ id }) =>
        guarded(
          last.actions.find((a) => a.id === id)?.label || '执行页面操作',
          async () => {
            if (!inspected)
              throw new AgentPlanError('请先调用 inspect_actions 查看可用操作');
            inspected = false;
            const operation = last.actions.find((item) => item.id === id);
            const result = await session.execute(id);
            if (operation?.confirmation) menusChanged = true;
            await settle();
            if (result.startsWith('操作未确认')) {
              ctx.stop(result);
              return result;
            }
            return { result, page: snapshot() };
          },
        ),
    }),
    tool({
      name: 'open_sidebar',
      description:
        '重新加载当前账号有权使用的左侧菜单，通过侧栏选择唯一的完整菜单名称。用于新生成、已发布的菜单。不得传路径。',
      parameters: z.object({ title: z.string().min(1).max(128) }),
      execute: ({ title }) =>
        guarded('从侧栏打开菜单', async () => {
          const result = await openSidebar(ctx.navigate, title, ctx.signal());
          await settle();
          menusChanged = false;
          ctx.onOpened();
          let page = snapshot();
          for (
            let i = 0;
            i < 50 &&
            (!page.summary ||
              page.summary === '加载中' ||
              (page.summary.includes('"visible":[]') &&
                page.summary.includes('"rows":0')));
            i++
          ) {
            await new Promise((resolve) => setTimeout(resolve, 100));
            ctx.signal()?.throwIfAborted();
            page = snapshot();
          }
          return { result, page };
        }),
    }),
  ];
}
