import { directory, type Navigation } from './page';
import { matchPages, type BusinessPage } from './business-discovery';

// 只投影可导航的本地目录。路径仅在本机用于关联，不能充当模型可见的菜单名。
export function runtimeDirectory(nav: Navigation) {
  const trails = new Map<string, string>();
  const titles = directory(nav, true, trails);
  const counts = new Map<string, number>();
  for (const title of titles.values())
    counts.set(title, (counts.get(title) ?? 0) + 1);
  const metadata = new Map(nav.directory?.().map((page) => [page.path, page]));
  const entries: BusinessPage[] = [];
  for (const [path, title] of titles) {
    const breadcrumb = trails.get(path) || title;
    const page = metadata.get(path);
    entries.push({
      ...page,
      path,
      title: counts.get(title) === 1 ? title : breadcrumb,
      breadcrumb: page?.breadcrumb || breadcrumb,
      names: [...new Set([title, ...(page?.names ?? [])])],
      actions: page?.actions ?? [],
      help: page?.help ?? [],
    });
  }
  return entries;
}

const normalize = (s: string) => s.normalize('NFKC').toLowerCase().trim();
export function searchMenus(pages: BusinessPage[], query: string) {
  const term = normalize(query);
  if (!term) return pages;
  const direct = pages.filter((page) =>
    [page.breadcrumb, ...page.names].some((name) =>
      normalize(name).includes(term),
    ),
  );
  return direct.length ? direct : matchPages(query, pages);
}

// 仅提供有限线索。候选既不触发导航，也不构成操作授权。
export function menuOverview(nav: Navigation, request: string) {
  const pages = runtimeDirectory(nav);
  const safe = (s: string) =>
    !!s &&
    s.length <= 128 &&
    !/(?:密码|令牌|验证码|私钥|密钥|cookie|credential|password|secret|token)|[<>@\r\n/]|https?:|Bearer |sk-|\d{9}|[\w-]{32}/i.test(
      s,
    );
  const labels = pages.map((p) => p.title).filter(safe);
  const segments = typeof Intl.Segmenter === 'function'
    ? [...new Intl.Segmenter('zh', {granularity:'word'}).segment(request)]
      .filter(t => t.isWordLike && t.segment.length >= 2).map(t => t.segment)
    : [];
  const current = pages.find((p) => p.path === nav.path)?.title;
  const matches = matchPages(request, pages).filter((p) => safe(p.title));
  return {
    current: current && safe(current) ? current : undefined,
    total: pages.length,
    candidates: matches.slice(0, 6).map((p) => ({
      menu: p.title,
      titleTerms: [...new Set(segments.filter(term => p.title.includes(term)))],
      group: safe(p.breadcrumb) && p.breadcrumb !== p.title ? p.breadcrumb : undefined,
      actions: p.actions.filter(safe).slice(0, 5),
      moreActions: p.actions.filter(safe).length > 5,
      actionScope: '目录摘要，仅供发现。未列出不代表无权限，可用 discover 续查并观察实际页面',
    })),
    candidateCount: matches.length,
    sample: matches.length ? undefined : labels.slice(0, 12),
  };
}
