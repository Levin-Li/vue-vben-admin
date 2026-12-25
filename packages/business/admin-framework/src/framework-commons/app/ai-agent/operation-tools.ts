import { ordinaryAgentConfirmation, recordAgentManualConfirmation, withAgentOperation } from '../../agent-operation-policy';
import type { TaskAuthorization } from './authorization';
import { h } from 'vue';
import { tool } from '@openai/agents-core';
import { z } from 'zod';
import { operationSession } from '../../shared/page-operations';
import type { Navigation } from './page';
import { exclusive, taskJournal, watchDecision } from './action-task';
import { canOperateCurrent, directory, openSidebar, pageLoading } from './page';
import {
  actionStage,
  observeReceipts,
  type ObservedPage,
  type executionGoal,
} from './mission';
import { AgentPlanError } from './skills';

interface Context {
  authorization?: TaskAuthorization;
  provideObservation?: (observe: () => Promise<string>) => void;
  goal?: ReturnType<typeof executionGoal>;
  generation?: () => number;
  onErrors?: (items: string[]) => void;
  queueImage?: (image: string, verify: () => Promise<void>) => void;
  navigate: () => Navigation | undefined;
  signal: () => AbortSignal | undefined;
  checkpoint: () => Promise<boolean>;
  trace: (
    title: string,
    ok: boolean,
    uncertain?: boolean,
    detail?: string,
  ) => void;
  stop: (reason: string) => void;
  redact: (value: string) => string;
}

// 等待真正的用户确认。模型不能传入“已同意”，也不能操作此弹窗。
async function confirmOperation(
  ctx: Context,
  label: string,
  reason: string,
  image?: string,
) {
  const nav = ctx.navigate();
  const resource = nav?.resolve?.(nav.path)?.resource || nav?.path || '';
  ctx.authorization?.assert(resource, label);
  const ordinary = !image && ordinaryAgentConfirmation(resource, label);
  if (ordinary && ctx.authorization?.automatic(resource, label)) {
    return ctx.checkpoint();
  }
  const { Modal } = await import('ant-design-vue');
  const signal = ctx.signal();
  signal?.throwIfAborted();
  return new Promise<boolean>((resolve) => {
    let accepted = false;
    let task = false;
    const cancel = () => {
      accepted = false;
      modal.destroy();
      resolve(false);
    };
    const modal = Modal.confirm({
      zIndex: 2147483000,
      title: image ? '仅分享这张图给当前模型？' : '确认操作“' + label + '”？',
      content: image
        ? h('div', [
            h('p', reason),
            h('img', {
              src: image,
              alt: '待分享局部图像',
              style: 'max-width:100%',
            }),
          ])
        : h('div', [h('p', reason), ...(ordinary && ctx.authorization ? [h('label', { style: 'display:flex;gap:.5rem;align-items:center' }, [h('input', { type:'checkbox', onChange: (event: Event) => { task = (event.target as HTMLInputElement).checked; } }), h('span', '\u81ea\u52a8\u6388\u6743\u672c\u4efb\u52a1')])] : [])]),
      okText: image ? '分享一次' : '确认执行',
      cancelText: '取消',
      maskClosable: false,
      onOk: () => {
        accepted = true;
        if (task) ctx.authorization?.grant();
        recordAgentManualConfirmation(label + ' ' + reason, resource);
      },
      onCancel: () => {
        accepted = false;
      },
      afterClose: () => {
        signal?.removeEventListener('abort', cancel);
        if (!accepted) ctx.stop('已取消，没有继续操作');
        resolve(accepted);
      },
    });
    signal?.addEventListener('abort', cancel, { once: true });
  });
}

