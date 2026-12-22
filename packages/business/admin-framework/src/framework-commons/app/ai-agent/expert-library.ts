import index from './experts/library/index.json';
import local from './experts/catalog.json';

export interface LibraryCard {
  id: string;
  name: string;
  description: string;
  category: string;
}
type Section = { title: string; lines: string[] };
const summaries = import.meta.glob<LibraryCard[]>(
  './experts/library/groups/*.json',
  { import: 'default' },
);
const bodies = import.meta.glob<Section[]>('./experts/library/text/*.json', {
  import: 'default',
});
const normalize = (s: string) => s.replace(/\s+/g, '').toLowerCase();
const projectIds = new Set(local.map((c) => c.id));
const projectNames = new Set(local.map((c) => normalize(c.name)));

function hits(input: string, label: string) {
  const terms = new Set<string>();
  for (let i = 1; i < label.length; i++) {
    const word = label.slice(i - 1, i + 1);
    if (
      input.includes(word) &&
      ![
        '评估',
        '风险',
        '专家',
        '管理',
        '分析',
        '工程',
        '设计',
        '工作',
        '优化',
        '方案',
        '助手',
        '策略',
      ].includes(word)
    )
      terms.add(word);
  }
  return Math.min(terms.size, 12);
}
function score(input: string, name: string) {
  const label = normalize(name);
  if (input.includes(label)) return 100 + label.length;
  const stem = label.replace(
    /(?:分析师|工程师|专家|策略师|设计师|管理师|顾问|助理|专员|经理|架构师|运营|管理)$/,
    '',
  );
  if (
    stem.length >= 2 &&
    input.includes(stem) &&
    ![
      '风险',
      '系统',
      '用户',
      '客户',
      '数据',
      '业务',
      '产品',
      '软件',
      '服务',
      '平台',
      '系统权限',
    ].includes(stem)
  )
    return 40 + stem.length;
  // 标题中的专业对象与动作可以分开出现，例如“审查采购合同”。
  const count = hits(input, stem);
  return count >= 2 && stem.length >= 4 ? 20 + count : count;
}
export async function libraryCandidates(text: string, prior?: string) {
  const input = normalize(text.slice(0, 600));
  const groups = index.groups
    .map((group) => ({
      category: group.category,
      value:
        prior && group.ids.includes(prior)
          ? 500
          : Math.max(...group.names.map((name) => score(input, name))),
    }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value);
  const threshold = (groups[0]?.value ?? 0) >= 20 ? 20 : 1;
  const cards = await Promise.all(
    groups
      .filter((g) => g.value >= threshold)
      .slice(0, 3)
      .map(
        async (g) =>
          (await summaries[
            './experts/library/groups/' + g.category + '.json'
          ]?.()) ?? [],
      ),
  );
  return cards
    .flat()
    .filter(
      (card) =>
        !projectIds.has(card.id) && !projectNames.has(normalize(card.name)),
    )
    .map((card) => {
      const title = score(input, card.name);
      return {
        card,
        score:
          card.id === prior
            ? 500
            : title + hits(input, normalize(card.description)) / 20,
      };
    })
    .filter((r) => r.score >= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

export async function excerpt(card: LibraryCard, text: string) {
  const read = bodies['./experts/library/text/' + card.id + '.json'];
  if (!read) return;
  const sections = await read();
  const input = normalize(text.slice(0, 600));
  const weight = (s: string) => hits(input, normalize(s));
  const ranked = sections
    .map((s) => ({
      ...s,
      weight: 3 * weight(s.title) + Math.max(...s.lines.map(weight)),
    }))
    .sort((a, b) => b.weight - a.weight);
  let result = card.description;
  for (const section of ranked.slice(0, 3)) {
    const lines = [...section.lines]
      .sort((a, b) => weight(b) - weight(a))
      .slice(0, 3);
    for (const line of lines) {
      const piece = '\n' + section.title + ' · ' + line;
      if (result.length + piece.length <= 680) result += piece;
    }
  }
  return result;
}
