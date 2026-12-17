import type { AgentSkill } from './skills';
import { shallowReactive } from 'vue';

const titles = new Map([
  ['/clob/V1/Customer', '客户'],
  ['/clob/V1/Demo', '示例管理'],
  ['/clob/V1/SupplierPartner', '供应伙伴'],
  ['/clob/V1/ChannelPartner', '渠道伙伴'],
]);
interface Menu {
  path: string;
  children?: Menu[];
  disabled?: boolean;
  show?: boolean;
}
interface Page {
  active: () => boolean;
  context: () => unknown;
  act: (args: Record<string, unknown>, check: () => void) => Promise<string>;
}
export interface Navigation {
  menus: Menu[];
  path: string;
  open: (path: string) => Promise<unknown>;
}
const pages = shallowReactive(new Map<string, Page>());
export function registerPage(path: string, base: string, page: Page) {
  if (titles.has(path) && path === '/clob/V1' + base) pages.set(path, page);
  return () => {
    if (pages.get(path) === page) pages.delete(path);
  };
}
function allowed(menus: Menu[]): string[] {
  return menus.flatMap((menu) =>
    menu.show === false || menu.disabled
      ? []
      : [
          ...(titles.has(menu.path) ? [menu.path] : []),
          ...allowed(menu.children ?? []),
        ],
  );
}
export function pageTitle(nav?: Navigation) {
  return nav && allowed(nav.menus).includes(nav.path)
    ? titles.get(nav.path)
    : undefined;
}
function active(nav: Navigation) {
  const page = pages.get(nav.path);
  return pageTitle(nav) && page?.active() ? page : undefined;
}

export function pageTools(
  navigate: () => Navigation | undefined,
  request: string,
) {
  const nav = navigate();
  if (!nav || !allowed(nav.menus).length) return;
  let path = nav.path;
  let page = active(nav);
  const check = () => {
    const now = navigate();
    if (!now || now.path !== path || !page || active(now) !== page)
      throw new Error('页面已变化或共享已关闭，请重新发起操作');
  };
  const intents = {
    open: /打开|进入|切换|前往|查询|查找|新增|编辑|删除/,
    query: /查询|查找|搜|筛选|查一下/,
    select: /选中|选择|勾选/,
    detail: /详情|查看|打开/,
    create: /新建|新增|创建|添加/,
    edit: /修改|编辑|更改|填写/,
    locateDelete: /删除/,
  };
  const skill: AgentSkill = {
    id: 'page.assist',
    permission: 'currentPage',
    risk: 'read',
    maxRecords: 1,
    description:
      '辅助操作已授权页面。action=open/query/select/detail/create/edit/locateDelete，target=菜单名，row=从1起行号，name=查询或填写名称，shortName=简称。仅准备，不提交。',
    inputSchema: {
      required: ['action'],
      properties: {
        action: { type: 'string', enum: Object.keys(intents) },
        target: { type: 'string', maxLength: 20 },
        row: { type: 'integer', minimum: 1, maximum: 20 },
        name: { type: 'string', minLength: 1, maxLength: 100 },
        shortName: { type: 'string', minLength: 1, maxLength: 64 },
      },
    },
    async execute(args) {
      const action = args.action as keyof typeof intents;
      const now = navigate();
      if (!now || now.path !== path || !intents[action].test(request))
        throw new Error('请明确指定页面和操作');
      if (action === 'open') {
        const dest = allowed(now.menus).find(
          (p) => titles.get(p) === args.target,
        );
        if (!dest || !request.includes(String(args.target)))
          throw new Error('请指定有权限的菜单名称');
        await now.open(dest);
        if (navigate()?.path !== dest) throw new Error('未能打开目标菜单');
        path = dest;
        page = active(navigate()!);
        return { count: 1, data: { opened: args.target }, source: '菜单导航' };
      }
      if (
        path === '/clob/V1/Demo' &&
        action !== 'select' &&
        action !== 'locateDelete'
      )
        throw new Error('示例管理仅支持选行或定位删除');
      page ??= active(now);
      check();
      if (args.target && args.target !== titles.get(path))
        throw new Error('请先进入指定菜单');
      const result = await page!.act(args, check);
      check();
      return {
        count: 1,
        data: { result, page: page!.context() },
        source: titles.get(path)!,
      };
    },
  };
  return {
    skill,
    context: {
      menus: allowed(nav.menus).map((p) => titles.get(p)),
      current: pageTitle(nav),
      data: page?.context(),
    },
  };
}
