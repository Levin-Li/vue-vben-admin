import { isAgentTenant } from '../../agent-operation-policy';
import type { Navigation } from './page';
import type { AdminFrontendModule } from '../../module-contract';

export interface DocumentSource {
  version: string;
  documents: Array<{
    id: string;
    title: string;
    audience: string;
    module: string;
    resource?: string;
    pages: Array<{ path: string }>;
    sha256: string;
  }>;
  sections: Record<
    string,
    Array<{ title: string; start: number; end: number; keywords: string[] }>
  >;
  read: (id: string) => Promise<string>;
}

const normalize = (s: string) =>
  s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
const fallback = '可继续观察授权页面，使用实时控件、DOM 或经批准的图像。';

// 引用只在本次工具会话有效。检索只读目录，正文只能经当前清单和原文档中心读取。
export function createDocumentLookup(
  modules: () => AdminFrontendModule[],
  navigate: () => Navigation | undefined,
) {
  const refs = new Map<string, string>();
  const known = new Map<string, string>();
  const scope = navigate()?.scope?.();
  return async ({
    query,
    ref,
    offset,
  }: {
    query: string;
    ref: string;
    offset: number;
  }) => {
    const nav = navigate();
    if (!nav || nav.scope?.() !== scope) return { error: '身份已变化' };
    const guard = nav.captureSessionGuard?.();
    await guard?.();
    const sources = await Promise.all(
      modules().map(async (m) => ({
        module: m,
        source: await m.agentDocuments?.(),
      })),
    );
    await guard?.();
    if (!navigate() || navigate()?.scope?.() !== scope)
      return { error: '身份已变化' };
    const pages = () => navigate()?.directory?.() ?? [];
    const current = pages();
    const route = nav.resolve?.(nav.path);
    const active = route?.path ?? nav.path;
    const words = query
      .trim()
      .split(/[\s,，]+/)
      .filter(Boolean)
      .map(normalize);
    const visible = (
      doc: DocumentSource['documents'][number],
      list: ReturnType<typeof pages>,
    ) =>
      list.filter(
        (p) =>
          doc.pages.some((link) => link.path === p.path) ||
          (!doc.pages.length && doc.resource && p.names.includes(doc.resource)),
      );
    const hits = [];
    if (!Number.isSafeInteger(offset) || offset < 0)
      return { error: '位置无效' };
    for (const { module, source } of sources) {
      if (!source) continue;
      for (const doc of source.documents) {
        if (
          isAgentTenant(doc.resource) ||
          doc.pages.some((p) => isAgentTenant(p.path))
        )
          continue;
        const linked = visible(doc, current);
        if (doc.pages.length && !linked.length) continue;
        const here = linked.some(
          (p) =>
            p.path === active ||
            (!!route?.resource && route.resource === doc.resource),
        );
        if (!ref && !words.length && !here) continue;
        const labels = [
          doc.title,
          doc.id,
          doc.module,
          doc.resource ?? '',
          doc.audience,
          ...linked.flatMap((p) => [p.breadcrumb, ...p.actions]),
        ]
          .map(normalize)
          .join(' ');
        for (const [index, section] of (
          source.sections[doc.id] ?? []
        ).entries()) {
          const key = JSON.stringify([
            module.name,
            source.version,
            doc.id,
            doc.sha256,
            index,
          ]);
          if (ref) {
            if (refs.get(ref) !== key) continue;
            if (offset >= section.end - section.start)
              return { error: '章节位置无效' };
            const text = await source.read(doc.id);
            await guard?.();
            if (
              !navigate() ||
              navigate()?.scope?.() !== scope ||
              !modules().includes(module) ||
              (doc.pages.length && !visible(doc, pages()).length)
            )
              return { error: '文档范围已变化，请重新检索' };
            if (section.end > text.length) return { error: '正文与索引不一致' };
            const start = section.start + offset;
            const end = Math.min(section.end, start + 1200);
            return {
              source: doc.title,
              id: doc.id,
              version: source.version,
              section: section.title,
              content: text.slice(start, end),
              next: end < section.end ? end - section.start : null,
            };
          }
          const title = normalize(section.title);
          const hints = section.keywords.map(normalize).join(' ');
          if (
            !words.every(
              (w) =>
                labels.includes(w) || title.includes(w) || hints.includes(w),
            )
          )
            continue;
          const score = words.reduce(
            (n, w) => n + (title.includes(w) ? 6 : hints.includes(w) ? 3 : 0),
            (here ? 2 : 0) + (doc.audience === '开发者' ? 0 : 1),
          );
          hits.push({
            key,
            score,
            doc,
            section,
            page: linked.find((p) => p.path === active) ?? linked[0],
          });
        }
      }
    }
    if (ref) return { error: '文档引用无效或已过期，请重新检索' };
    hits.sort((a, b) => b.score - a.score);
    const items = hits
      .slice(offset, offset + 6)
      .map(({ key, doc, section, page }) => {
        const ref = known.get(key) ?? crypto.randomUUID();
        known.set(key, ref);
        refs.set(ref, key);
        return {
          ref,
          id: doc.id,
          module: doc.module,
          title: doc.title,
          section: section.title,
          audience: doc.audience,
          page: page?.breadcrumb,
          actions: page?.actions.slice(0, 5),
        };
      });
    return {
      items,
      next: offset + items.length < hits.length ? offset + items.length : null,
      hint: items.length ? undefined : fallback,
    };
  };
}
