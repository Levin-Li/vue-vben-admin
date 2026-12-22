import type { AdminFrontendModule } from '../../module-contract';
import type { Navigation } from './page';
import type { AgentSkill } from './skills';

export interface BusinessPage {
  actions: string[];
  breadcrumb: string;
  help: string[];
  names: string[];
  title: string;
}
const normalize = (value: string) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s，,。？！?!]/g, '');
const shortName = (value: string) =>
  normalize(value)
    .split(/状态与|状态及|、/)[0]!
    .replace(/^系统/, '')
    .replace(/(?:管理|列表|状态|设置|查询|详情|维护)$/, '');
const internal = (path: string) => /^\/(?!\/)[^?#\\]+$/.test(path);

// 每轮从当前账号的菜单重新投影。模块映射只用于补充标题，不能创建入口或授予操作。
export function localBusinessPages(
  nav: Navigation,
  modules: AdminFrontendModule[],
  allows: (codes: string[]) => boolean,
) {
  const pages: BusinessPage[] = [];
  const mappings = modules.flatMap((m) => m.backendRouteMappings ?? []);
  const help = modules.flatMap((m) => m.agentHelp ?? []);
  function visit(nodes: Navigation['menus'], parents: string[]) {
    for (const node of nodes) {
      if (node.disabled || node.show === false) continue;
      const label = node.name?.trim().slice(0, 80);
      if (node.children?.length)
        visit(node.children, label ? [...parents, label] : parents);
      if (!internal(node.path) || node.children?.length) continue;
      const route = nav.resolve?.(node.path) ?? nav.resolveView?.(node.path);
      if (!route && (nav.resolve || nav.resolveView)) continue;
      const path = route?.path ?? node.path;
      if (!internal(path)) continue;
      const title = route?.title || label;
      if (!title) continue;
      const matches = mappings.filter((m) => m.path === path && !m.hideInMenu);
      const mapping = matches.length === 1 ? matches[0] : undefined;
      if (
        mapping?.requireAuthorizations?.length &&
        !allows(mapping.requireAuthorizations)
      )
        continue;
      const names = [
        ...new Set(
          [title, label, mapping?.title, mapping?.resource].filter(
            (n): n is string => !!n,
          ),
        ),
      ];
      const actions = (mapping?.operations ?? [])
        .filter(
          (op) =>
            op.requireAuthorizations?.length &&
            allows(op.requireAuthorizations),
        )
        .map((op) => op.label);
      const docs = help.filter(
        (doc) =>
          doc.pages.some((p) => p.path === path) ||
          (!doc.pages.length &&
            names.some((n) => n.length >= 3 && doc.title.includes(n))),
      );
      pages.push({
        title,
        names,
        actions: [...new Set(actions)],
        breadcrumb: [...parents, label || title].join(' → '),
        help: docs.map((doc) => doc.title).slice(0, 3),
      });
    }
  }
  visit(nav.menus, []);
  return pages;
}

export function matchPages(text: string, pages: BusinessPage[]) {
  const query = normalize(text);
  const ranked = pages
    .map((page) => {
      const exact = query.includes(normalize(page.breadcrumb));
      const names = page.names.flatMap((n) => [normalize(n), shortName(n)]);
      const action = page.actions.some(
        (label) => label.length >= 4 && query.includes(normalize(label)),
      );
      const score = Math.max(
        action ? 1 : 0,
        ...names
          .filter((n) => n.length >= 2 && query.includes(n))
          .map((n) => n.length),
        ...page.help
          .filter((h) => query.includes(normalize(h)))
          .map((h) => h.length),
      );
      return { page, score: exact ? 1000 + page.breadcrumb.length : score };
    })
    .filter((item) => item.score);
  const max = Math.max(...ranked.map((r) => r.score));
  return ranked.filter((r) => r.score === max).map((r) => r.page);
}

export function pageGuide(page: BusinessPage) {
  return [
    '菜单入口：' + page.breadcrumb,
    page.actions.length
      ? '当前权限下已登记的操作：' +
        page.actions.slice(0, 12).join('、') +
        '。具体可用性以页面记录状态为准。'
      : '',
    ...page.help.map((name) => '可查阅《' + name + '》。'),
    '本轮仅定位入口，未提交修改。',
  ]
    .filter(Boolean)
    .join('\n');
}

export function countSubject(text: string) {
  const q = normalize(text).replace(
    /^(?:请问|请帮我查一下|帮我查一下|请查询|查询)?(?:现在|目前|当前)?(?:系统中|系统里|系统内|系统|平台上|平台)?(?:现在|目前|当前)?(?:一共|总共|总计)?/,
    '',
  );
  const name =
    /^有?(?:多少|几)(?:个|条|笔|家|张|份|名)?([\p{L}\d_-]{2,40})$/u.exec(
      q,
    )?.[1] ??
    /^([\p{L}\d_-]{2,40}?)(?:总数|数量|有多少(?:个|条|笔|家|张|份|名)?|有几个)$/u.exec(
      q,
    )?.[1];
  return name?.replace(/^系统/, '');
}

function subject(skill: AgentSkill) {
  return (
    skill.subject || skill.permission.replace(/(?:查询|查看|读取)?权限$/, '')
  );
}

export function countSkills(
  name: string,
  skills: AgentSkill[],
  page?: BusinessPage,
) {
  const lists = skills.filter(
    (s) =>
      s.risk === 'read' &&
      s.id.endsWith('.list') &&
      !s.inputSchema.required.length &&
      s.execute,
  );
  const exact = lists.filter((s) => {
    const names = [subject(s), s.id.split('.').at(-2) ?? ''];
    // 别名必须来自同一已授权页面。保留筛选修饰语，不把“已停用设备”当成全部设备。
    const aliases = page?.names.some(
      (n) => normalize(n) === name || shortName(n) === name,
    )
      ? page.names.map(normalize)
      : [];
    return names.some(
      (n) =>
        normalize(n) === name ||
        shortName(n) === name ||
        aliases.includes(normalize(n)),
    );
  });
  return exact;
}

export function relevantSkills(text: string, skills: AgentSkill[]) {
  const q = normalize(text);
  return skills.filter((s) =>
    [subject(s), shortName(subject(s))].some(
      (n) => n.length >= 2 && q.includes(normalize(n)),
    ),
  );
}
