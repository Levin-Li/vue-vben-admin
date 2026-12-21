import type {
  ReportPageDesign,
  ReportParameter,
} from '../../api/report-definition-management-service';

export interface ReportCascade {
  parent: string;
  child: string;
  when: string;
  allow: string[];
}

// 只对服务端提供的选项求交集，规则本身不能新增选项。
export function visibleChoices(
  parameter: ReportParameter,
  rules: ReportCascade[] | undefined,
  values: Record<string, string>,
) {
  const choices = parameter.choices ?? [];
  const filters = rules?.filter((r) => r.child === parameter.key);
  if (!filters?.length) return choices;
  const match = filters.find((r) => values[r.parent] === r.when);
  return choices.filter((c) => match?.allow.includes(c.value));
}

export function resetChildren(key: string, rules: ReportCascade[] | undefined) {
  const cleared = new Set<string>();
  function visit(id: string) {
    for (const rule of rules ?? []) {
      if (
        rule.parent === id &&
        rule.child !== key &&
        !cleared.has(rule.child)
      ) {
        cleared.add(rule.child);
        visit(rule.child);
      }
    }
  }
  visit(key);
  return [...cleared];
}

export function cascadeIssue(
  design: ReportPageDesign,
  allowed: Map<string, string[]>,
) {
  const rules = design.filterLayout?.cascades;
  if (!rules) return '';
  if (!Array.isArray(rules) || rules.length > 128)
    return '最多配置 128 个级联对应关系';
  const parents = new Map<string, string>();
  const pairs = new Set<string>();
  for (const r of rules) {
    if (
      !r ||
      !Array.isArray(r.allow) ||
      !r.allow.length ||
      r.allow.length > 128 ||
      new Set(r.allow).size !== r.allow.length ||
      !allowed.get(r.parent)?.includes(r.when) ||
      r.allow.some((v) => !allowed.get(r.child)?.includes(v))
    )
      return '请从当前公共枚举筛选项中选择级联值';
    if (
      design.components.some(
        (c) =>
          Object.values(c.bindings).includes(r.child) &&
          !Object.values(c.bindings).includes(r.parent),
      )
    )
      return '使用子条件的图表也需绑定父条件';
    const pair = JSON.stringify([r.child, r.when]);
    if (
      pairs.has(pair) ||
      (parents.has(r.child) && parents.get(r.child) !== r.parent)
    )
      return '同一子项只允许一个父项，每个父值只能配置一次';
    pairs.add(pair);
    parents.set(r.child, r.parent);
    if (
      resetChildren(r.child, rules).includes(r.parent) ||
      r.child === r.parent
    )
      return '级联条件不能形成循环';
  }
  return '';
}
