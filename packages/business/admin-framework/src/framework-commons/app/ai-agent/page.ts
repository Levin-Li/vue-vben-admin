import { isAgentTenant } from '../../agent-operation-policy';
import type { TaskAuthorization } from './authorization';
import { showPageStep } from './virtual-cursor';
import type { PageWrite } from './crud/approval';
import type { AgentSkill } from './skills';
import { nextTick, shallowReactive } from 'vue';
import { AgentPlanError, validateAgentSkillArguments } from './skills';

interface Menu {
  path: string;
  name?: string;
  children?: Menu[];
  disabled?: boolean;
  show?: boolean;
}
interface Page {
  metadata?: (root: HTMLElement, offset: number) => import('./crud/page-state').PageState | undefined;
  resource?: string;
  demonstrate?: (action: string) => Promise<void>;
  title?: string;
  commit?: (
    input: PageWrite,
    guard: () => void,
    ready?: () => Promise<void>,
    request?: string,
    authorization?: TaskAuthorization,
  ) => Promise<string>;
  active: () => boolean;
  ready?: () => boolean;
  revision?: () => string;
  context: (offset?: number) => unknown;
  act: (args: Record<string, unknown>, check: () => void) => Promise<string>;
}
export interface Navigation extends Partial<ReturnType<typeof import('./route-entries').routeProvider>> {
  scope?: () => string;
  identity?: () => {
    user: string;
    tenant?: string;
    organization?: string;
    domains?: string[];
    owners?: string[];
    organizations?: string[];
    locale: string;
    timezone: string;
  };
  refreshMenus?: () => Promise<void>;
  selectSidebar?: (
    path: string,
    check: () => Promise<void>,
  ) => Promise<void> | void;
  home?: string;
  directory?: () => import('./business-discovery').BusinessPage[];
  menus: Menu[];
  path: string;
  open: (path: string) => Promise<unknown>;
  captureSessionGuard?: () => () => Promise<void>;
  viewKey?: string;
  resolveView?: (path: string) => { path: string; title: string } | undefined;
  resolve?: (
    path: string,
  ) =>
    | { path: string; title: string; resource?: string; hidden?: boolean }
    | undefined;
}
const pages = shallowReactive(new Map<string, Page[]>());
export function registerPage(path: string, _base: string, page: Page) {
  page.resource = _base;
  pages.set(path, [...(pages.get(path) || []), page]);
  return () => {
    const rest = pages.get(path)?.filter((p) => p !== page);
    if (rest?.length) pages.set(path, rest);
    else pages.delete(path);
  };
}
function current(path: string) {
  if (pages.get(path)?.some(page => isAgentTenant(page.resource))) return;
  const active = pages.get(path)?.filter((p) => p.active());
  return active?.length === 1 ? active[0] : undefined;
}
// 从有权列表打开的隐藏工作页沿用同一资源。它不成为可直接导航的菜单。
export function canOperateCurrent(nav: Navigation) {
  if (isAgentTenant(nav.resolve?.(nav.path)?.resource || nav.path)) return false;
  if (pages.get(nav.path)?.some(page => isAgentTenant(page.resource))) return false;
  if (nav.currentAuthorized) return nav.currentAuthorized();
  const entries = directory(nav, true);
  if (entries.has(nav.path)) return true;
  const view = nav.resolve?.(nav.path);
  if (!view?.hidden || view.path !== nav.path || !view.resource) return false;
  return [...entries.keys()].some((path) => {
    const parent = nav.resolve?.(path);
    return !!parent && !parent.hidden && parent.resource === view.resource;
  });
}

