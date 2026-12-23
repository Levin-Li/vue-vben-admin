// 仅索引模型主动检索的业务元数据。不读取用户原话、历史、参数或接口结果。
type Entry = {
  name: string;
  subject: string;
  description: string;
  available: () => boolean;
  install: () => void;
};
const normalize = (s: string) => s.toLowerCase().replace(/[\s._-]+/g, '');
const pageSize = 4;
const windowSize = 12;

export function createToolDirectory() {
  const entries = new Map<string, Entry & { rank: (term: string) => number }>();
  const visible = new Set<string>();
  const installed = new Set<string>();
  function register(entry: Entry) {
    if (entries.has(entry.name)) throw Error('重复工具名称：' + entry.name);
    const name = normalize(entry.name),
      subject = normalize(entry.subject),
      description = normalize(entry.description);
    function rank(term: string) {
      if (name === term) return 0;
      if (subject === term || name.startsWith(term)) return 1;
      if (subject.includes(term) || name.includes(term)) return 2;
      if (description.startsWith(term)) return 3;
      return description.includes(term) ? 4 : Infinity;
    }
    entries.set(entry.name, { ...entry, rank });
  }
  function search(query: string, page: number) {
    const terms = [
      ...new Set(
        query
          .split(/[,，、]/)
          .map(normalize)
          .filter(Boolean),
      ),
    ];
    if (!terms.length) return { tools: [], hasMore: false };
    // 同时查多个主题时交错展示，避免一个主题占满第一页。
    const candidates = [...entries.values()].filter(
      (e) => terms.some((t) => Number.isFinite(e.rank(t))) && e.available(),
    );
    const matches = terms.map((term) =>
      candidates
        .filter((e) => Number.isFinite(e.rank(term)))
        .sort((a, b) => a.rank(term) - b.rank(term)),
    );
    const ordered = new Set<Entry>();
    for (let i = 0; i < Math.max(...matches.map((m) => m.length)); i++) {
      for (const group of matches) if (group[i]) ordered.add(group[i]!);
    }
    const hits = [...ordered];
    const start = (page - 1) * pageSize;
    const tools = hits.slice(start, start + pageSize).map((entry) => {
      if (!installed.has(entry.name)) {
        entry.install();
        installed.add(entry.name);
      }
      visible.delete(entry.name);
      visible.add(entry.name);
      if (visible.size > windowSize)
        visible.delete(visible.values().next().value!);
      return entry.name;
    });
    // 完整描述及 schema 由下一次 SDK 请求提供，不在工具响应中重复。
    return { tools, hasMore: start + pageSize < hits.length };
  }
  return { register, search, enabled: (name: string) => visible.has(name) };
}