export function operationTools(ctx: Context) {
  const goal = ctx.goal;
  let receipts: ReturnType<typeof observeReceipts> | undefined;
  let surface = '';
  const initialValues = new WeakMap<HTMLElement, unknown>();
  let editRevision = 0,
    visit = 0;
  const stalled = new Set<string>();
  const dialogs = new WeakMap<Element, number>();
  let serial = 0;
  function interactionKey(item: Item, ref: string) {
    if (/^返回(?!.*(?:保存|提交|删除|发布|审核|并))/.test(item.label))
      return visit;
    if (actionStage(item.label) === '保存') return editRevision;
    if (/^(?:＋|\+)\s*/.test(item.label)) return editRevision;
    const el = (
      ref.startsWith('ui') ? fallback?.binding(ref) : session.binding(ref)
    )?.element;
    const dialog = el?.closest('[role=dialog],.ant-modal,.ant-drawer-content');
    if (!dialog || actionStage(item.label)) return;
    if (!dialogs.has(dialog)) dialogs.set(dialog, ++serial);
    return dialogs.get(dialog);
  }
  let valid = true;
  const journal = taskJournal();
  let decision: ReturnType<typeof watchDecision> | undefined;
  let signature = '';
  const start = (write: boolean) => {
    if (!valid || ctx.signal()?.aborted || !authorized())
      throw new AgentPlanError('页面授权失效');
    if (write) journal.begin(signature);
    decision = watchDecision();
  };
  const scope = ctx.navigate()?.scope?.();
  function authorized() {
    const nav = ctx.navigate();
    if (nav && scope === nav.scope?.() && canOperateCurrent(nav)) return nav;
  }
  const session = operationSession(
    () => (valid && !ctx.signal()?.aborted ? authorized() : undefined),
    async (label, target, reason) => {
      if (
        !(await confirmOperation(
          ctx,
          label,
          [target, reason].filter(Boolean).join(' · '),
        ))
      )
        return false;
      valid = await ctx.checkpoint();
      return valid;
    },
    (a) => start(!a.readOnly || !!a.confirm),
  );
  let fallback:
    | ReturnType<typeof import('./interface-fallback').interfaceSession>
    | undefined;
  async function observer() {
    const { interfaceSession } = await import('./interface-fallback');
    return (fallback ??= interfaceSession({
      navigate: authorized,
      covered: session.covered,
      beforeRun: (kind) => start(!['输入', '选择'].includes(kind)),
      ready: async () => !ctx.signal()?.aborted && (await ctx.checkpoint()),
      confirm: (name, reason) => confirmOperation(ctx, name, reason),
      share: (uri) =>
        confirmOperation(
          ctx,
          '',
          '请检查整张图，确认没有凭据或敏感信息。仅支持能够接收图片的模型。',
          uri,
        ),
      send: ctx.queueImage,
    }));
  }
  type Item = {
    id: string;
    label: string;
    kind: string;
    target?: string;
    confirmation?: boolean;
    [key: string]: unknown;
  };
  const prefix = crypto.randomUUID().slice(0, 8) + '-';
  const references = new Map<string, string>();
  let current: Item[] = [];
  let generation = ctx.generation?.();
  let previous = '',
    revision = 0,
    lastView: string | undefined;
  const fail = (reason: string): never => {
    throw new AgentPlanError(reason);
  };
  async function checkpoint() {
    ctx.signal()?.throwIfAborted();
    valid = await ctx.checkpoint();
    if (generation !== ctx.generation?.()) {
      current = [];
      generation = ctx.generation?.();
      previous = '';
    }
    if (!valid || !ctx.navigate() || ctx.navigate()?.scope?.() !== scope) {
      current = [];
      fail('指令或授权已变化，请按最新要求重新观察');
    }
  }
  let lastAction = '',
    dialogTitle = '',
    pageTitle = '',
    actions: string[] = [];
  function describe(title: string) {
    const nav = ctx.navigate();
    const page =
      nav &&
      (directory(nav, true).get(nav.path) ?? nav.resolve?.(nav.path)?.title);
    if (title.startsWith('打开菜单 · ')) return title;
    const same = nav && lastView === nav.viewKey;
    const location = page || (same && pageTitle);
    return [
      location && safeLabel(location),
      same && dialogTitle && safeLabel(dialogTitle),
      title,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  function safeLabel(label: string) {
    return /密码|凭据|令牌|签名|验证码|密钥|token|password|secret|Bearer |sk-|@|\d{9}|https?:|[<>]/i.test(
      label,
    )
      ? '受保护控件'
      : label.slice(0, 70);
  }
  async function guarded(title: string, work: () => Promise<unknown>) {
    const nav = ctx.navigate();
    return withAgentOperation(() => guardedOperation(title, work), nav?.resolve?.(nav.path)?.resource || nav?.path, ctx.signal());
  }
  async function guardedOperation(title: string, work: () => Promise<unknown>) {
    const origin = describe(title);
    let executing = false;
    try {
      return await exclusive(async () => {
        try {
          await checkpoint();
          lastAction = '';
          actions = [];
          executing = true;
          receipts = observeReceipts(ctx.navigate);
          const pending = goal?.pending()[0];
          let value = await work();
          await checkpoint();
          const action =
            title === '操作页面'
              ? lastAction
              : title === '观察页面' || title === '复核页面'
                ? describe(title)
                : '';
          const note =
            actions.length > 1
              ? actions.join(' → ')
              : actions.length === 1
                ? value &&
                  typeof value === 'object' &&
                  'result' in value &&
                  value.result === '已核实本次业务回读'
                  ? '已核实本次业务回读'
                  : '已触发原控件并重新观察'
                : title.startsWith('打开菜单')
                  ? '已点击侧栏并核对页面'
                  : '已读取当前页面状态';
          ctx.trace(action || origin, true, false, note);
          if (
            title === '操作页面' &&
            pending === '发布' &&
            goal?.pending()[0] === '正式访问' &&
            goal.name &&
            !journal.pending()
          ) {
            const destination = goal.name;
            lastAction = '打开菜单 · ' + safeLabel(destination);
            receipts.close();
            receipts = observeReceipts(ctx.navigate);
            value = await navigateAndVerify(destination);
            await checkpoint();
            if (goal.changed() || goal.pending().length)
              fail('已发布，正式入口或内容未核实，不得重复发布');
            ctx.trace(
              lastAction,
              true,
              false,
              '已点击侧栏并核实正式版本和组件',
            );
          }
          return ctx.redact(
            JSON.stringify(
              goal?.enabled && value && typeof value === 'object'
                ? { ...value, task: goal.summary() }
                : value,
            ),
          );
        } catch (error) {
          current = [];
          if (journal.unknown())
            ctx.stop('操作结果尚未核实，请先核对原页面，禁止重复提交。');
          throw error;
        } finally {
          receipts?.close();
          receipts = undefined;
          decision?.close();
          decision = undefined;
        }
      });
    } catch (error) {
      ctx.trace(
        (executing && lastAction) || origin,
        false,
        executing && journal.unknown(),
        error instanceof AgentPlanError
          ? safeLabel(error.message)
          : '请核对页面、权限或当前目标',
      );
      ctx.signal()?.throwIfAborted();
      return error instanceof AgentPlanError
        ? error.message
        : '页面、记录或权限变化，请核对结果，不要重复操作';
    }
  }
  const pause = async (ms: number) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    await checkpoint();
  };
  async function settle() {
    await pause(350);
    const until = Date.now() + 15000;
    for (;;) {
      while (decision?.waiting()) await pause(150);
      if (decision?.cancelled()) {
        journal.finish();
        ctx.stop('原页面确认已取消或未能核实，任务已停止。');
        fail('确认取消');
      }
      if (journal.interrupted()) fail('连接中断，结果未知');
      const busy = [
        ...document.querySelectorAll(
          '.ant-spin-spinning,.ant-btn-loading,[aria-busy=true]',
        ),
      ].some(
        (el) =>
          el.getClientRects().length &&
          !el.closest('.agent-panel,.agent-floating-window'),
      );
      if (!busy) {
        await pause(180);
        if (decision?.waiting() || decision?.cancelled()) continue;
        break;
      }
      if (Date.now() > until) fail('页面仍在处理，结果未知');
      await pause(150);
    }
  }
  const identity = (item: Item) =>
    JSON.stringify([
      item.label,
      item.kind,
      item.target,
      item.image,
      item.leftPercent,
      item.topPercent,
    ]);
  async function snapshot(offset = 0, delta = false) {
    const ui = await observer();
    const nav = authorized() ?? fail('当前页未授权，请从菜单进入');
    const deadline = Date.now() + 12000;
    while (pageLoading(nav.path)) {
      if (Date.now() > deadline) fail('列表尚未就绪，无法判断记录数，请复查');
      await pause(100);
      const live = authorized();
      if (live?.path !== nav.path || live.viewKey !== nav.viewKey)
        fail('页面已切换，请重新观察');
    }
    if (lastView !== nav.viewKey) visit++;
    lastView = nav.viewKey;
    const page = session.inspect(offset, goal?.focus());
    dialogTitle = page.surface === '弹窗' ? page.title : '';
    pageTitle = dialogTitle || !page.surface ? '' : page.title;
    surface = JSON.stringify([page.title, page.surface]);
    const dom = ui.inspect(offset);
    ctx.onErrors?.(dom.errors);
    const items: Item[] = [...page.actions];
    // 展开的候选项属于原选择器，单独点击会因确认框抢焦点导致候选关闭。
    const activeSelect = items.find(
      (item) =>
        item.kind === '选择' &&
        Array.isArray(item.options) &&
        session.binding(item.id)?.element?.getAttribute('aria-expanded') ===
          'true',
    );
    const extras = (dom.controls as Item[]).filter(
      (item) => !activeSelect || item.kind === '滚动',
    );
    if (activeSelect && activeSelect.options instanceof Array) {
      activeSelect.instruction =
        '用这个选择框的 id 传完整选项名称。列表经过虚拟化，可直接传目标名称搜索。';
    }
    const counts = new Map<string, number>();
    for (const item of extras)
      counts.set(identity(item), (counts.get(identity(item)) ?? 0) + 1);
    for (const item of extras) {
      if (counts.get(identity(item)) !== 1 || session.hasLabel(item.label))
        continue;
      items.push({ ...item, confirmation: item.kind !== '滚动' });
    }
    references.clear();
    current = items.map((item) => {
      const id = prefix + item.id;
      references.set(id, item.id);
      const input = session.binding(item.id)?.element;
      if (input && goal?.expectedValue(item) && !initialValues.has(input))
        initialValues.set(input, item.display);
      return { ...item, id, requestedValue: goal?.expectedValue(item) };
    });
    const data = {
      ...page,
      actions: current,
      actionCount: current.length,
      messages: dom.messages,
      sections: dom.sections.length ? dom.sections : undefined,
      errors: dom.errors.length ? dom.errors : undefined,
      visibleChoices: dom.choices.length ? dom.choices : undefined,
      visibleFieldLabels: dom.fields.length ? dom.fields : undefined,
      next:
        page.next == null
          ? dom.next
          : Math.min(page.next, dom.next ?? Infinity),
      pending: journal.pending(),
    };
    const normalized = JSON.stringify({
      ...data,
      pending: undefined,
      actions: items.map(({ id, ...rest }) => rest),
    });
    const unchanged = normalized === previous;
    if (!unchanged) revision++;
    previous = normalized;
    if (delta && unchanged)
      return {
        revision,
        unchanged: true,
        sections: data.sections,
        errors: data.errors,
        ids: current.map((a) => a.id),
        pending: data.pending,
      };
    return { revision, ...data };
  }
  async function perform(
    item: Item,
    value: string,
  ): Promise<{ result: string; page: Awaited<ReturnType<typeof snapshot>> }> {
    const nav = authorized() ?? fail('当前页面已变化');
    if (lastView !== nav.viewKey || journal.pending())
      fail('页面已改变或存在未核实操作，请先 verify');
    if (
      goal?.enabled &&
      item.label.replace(/\s/g, '') === '完成' &&
      surface.includes('弹窗')
    ) {
      const fields = current.filter(
        (field) => goal.expectedValue(field) && !field.confirmation,
      );
      const field = fields.length === 1 ? fields[0] : undefined;
      const desired = field && goal.expectedValue(field);
      const input = field && binding(field.id)?.element;
      if (
        field &&
        desired &&
        field.display !== desired &&
        input &&
        initialValues.has(input) &&
        initialValues.get(input) === field.display &&
        (field.display === '' ||
          /^新(建)?[^0-9]{1,12}$/.test(String(field.display)))
      ) {
        const button = binding(item.id)?.element,
          originalSurface = surface;
        if (!button || !button.isConnected) fail('提交目标不可用');
        await perform(field, desired);
        await checkpoint();
        const same = current.filter(
          (candidate) =>
            identity(candidate) === identity(item) &&
            binding(candidate.id)?.element === button,
        );
        if (
          originalSurface !== surface ||
          same.length !== 1 ||
          !current.some(
            (candidate) =>
              binding(candidate.id)?.element === input &&
              candidate.display === desired,
          )
        )
          fail('已补齐标题，前台发生变化，请复核');
        item = same[0]!;
      }
    }
    const toggle =
      item.kind === '按钮' &&
      ['已展开', '已收起'].includes(String(item.display))
        ? binding(item.id)?.element
        : undefined;
    const expanded = toggle?.getAttribute('aria-expanded');
    const row =
      item.target?.match(/第\d+(行|组)/)?.[0] ??
      (item.target?.startsWith('⠿')
        ? safeLabel(item.target.slice(1).trim())
        : undefined);
    lastAction = describe(
      [
        row,
        item.kind === '输入' ? '填写' : item.kind === '选择' ? '选择' : '',
        safeLabel(item.label),
      ]
        .filter(Boolean)
        .join(' '),
    );
    actions.push(lastAction);
    const preflight = () => {
      goal?.before(item.label, item.target, current);
      if (item.confirmation) journal.check(signature);
    };
    // 有些模型会把按钮原文也填入 value。只能在引用已定位且文案完全一致时按空值处理。
    if ((item.kind === '按钮' || item.kind === '点击') && value === item.label)
      value = '';
    const ref = references.get(item.id) ?? fail('目标已过期');
    signature = JSON.stringify([
      nav.viewKey,
      nav.path,
      identity(item),
      value,
      interactionKey(item, ref),
    ]);
    try {
      preflight();
    } catch (error) {
      const reason =
        error instanceof AgentPlanError ? error.message : '目标已过期';
      const failure = JSON.stringify([signature, revision, reason]);
      if (stalled.has(failure))
        ctx.stop(reason + '。相同状态下重复尝试未取得进展，已停止。');
      stalled.add(failure);
      throw error;
    }
    current = [];
    const before = previous,
      fromPage = !dialogTitle;
    if (item.kind === '按钮' && value)
      fail('按钮只能传空字符串，请重新观察后按最新 id 点击');
    const argument =
      item.kind === '拖拽'
        ? (references.get(value) ?? fail('目标已过期'))
        : value;
    const result = ref.startsWith('ui')
      ? await (await observer()).act(ref, argument)
      : await session.execute(ref, item.kind === '按钮' ? undefined : value);
    if (
      result.includes('未确认') &&
      !item.confirmation &&
      ['输入', '选择'].includes(item.kind)
    ) {
      if (item.kind === '选择') {
        const after = await snapshot();
        const options =
          'actions' in after
            ? after.actions?.find((a) => identity(a) === identity(item))
                ?.options
            : undefined;
        const reason = '未选中，请改用可见候选的完整名称，不能重复相同选择。';
        const token = JSON.stringify([signature, options, revision]);
        if (stalled.has(token)) ctx.stop(reason);
        stalled.add(token);
        fail(reason + (Array.isArray(options) ? JSON.stringify(options) : ''));
      }
      fail('未能读回字段，请重新观察当前候选项或校验提示。不要重复提交。');
    }
    if (/取消|未确认|未执行/.test(result)) {
      if (valid && !result.includes('取消')) ctx.stop(result);
      fail(result);
    }
    await settle();
    let page = await snapshot();
    const stage = actionStage(item.label);
    const evaluate = () =>
      goal?.evaluate(item.label, receipts!.read(), page as ObservedPage);
    let proof = evaluate();
    if (goal?.enabled && stage && !proof?.verified && !receipts?.read().error) {
      // 初次进入编辑器、列表刷新与组件查询可能晚于按钮恢复。
      const deadline = Date.now() + 12000;
      while (
        !proof?.verified &&
        Date.now() < deadline &&
        !receipts?.read().error
      ) {
        await pause(300);
        page = await snapshot();
        proof = evaluate();
      }
    }
    if (journal.pending()) {
      await checkpoint();
      if (journal.interrupted()) fail('连接中断，须人工复核');
      const failure = receipts?.read().error;
      if (failure === 'denied') {
        journal.finish();
        ctx.stop('原操作没有权限，已停止');
        fail('权限不足');
      }
      if (failure === 'unknown' && !proof?.verified)
        fail('请求结果未知，不得重放');
      if (failure === 'rejected') {
        journal.finish();
        fail('操作被拒绝，请观察错误和校验条件，不要重复提交相同内容');
      }
      if (previous === before && !proof?.verified) {
        // 不能用任意延时假定请求完成。只等证据，绝不重复派发。
        for (let i = 0; i < 8 && previous === before; i++) {
          await pause(300);
          if (decision?.waiting() || decision?.cancelled()) await settle();
          page = await snapshot();
        }
        if (previous === before || journal.interrupted())
          fail('未看到操作效果，禁止重放');
      }
      if (decision?.cancelled()) fail('原页面确认未完成');
      if (
        goal?.enabled &&
        stage &&
        stage !== '预览' &&
        stage !== '审核预览' &&
        !proof?.verified
      )
        fail('未读回对应业务版本，暂停写入以防重复');

      // 工作副本的重复行编辑只有在界面确实变化且无请求时，才允许下一次重新确认。
      const localEdit =
        !stage &&
        surface.includes('弹窗') &&
        !receipts?.read().events &&
        previous !== before &&
        ((fromPage &&
          !!dialogTitle &&
          nav.viewKey === lastView &&
          /^[＋+]/.test(item.label)) ||
          (toggle?.isConnected &&
            (expanded === 'true' || expanded === 'false') &&
            toggle.getAttribute('aria-expanded') ===
              (expanded === 'true' ? 'false' : 'true')) ||
          /^(添加|增加|新增)(字段|行|列|筛选|条件|分组|选项|规则)$/.test(
            item.label,
          ));
      journal.finish(localEdit ? signature : undefined);
      page.pending = false;
    }
    if (['输入', '选择'].includes(item.kind) && previous !== before) {
      editRevision++;
      goal?.field(item.label, value);
    }
    decision?.close();
    decision = undefined;
    return { result: proof?.verified ? '已核实本次业务回读' : result, page };
  }
  const step = z.object({
    id: z.string().min(1).max(155),
    value: z.string().max(500),
  });
  const binding = (id: string) => {
    const ref = references.get(id);
    if (!ref) return;
    return ref.startsWith('ui') ? fallback?.binding(ref) : session.binding(ref);
  };
  function uniqueName(name: string) {
    return session.hasLabel(name)
      ? session.uniqueLabel(name)
      : fallback?.uniqueLabel(name) === true;
  }
  function locate(id: string) {
    if (id.startsWith('@')) {
      const label = id.slice(1).trim();
      const match = current.filter((a) => a.label === label);
      if (match.length !== 1 || !uniqueName(label))
        fail('名称缺失或不唯一，请观察后使用编号');
      return match[0]!;
    }
    return current.find((a) => a.id === id) ?? fail('引用失效，请重新观察');
  }
  async function navigateAndVerify(title: string) {
    current = [];
    const result = await openSidebar(
      () =>
        valid && ctx.navigate()?.scope?.() === scope
          ? ctx.navigate()
          : undefined,
      title,
      ctx.signal(),
      checkpoint,
    );

    await settle();
    let page = await snapshot();
    for (
      let i = 0;
      i < 12 &&
      'actions' in page &&
      ((!page.actions?.length && !page.messages?.length) ||
        page.summary === '加载中');
      i++
    ) {
      await pause(160);
      page = await snapshot();
    }
    if (goal?.enabled) {
      const deadline = Date.now() + 12000;
      while (
        goal.pending()[0] === '正式访问' &&
        title === goal.name &&
        Date.now() < deadline
      ) {
        if (
          goal.evaluate(
            '打开菜单',
            receipts!.read(),
            page as ObservedPage,
            title,
          ).verified
        )
          break;
        await pause(320);
        page = await snapshot();
      }
    }
    return { result, page };
  }
  ctx.provideObservation?.(async () => {
    if (journal.pending())
      throw new AgentPlanError('仍有未核实的写入，不能自动继续');
    return guarded('恢复前观察', () => snapshot());
  });
  return [
    tool({
      name: 'context',
      description:
        '查询本人身份、当前范围和可用菜单。keyword 传名称片段或空串。',
      parameters: z.object({ keyword: z.string().max(90) }),
      execute: ({ keyword }) =>
        guarded('读取当前环境', async () => {
          const nav = ctx.navigate()!;
          await nav.captureSessionGuard?.()();
          await checkpoint();
          const menus = [...directory(ctx.navigate()!, true).values()].filter(
            (label) => label.includes(keyword),
          );
          return {
            identity: nav.identity?.(),
            time: new Date().toISOString(),
            menus: menus.slice(0, 60),
            total: menus.length,
            pending: journal.pending(),
          };
        }),
    }),
    tool({
      name: 'navigate',
      description: '从侧栏打开唯一完整菜单标题，自动刷新授权并观察。',
      parameters: z.object({ title: z.string().min(1).max(128) }),
      execute: ({ title }) =>
        guarded('打开菜单 · ' + safeLabel(title), () =>
          navigateAndVerify(title),
        ),
    }),
    tool({
      name: 'observe',
      description:
        '观察前台内容、记录、可用操作、选项与图形。coloredPixels 是缩放图中彩色像素数量，仅作绘制证据，点状图可能没有独立形状编号。空结果不同于错误。offset 从 0 开始，按 next 续查。仅最新 id 有效。',
      parameters: z.object({ offset: z.number().int().nonnegative() }),
      execute: ({ offset }) => guarded('观察页面', () => snapshot(offset)),
    }),
    tool({
      name: 'act',
      description:
        '按最新 id 执行。也可用 @完整文案 指定本次观察内唯一目标。点击传空串，填写或选择传完整可见文字，组合选择框优先直接传目标完整名称，已知名称时不必展开滚动，展开后仍用选择框编号；滚动传上或下，拖拽传目标 id。图片仅明确需要时传分享。等待本人确认。',
      parameters: step,
      execute: ({ id, value }) =>
        guarded('操作页面', () => perform(locate(id), value)),
    }),
    tool({
      name: 'batch',
      description:
        '顺序填写当前表单，id 可用最新编号或 @字段完整标签。联动字段可在前项生效后出现，按依赖排序，选择器直接传选项全文，遇歧义或弹窗变化停止。不能提交。',
      parameters: z.object({ items: z.array(step).min(1) }),
      execute: ({ items }) =>
        guarded('连续填写控件', async () => {
          const initialView = lastView,
            initialSurface = surface;
          const plan = items.map(({ id, value }) => {
            const item =
              id.startsWith('@') &&
              !current.some((a) => a.label === id.slice(1).trim())
                ? undefined
                : locate(id);
            if (item && !['输入', '选择'].includes(item.kind))
              fail('批量只允许输入和选择');
            return {
              id,
              item,
              value,
              origin: item ? binding(item.id) : undefined,
            };
          });
          if (
            new Set(plan.map((i) => i.item?.id ?? i.id)).size !== items.length
          )
            fail('批量填写包含重复目标');
          let done = 0;
          const used = new Set<string>();
          for (const { item, origin, id, value } of plan) {
            await checkpoint();
            if (initialView !== lastView || initialSurface !== surface) break;
            const matches = item
              ? current.filter((a) => identity(a) === identity(item))
              : current.filter((a) => a.label === id.slice(1).trim());
            const live = matches[0],
              target = live && binding(live.id);
            if (
              matches.length !== 1 ||
              !live ||
              !target ||
              !['输入', '选择'].includes(live.kind) ||
              used.has(identity(live))
            )
              break;
            if (
              item &&
              (!origin ||
                target.provider !== origin.provider ||
                target.element !== origin.element ||
                target.key !== origin.key ||
                item.display !== live.display)
            )
              break;
            if (
              !item &&
              (!done || live.confirmation || !uniqueName(live.label))
            )
              break;
            used.add(identity(live));
            await perform(live, value);
            done++;
          }
          if (done !== plan.length)
            fail(
              '批量填写在第' +
                (done + 1) +
                '项前停止，前' +
                done +
                '项已填写，请复核新出现的字段和候选',
            );
          return {
            done,
            remaining: plan.length - done,
            page: await snapshot(),
          };
        }),
    }),
    tool({
      name: 'verify',
      description:
        '等待页面稳定并复核最新证据。无变化时按原顺序返回新 ids。中断后的未知操作需本人核对，绝不能重试。',
      parameters: z.object({}),
      execute: () =>
        guarded('复核页面', async () => {
          await settle();
          if (journal.pending()) {
            if (
              !(await confirmOperation(
                ctx,
                '已人工核实上次中断的结果',
                '仅解除锁定，不会重试。未核实请取消。',
              ))
            )
              fail('未核实');
            await checkpoint();
            journal.finish();
            ctx.stop('已结束中断任务，未重放。');
          }
          return snapshot(0, true);
        }),
    }),
  ];
}


// 旧连接器仍使用view_control工具名；只桥接配置操作面，不开放通用业务写入。
export function configurationSession(ctx: Context) {
  const authorized = () => {
    const nav = ctx.navigate();
    return !ctx.signal()?.aborted && nav && canOperateCurrent(nav) ? nav : undefined;
  };
  const session = operationSession(authorized, async (label, target, reason) => {
    if (!(await confirmOperation(ctx, label, [target, reason].filter(Boolean).join(' · ')))) return false;
    return ctx.checkpoint();
  });
  let current: Array<{ id: string; label: string; kind: string }> = [];
  async function inspect(offset = 0) {
    if (!(await ctx.checkpoint()) || !authorized()) throw new AgentPlanError('页面配置授权已失效');
    const view = session.inspect(offset);
    current = view.actions.filter(item => ('purpose' in view && view.purpose === 'page-display-settings') || session.binding(item.id)?.key === 'settings:open');
    return ctx.redact(JSON.stringify('purpose' in view && view.purpose === 'page-display-settings' ? { ...view, actions: current } : { title: '当前页面的配置入口', actions: current }));
  }
  return {
    inspect,
    async act(id: string, value = '') {
      if (!(await ctx.checkpoint()) || !authorized()) throw new AgentPlanError('页面配置授权已失效');
      const matches = current.filter(item => id.startsWith('@') ? item.label === id.slice(1) : item.id === id);
      const target = matches.length === 1 ? matches[0] : undefined;
      if (!target) throw new AgentPlanError('配置目标未观察、已过期或不唯一');
      current = [];
      try {
        const result = await withAgentOperation(() => session.execute(target.id, target.kind === '按钮' ? undefined : value), ctx.navigate()?.resolve?.(ctx.navigate()!.path)?.resource || ctx.navigate()?.path, ctx.signal());
        ctx.trace(target.label, true);
        return JSON.stringify({ result, configuration: JSON.parse(await inspect()) });
      } catch (error) {
        ctx.trace(target.label, false, true);
        throw error;
      }
    },
  };
}