export function directory(
  nav: Navigation,
  includeViews = false,
  breadcrumbs?: Map<string, string>,
  menuPaths?: Map<string, string>,
) {
  const entries = new Map<string, string>();
  function visit(menus: Menu[], parents: string[] = []) {
    for (const menu of menus) {
      if (menu.show === false || menu.disabled) continue;
      const path = menu.path;
      if (/^\/(?!\/)[^?#\\]+$/.test(path)) {
        const route =
          nav.resolve?.(path) ??
          (includeViews ? nav.resolveView?.(path) : undefined);
        const canonical = route?.path || path;
        if (isAgentTenant((route as { resource?: string })?.resource || canonical) ||
            pages.get(canonical)?.some(page => isAgentTenant(page.resource))) continue;
        const page = current(canonical);
        const title =
          route?.title ||
          menu.name ||
          page?.title ||
          canonical.split('/').pop();
        if (title && (route || page || (!nav.resolve && menu.name))) {
          // 同一规范地址有多个菜单别名时保留歧义，不能按最后一项代选。
          menuPaths?.set(canonical, menuPaths.has(canonical) ? '' : path);
          entries.set(canonical, title.slice(0, 80));
          breadcrumbs?.set(
            canonical,
            [...parents, menu.name || title].join(' → '),
          );
        }
      }
      if (menu.children)
        visit(menu.children, menu.name ? [...parents, menu.name] : parents);
    }
  }
  visit(nav.menus);
  return entries;
}
export function pageMetadata(nav: Navigation, foreground: HTMLElement | undefined, offset: number) {
  if (!foreground || !nav.captureSessionGuard || !canOperateCurrent(nav)) return;
  const page = current(nav.path);
  if (page?.ready?.() === false) return;
  return page?.metadata?.(foreground, offset);
}
// 非 CRUD 路由仅用于本页视图操作，不能进入标准 CRUD 菜单或获得提交能力。
export function viewTitle(nav?: Navigation) {
  if (!nav?.captureSessionGuard) return;
  if (nav.currentAuthorized && !nav.currentAuthorized()) return;
  if (nav.routeTitle) return nav.routeTitle();
  if (!nav.resolveView) return;
  return directory({ ...nav, resolve: nav.resolveView }).get(nav.path);
}

export function pageLoading(path: string) {
  return current(path)?.ready?.() === false;
}

export function isStandardPage(path: string) {
  return pages.get(path)?.some((item) => item.active()) ?? false;
}

export function captureView(navigate: () => Navigation | undefined) {
  const nav = navigate();
  const title = viewTitle(nav);
  if (!nav || !title || !nav.captureSessionGuard) return;
  const path = nav.path;
  const key = nav.viewKey;
  const validate = nav.captureSessionGuard();
  return async () => {
    await validate();
    const live = navigate();
    if (
      !live ||
      live.path !== path ||
      live.viewKey !== key ||
      viewTitle(live) !== title
    )
      throw new Error('当前页面、共享或授权已变化');
  };
}

export function pageTitle(nav?: Navigation) {
  if (!nav) return;
  if (nav.resolve && !current(nav.path)) return;
  return directory(nav).get(nav.path);
}

const intents = {
  // 标准只读操作依据当前授权菜单、活动页和表单状态，不要求用户使用指定动词。
  search: /[\s\S]/,
  open: /[\s\S]/,
  export: /导出/,
  describe: /[\s\S]/,
  read: /[\s\S]/,
  refresh: /刷新|重新加载/,
  query: /[\s\S]/,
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
  validate: /保存|提交|新增|创建|修改|校验|检查|验证|必填|没填/,
  diff: /差异|修改|变化|对比|改了/,
  cancel: /取消|关闭表单|放弃/,
  locateDelete: /删除/,
};
const shortTitle = (text: string) =>
  text.replace(/(?:管理|列表|维护|查询)$/, '');

function menuMatches(nav: Navigation, text: string) {
  const breadcrumbs = new Map<string, string>();
  const menus = [...directory(nav, true, breadcrumbs)].map(([path, title]) => ({
    path,
    title,
    label: breadcrumbs.get(path) ?? title,
  }));
  const normalize = (s: string) => s.replace(/[\s→>/]/g, '').toLowerCase();
  const input = normalize(text);
  const paths = menus.filter(
    (item) =>
      input.includes(normalize(item.label)) && item.label.includes(' → '),
  );
  if (paths.length) return paths;
  const matches = menus.map((item) => {
    const name = item.label.split(' → ').at(-1)!;
    const names = [
      item.title,
      name,
      shortTitle(item.title),
      shortTitle(name),
    ].map(normalize);
    const score = Math.max(
      0,
      ...names.filter((n) => n && input.includes(n)).map((n) => n.length),
    );
    return { ...item, score };
  });
  const best = Math.max(0, ...matches.map((item) => item.score));
  return matches.filter((item) => best && item.score === best);
}

export function navigationTarget(request: string) {
  return request
    .trim()
    .match(
      /^(?:请)?(?:帮我|给我)?(?:打开|进入|切换到|跳转到|前往|转到)\s*[「“]?([^，,。！？、\n]{1,80}?)[」”]?(?:页面|界面|菜单)?[。！]?$/,
    )?.[1]
    ?.trim();
}

// 纯导航直接执行，不依赖模型是否主动发现页面工具。复合任务交给规划器。
export async function openRequestedPage(
  navigate: () => Navigation | undefined,
  request: string,
  mode?: 'fast' | 'human',
) {
  const query = navigationTarget(request);
  const nav = navigate();
  if (!query || !nav) return;
  if (
    query === '首页' &&
    nav.home &&
    nav.captureSessionGuard &&
    /^\/(?!\/)[^?#\\]+$/.test(nav.home)
  ) {
    const verify = nav.captureSessionGuard();
    const dest = nav.home;
    if (
      current(nav.path)?.context &&
      /^(create|edit|export)$/.test(
        (current(nav.path)?.context() as { view?: string })?.view ?? '',
      )
    )
      return '请先处理未关闭的表单';
    if (mode === 'human') await showPageStep('首页');
    await verify();
    const before = navigate();
    if (before?.path !== nav.path || before.home !== dest)
      return '页面或首页配置已变化';
    await nav.open(dest);
    await nextTick();
    await verify();
    const after = navigate();
    return after?.path === dest && after.home === dest
      ? '已打开「首页」。'
      : '未能核实首页已打开。';
  }
  const candidates = menuMatches(nav, query).filter((item) => {
    const name = item.label.split(' → ').at(-1)!;
    return [
      item.title,
      name,
      shortTitle(item.title),
      shortTitle(name),
      item.label,
    ].some(
      (value) =>
        value.replace(/[\s→>/]/g, '').toLowerCase() ===
        query.replace(/[\s→>/]/g, '').toLowerCase(),
    );
  });
  if (candidates.length > 1)
    return (
      '匹配到多个菜单，请指定完整路径：' +
      candidates.map((item) => item.label).join('、')
    );
  const target = candidates[0]?.title;
  if (!target) return;
  const tools = pageTools(navigate, request, mode, true);
  if (!tools?.skill.execute) return '页面授权已变化，无法打开。';
  try {
    await tools.skill.execute({ action: 'open', target }, false);
    return '已打开「' + target + '」。';
  } catch {
    return (
      '未能核实「' +
      target +
      '」已打开，请检查未关闭的表单、页面加载状态和菜单权限。'
    );
  }
}

export function pageTools(
  navigate: () => Navigation | undefined,
  request: string,
  mode: 'fast' | 'human' = 'fast',
  navigationOnly = false,
  previous: string[] = [],
  authorization?: TaskAuthorization,
) {
  const nav = navigate();
  if (!nav) return;
  const entries = directory(nav, true);
  if (!entries.size) return;
  // 只复用连续用户补充中的菜单目标。历史文本不参与写入、控件或表单授权。
  let goal = request;
  for (const text of previous) {
    if (
      menuMatches(nav, goal).length ||
      !/^(按|改成按|改为按|再加|加上|只看|最近|昨天|今天|上周|本月|继续|分组|维度|时间范围)/.test(
        goal.trim(),
      ) ||
      /取消|停止|不要|别再|删除|保存|提交|授权|不要再|禁止|不查|不允许/.test(
        text + goal,
      )
    )
      break;
    goal = text;
  }
  const targetText = goal;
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
      'search 查菜单，open 跳转，describe 查看字段，query 查询，export 打开导出设置。授权页面导航、查询、选行、详情及表单准备，禁止提交。target=菜单标题，row=当前页行号，values=字段键值对象的 JSON 字符串，rows=逗号分隔行号，field=排序列，order=asc/desc。',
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
        throw new AgentPlanError('请明确指定页面和操作');
      const live = directory(now, true);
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
        const candidates = menuMatches(now, targetText);
        const selected = candidates[0];
        if (!selected || candidates.length !== 1 || selected.title !== target)
          throw new AgentPlanError('请明确指定唯一的授权菜单');
        const dest = selected.path;
        if (path !== dest) {
          if (
            page &&
            (page.context() as { view?: string })?.view?.match(
              /^(create|edit|export)$/,
            )
          )
            throw new AgentPlanError('请先处理未关闭的表单');
          if (mode === 'human') await showPageStep(target);
          const verify = now.captureSessionGuard?.();
          await verify?.();
          const fresh = navigate();
          const rechecked = fresh && menuMatches(fresh, targetText);
          if (
            !fresh ||
            fresh.path !== path ||
            directory(fresh, true).get(dest) !== target ||
            rechecked?.length !== 1 ||
            rechecked[0]?.path !== dest
          )
            throw new AgentPlanError('菜单授权已变化');
          await now.open(dest);
          await verify?.();
        }
        path = dest;
        await nextTick();
        for (let i = 0; i < 100; i++) {
          const active = navigate();
          if (
            !active ||
            active.path !== path ||
            !directory(active, true).has(path)
          )
            throw new AgentPlanError('页面已切换或授权已失效');
          page = current(path);
          if (page && page.ready?.() !== false) break;
          if (
            !page &&
            (navigationOnly || !active.resolve?.(path)) &&
            viewTitle(active) === target
          ) {
            const guard = captureView(navigate);
            if (!guard) throw new AgentPlanError('授权页面已变化');
            await guard();
            return {
              count: 1,
              source: '菜单导航',
              data: { opened: target, navigationOnly: true },
            };
          }
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        check();
        if (!page || page.ready?.() === false)
          throw new AgentPlanError('页面尚未就绪或没有可用的标准操作');
        revision = page.revision?.();
        return response(page, '菜单导航', { opened: target });
      }
      check();
      if (!page || (target && target !== live.get(path)))
        throw new AgentPlanError('请先进入指定页面');
      if (revision !== page.revision?.())
        throw new AgentPlanError('数据或表单已变化，请重新核对目标');
      if (mode === 'human' && !['read', 'describe'].includes(action)) {
        await page.demonstrate?.(action);
        check();
        if (revision !== page.revision?.())
          throw new AgentPlanError('页面已变化');
      }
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
  if (
    /保存|提交|创建|新增|修改|更新/.test(request) &&
    !/不(?:要|用|必|再|能|准|允许)?(?:提交|保存|创建|新增|修改)|预览|打开.*(?:窗口|表单)/.test(
      request,
    ) &&
    (!/仅填写|只填|不要/.test(request) || /保存|提交/.test(request)) &&
    !batch
  )
    writes.push('save');
  if (
    /导出/.test(request) &&
    !/不导出|不要|仅查看|预览|打开.*(?:窗口|设置)/.test(request)
  )
    writes.push('export');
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
          '仅请求一次人工授权。export 确认当前导出窗口，save 保存已打开表单，delete 指定 row，batchEdit 用 values 填写已选记录，batchDelete 删除已选记录。禁止自行确认。',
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
    if (mode === 'human') {
      await page.demonstrate?.(params.action);
      check();
      if (page.revision?.() !== revision) throw new Error('表单已变化');
    }
    consumed = true;
    return page.commit(params, check, nav?.captureSessionGuard?.(), request, authorization);
  }
  return {
    skill,
    syncLocation: () => {
      const active = navigate();
      if (!active || !directory(active, true).has(active.path)) return;
      path = active.path;
      page = current(path);
      revision = page?.revision?.();
    },
    standardPage: !!pages.get(path)?.some((item) => item.active()),
    commit,
    confirmWrite,
    context: {
      menus: [...entries.values()].slice(0, 200),
      current: entries.get(path),
      data: entries.has(path) && page ? bounded(page) : undefined,
    },
  };
}

// 仅按授权树中的业务名称解析，不接受模型传入的路由、脚本或外部链接。
const menuReasons = {
  context_required: '需要有效对象或页面参数，请从当前记录、标签或授权链接进入',
  page_not_ready: '已切换页面，但页面仍在加载，请重新观察',
  menu_unavailable: '当前授权菜单中没有唯一可操作的入口，请重新查阅目录',
  invalid_route: '目标未注册、已隐藏或不支持站内打开',
  menu_not_ready: '菜单组件未就绪，请重新观察布局',
  menu_changed: '菜单节点已变化，未点击，请重新观察',
  navigation_failed: '菜单选择未完成，请核对当前页面、弹窗和导航状态',
  navigation_unverified: '菜单已选择，但未核实到达目标页，请重新观察当前页面',
  refresh_failed: '授权目录刷新失败，未执行菜单选择',
};
export class MenuFailure extends AgentPlanError {
  constructor(readonly code: keyof typeof menuReasons) {
    super(menuReasons[code]);
  }
}
export async function openSidebar(
  navigate: () => Navigation | undefined,
  title: string,
  signal?: AbortSignal,
  checkpoint?: () => Promise<void>,
) {
  const before = navigate();
  const guard = before?.captureSessionGuard?.();
  if (!before?.selectSidebar || !guard || !title.trim())
    throw new MenuFailure('menu_not_ready');
  const scope = before.scope?.();
  const path = before.path,
    key = before.viewKey;
  await guard();
  signal?.throwIfAborted();
  try {
    await before.refreshMenus?.();
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof AgentPlanError) throw error;
    throw new MenuFailure('refresh_failed');
  }
  await guard();
  signal?.throwIfAborted();
  await checkpoint?.();
  const nav = navigate();
  if (
    !nav?.selectSidebar ||
    nav.scope?.() !== scope ||
    nav.path !== path ||
    key !== nav.viewKey
  )
    throw new AgentPlanError('页面已变化');
  // 仅匹配当前授权目录产生的完整标题或原始层级名。不能截取路径尾段猜测目标。
  function match(active:Navigation){
    const paths=new Map<string,string>();
    const menuPaths = new Map<string, string>();
    const matches=[...directory(active,true,paths,menuPaths)].filter(([key,label])=>
      label===title.trim()||paths.get(key)===title.trim());
    const entry=matches.length===1?matches[0]:undefined;
    if (!entry) return;
    const menuPath = menuPaths.get(entry[0]);
    if (menuPath) return {path:entry[0],menuPath,label:entry[1],breadcrumb:paths.get(entry[0])};
  }
  const initial=match(nav);
  const dest=initial?.path;
  function unchanged(active:Navigation){
    const found=match(active);
    return !!found&&found.path===dest&&found.menuPath===initial?.menuPath&&found.label===initial?.label&&found.breadcrumb===initial?.breadcrumb;
  }
  if (!dest || !initial)
    throw new MenuFailure('menu_unavailable');
  try {
    await nav.selectSidebar(initial.menuPath, async () => {
      await guard();
      signal?.throwIfAborted();
      await checkpoint?.();
      const current = navigate();
      if (
        !current ||
        current.path !== path ||
        current.viewKey !== key ||
        current.scope?.() !== scope ||
        !unchanged(current)
      )
        throw new AgentPlanError('菜单或当前授权已经变化');
    });
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof AgentPlanError) throw error;
    const code = (error as { menuFailure?: keyof typeof menuReasons })?.menuFailure;
    throw new MenuFailure(code && Object.hasOwn(menuReasons, code) ? code : 'navigation_failed');
  }
  for (let attempt = 0; attempt < 100; attempt++) {
    signal?.throwIfAborted();
    const now = navigate();
    if (!now) break;
    if (now.scope?.() !== scope) throw new AgentPlanError('授权已变化');
    if (now.path === dest && unchanged(now)) {
      await guard();
      await nextTick();
      signal?.throwIfAborted();
      await checkpoint?.();
      const arrived = navigate();
      if (!arrived || arrived.scope?.() !== scope || arrived.path !== dest || !unchanged(arrived))
        throw new MenuFailure('navigation_unverified');
      return '已从授权菜单进入' + title + '，请核对当前页面结果';
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new MenuFailure('navigation_unverified');
}
