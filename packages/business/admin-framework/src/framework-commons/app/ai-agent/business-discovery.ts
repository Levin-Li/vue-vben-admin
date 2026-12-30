import { isAgentTenant } from '../../agent-operation-policy';
import type { AdminFrontendModule } from '../../module-contract';
import type { Navigation } from './page';

export interface BusinessPage {
  path?: string;
  actions: string[];
  operations?: Array<{ label: string; description: string }>;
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
      if (
        !internal(path) ||
        isAgentTenant((route as { resource?: string })?.resource || path)
      )
        continue;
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
      const allowedOps = (mapping?.operations ?? []).filter(
        (op) =>
          op.requireAuthorizations?.length && allows(op.requireAuthorizations),
      );
      const actions = allowedOps.map((op) => op.label);
      const operations = allowedOps.flatMap(({ label, description }) => {
        const note = description?.trim();
        if (
          !note ||
          note === label ||
          note.length > 180 ||
          /https?:|[<>@]|[\r\n]|Bearer |sk-|password|secret|token|[a-z0-9_-]{32,}/i.test(
            note,
          )
        )
          return [];
        return [{ label, description: note }];
      });
      const docs = help.filter(
        (doc) =>
          doc.pages.some((p) => p.path === path) ||
          (!doc.pages.length &&
            names.some((n) => n.length >= 3 && doc.title.includes(n))),
      );
      pages.push({
        path,
        title,
        names,
        actions: [...new Set(actions)],
        ...(operations.length ? { operations } : {}),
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
      // 同长度别名或简称不能盖过实际菜单全名。只影响检索，不替模型决定入口。
      const title = normalize(page.title);
      const fullTitle = title.length >= 2 && query.includes(title);
      return { page, score: exact ? 1000 + page.breadcrumb.length : score + (fullTitle ? 0.5 : 0) };
    })
    .filter((item) => item.score);
  const max = Math.max(...ranked.map((r) => r.score));
  const best = ranked.filter((r) => r.score === max).map((r) => r.page);
  if (best.some(p => query.includes(normalize(p.title))) ||
      typeof Intl.Segmenter !== 'function') return best;
  // 只补充检索候选。保留并列结果，不按词派发操作或代选业务对象。
  const words = new Intl.Segmenter('zh', { granularity: 'word' });
  const combined = pages.filter(page => {
    const title = shortName(page.title);
    const terms = new Set([...words.segment(title)]
      .filter(t => t.isWordLike && t.segment.length >= 2)
      .map(t => t.segment));
    if (terms.size >= 2 && [...terms].every(term => query.includes(term))) return true;
    // 仅在完整名称未命中时补充至少四字的词边界前缀，避免单个短词扩散。
    return !best.length && [...words.segment(title)].some(({ index }) =>
      index >= 4 && query.includes(title.slice(0, index)),
    );
  });
  return [...new Set([...combined, ...best])];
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
