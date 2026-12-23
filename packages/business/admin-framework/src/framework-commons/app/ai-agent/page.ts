import type { PageWrite } from './crud/approval';
import type { AgentSkill } from './skills';
import { nextTick, shallowReactive } from 'vue';
import { validateAgentSkillArguments } from './skills';

interface Menu {
  path: string;
  name?: string;
  children?: Menu[];
  disabled?: boolean;
  show?: boolean;
}
interface Page {
  title?: string;
  commit?: (
    input: PageWrite,
    guard: () => void,
    ready?: () => Promise<void>,
  ) => Promise<string>;
  active: () => boolean;
  ready?: () => boolean;
  revision?: () => string;
  context: (offset?: number) => unknown;
  act: (args: Record<string, unknown>, check: () => void) => Promise<string>;
}
export interface Navigation {
  directory?: () => import('./business-discovery').BusinessPage[];
  menus: Menu[];
  path: string;
  open: (path: string) => Promise<unknown>;
  captureSessionGuard?: () => () => Promise<void>;
  viewKey?: string;
  resolveView?: (path:string) => {path:string; title:string}|undefined;
  resolve?: (path: string) => { path: string; title: string } | undefined;
}
const pages = shallowReactive(new Map<string, Page[]>());
export function registerPage(path: string, _base: string, page: Page) {
  pages.set(path, [...(pages.get(path) || []), page]);
  return () => {
    const rest = pages.get(path)?.filter((p) => p !== page);
    if (rest?.length) pages.set(path, rest);
    else pages.delete(path);
  };
}
function current(path: string) {
  const active = pages.get(path)?.filter((p) => p.active());
  return active?.length === 1 ? active[0] : undefined;
}
function directory(nav: Navigation, includeViews=false) {
  const entries = new Map<string, string>();
  function visit(menus: Menu[]) {
    for (const menu of menus) {
      if (menu.show === false || menu.disabled) continue;
      const path = menu.path;
      if (/^\/(?!\/)[^?#\\]+$/.test(path)) {
        const route = nav.resolve?.(path) ?? (includeViews?nav.resolveView?.(path):undefined);
        const canonical = route?.path || path;
        const page = current(canonical);
        const title =
          route?.title ||
          menu.name ||
          page?.title ||
          canonical.split('/').pop();
        if (title && (route || page || (!nav.resolve && menu.name)))
          entries.set(canonical, title.slice(0, 80));
      }
      if (menu.children) visit(menu.children);
    }
  }
  visit(nav.menus);
  return entries;
}
// 非 CRUD 路由仅用于本页视图操作，不能进入标准 CRUD 菜单或获得提交能力。
export function viewTitle(nav?: Navigation) {
  if (!nav?.resolveView || !nav.captureSessionGuard) return;
  return directory({...nav,resolve:nav.resolveView}).get(nav.path);
}

export function isStandardPage(path: string) {
  return pages.get(path)?.some((item) => item.active()) ?? false;
}

export function captureView(navigate: () => Navigation | undefined) {
  const nav=navigate();
  const title=viewTitle(nav);
  if (!nav || !title || !nav.captureSessionGuard) return;
  const path=nav.path;
  const key=nav.viewKey;
  const validate=nav.captureSessionGuard();
  return async () => {
    await validate();
    const live=navigate();
    if (!live || live.path!==path || live.viewKey!==key || viewTitle(live)!==title) throw new Error('当前页面、共享或授权已变化');
  };
}

export function pageTitle(nav?: Navigation) {
  if (!nav) return;
  if (nav.resolve && !current(nav.path)) return;
  return directory(nav).get(nav.path);
}

const intents = {
  search: /页面|菜单|功能|查找|搜索/,
  open: /打开|进入|切换|前往|查询|查找|查看|筛选|新增|编辑|删除|修改|查一下|帮我查/,
  describe:
    /说明|介绍|页面|功能|字段|表单|条件|能做|查询|查看|新增|编辑|填写|修改|筛选/,
  read: /查看|读取|列表|统计|分析|查询|显示|选中|详情|总结|修改|编辑|改名/,
  refresh: /刷新|重新加载/,
  query: /查询|查找|搜|筛选|查一下|帮我查|过滤/,
  set: /条件|填入|筛选|设置/,
  reset: /重置|清空查询/,
  nextPage: /下一页|翻页/,
  previousPage: /上一页/,
  sort: /排序|升序|降序|从高到低|从低到高/,
  select: /选中|选择|勾选|定位/,
  selectMultiple: /选中|选择|勾选/,
  clearSelection: /取消选择|清空选择|取消选中/,
  detail: /详情|查看|打开/,
  create: /新建|新增|创建|添加/,
  edit: /修改|编辑|更改|改为|改成|改名/,
  fill: /修改|编辑|更改|填写|填入|新增|新建|创建|添加|改为|改成/,
  validate: /校验|检查|验证|必填|没填/,
  diff: /差异|修改|变化|对比|改了/,
  cancel: /取消|关闭表单|放弃/,
  locateDelete: /删除/,
};
export function pageTools(
  navigate: () => Navigation | undefined,
  request: string,
) {
  const nav = navigate();
  if (!nav) return;
  const entries = directory(nav,true);
  if (!entries.size) return;
  let path = nav.path;
  let page = current(path);
  let revision = page?.revision?.();
  const check = () => {
    const now = navigate();
    if (
      !now ||
      now.path !== path ||
      !page ||
      current(path) !== page ||
      !pageTitle(now)
    )
      throw new Error('页面已变化或共享已关闭，请重新发起操作');
  };
  // 字段过多时先缩减候选与样本，避免执行完操作才发现响应超出预算。
  function bounded(instance: Page, offset = 0) {
    const data = instance.context(offset) as Record<string, unknown>;
    if (!data || JSON.stringify(data).length <= 6500) return data;
    const copy = { ...data, truncated: true } as Record<string, unknown>;
    for (const key of ['rows', 'fields', 'query', 'changes']) {
      const value = copy[key];
      if (!Array.isArray(value)) continue;
      const list = [...value];
      copy[key] = list;
      while (list.length && JSON.stringify(copy).length > 6500) list.pop();
    }
    return copy;
  }
  function response(
    instance: Page,
    source: string,
    details: Record<string, unknown>,
    offset = 0,
  ) {
    const data = bounded(instance, offset);
    return {
      count: Array.isArray(data?.rows) ? data.rows.length : 1,
      source,
      data: { ...details, page: data },
    };
  }
  const skill: AgentSkill = {
    id: 'page.assist',
    permission: 'currentPage',
    risk: 'read',
    maxRecords: 20,
    description:
      '授权页面导航、查询、选行、详情及表单准备，禁止提交。target=菜单标题，row=当前页行号，values=字段键值对象的 JSON 字符串，rows=逗号分隔行号，field=排序列，order=asc/desc。',
    inputSchema: {
      required: ['action'],
      properties: {
        action: { type: 'string', enum: Object.keys(intents) },
        target: { type: 'string', minLength: 1, maxLength: 80 },
        row: { type: 'integer', minimum: 1, maximum: 20 },
        rows: { type: 'string', maxLength: 60 },
        field: { type: 'string', maxLength: 100 },
        order: { type: 'string', enum: ['asc', 'desc'] },
        values: { type: 'string', maxLength: 3000 },
        offset: { type: 'integer', minimum: 0, maximum: 1000 },
        name: { type: 'string', minLength: 1, maxLength: 100 },
        shortName: { type: 'string', minLength: 1, maxLength: 64 },
      },
    },
    async execute(input) {
      const args = validateAgentSkillArguments(skill, input);
      const action = args.action as keyof typeof intents;
      const now = navigate();
      if (!now || now.path !== path || !intents[action].test(request))
        throw new Error('请明确指定页面和操作');
      const live = directory(now,true);
      const target = String(args.target || '');
      if (action === 'search')
        return {
          count: 1,
          source: '菜单',
          data: [...live.values()]
            .filter((t) => t.includes(target))
            .slice(0, 100),
        };
      if (action === 'open') {
        const candidates = [...live].filter(([, t]) => t === target);
        const short = target.replace(/管理$/, '');
        if (candidates.length !== 1 || !short || !request.includes(short))
          throw new Error('请明确指定唯一的授权菜单');
        const dest = candidates[0]![0];
        if (path !== dest) {
          if (
            page &&
            (page.context() as { view?: string })?.view?.match(
              /^(create|edit)$/,
            )
          )
            throw new Error('请先处理未关闭的表单');
          const verify = now.captureSessionGuard?.();
          await verify?.();
          const fresh=navigate();
          if(!fresh||fresh.path!==path||directory(fresh,true).get(dest)!==target)throw new Error('菜单授权已变化');
          await now.open(dest);
          await verify?.();
        }
        path = dest;
        await nextTick();
        for (let i = 0; i < 100; i++) {
          const active = navigate();
          if (!active || active.path !== path || !directory(active,true).has(path))
            throw new Error('页面已切换或授权已失效');
          page = current(path);
          if (page && page.ready?.() !== false) break;
          if (!page && i>=3 && viewTitle(active)===target && !/(填写|选中|填入|查询|查看详情|编辑|新增|删除|筛选|保存|排序)/.test(request)) {
            const guard=captureView(navigate);
            if(!guard)throw new Error('授权页面已变化');
            await guard();
            return {count:1,source:'菜单导航',data:{opened:target,navigationOnly:true}};
          }
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        check();
        if (!page || page.ready?.() === false)
          throw new Error('页面尚未就绪或没有可用的标准操作');
        revision = page.revision?.();
        return response(page, '菜单导航', { opened: target });
      }
      check();
      if (!page || (target && target !== live.get(path)))
        throw new Error('请先进入指定页面');
      if (revision !== page.revision?.())
        throw new Error('数据或表单已变化，请重新核对目标');
      const result =
        action === 'describe' || action === 'read'
          ? '已读取授权页面'
          : await page.act(args, check);
      await nextTick();
      check();
      revision = page.revision?.();
      return response(
        page,
        live.get(path)!,
        { result },
        Number(args.offset || 0),
      );
    },
  };
  const writes: PageWrite['action'][] = [];
  const batch = /批量|全部选中|选中的|多条|这几条|这些/.test(request);
  if (/保存|提交/.test(request) && !batch) writes.push('save');
  if (/删除/.test(request)) writes.push(batch ? 'batchDelete' : 'delete');
  if (batch && /修改|改为|更新|更改|改成/.test(request))
    writes.push('batchEdit');
  const commit: AgentSkill | undefined = writes.length
    ? {
        id: 'page.commit',
        permission: 'currentPage',
        risk: 'confirm',
        maxRecords: 20,
        description:
          '仅请求一次人工授权。save 保存已打开表单，delete 指定 row，batchEdit 用 values 填写已选记录，batchDelete 删除已选记录。禁止自行确认。',
        inputSchema: {
          required: ['action'],
          properties: {
            action: { type: 'string', enum: writes },
            row: { type: 'integer', minimum: 1, maximum: 20 },
            values: { type: 'string', maxLength: 2000 },
          },
        },
      }
    : undefined;
  let consumed = false;
  async function confirmWrite(input: Record<string, unknown>) {
    check();
    if (!commit || consumed || !page?.commit || page.revision?.() !== revision)
      throw new Error('清单已失效或当前页面不支持写入');
    const params = validateAgentSkillArguments(
      commit,
      input,
    ) as unknown as PageWrite;
    if (
      (params.action === 'batchEdit') !== !!params.values ||
      (params.row !== undefined && params.action !== 'delete')
    )
      throw new Error('写入参数与任务不匹配');
    consumed = true;
    return page.commit(params, check, nav?.captureSessionGuard?.());
  }
  return {
    skill,
    standardPage: !!pages.get(path)?.some(item=>item.active()),
    commit,
    confirmWrite,
    context: {
      menus: [...entries.values()].slice(0, 200),
      current: entries.get(path),
      data: entries.has(path) && page ? bounded(page) : undefined,
    },
  };
}
