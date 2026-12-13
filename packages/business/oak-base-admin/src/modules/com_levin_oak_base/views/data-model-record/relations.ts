export interface CandidateRule {
  mode: 'AND' | 'OR' | 'NOT' | 'MATCH';
  children?: CandidateRule[];
  field?: string;
  source?: 'VALUE' | 'FIELD' | 'ACTOR';
  ref?: string;
  values?: string[];
}
export interface Relation {
  target:
    | 'USER'
    | 'ORG'
    | 'BOTH'
    | 'CUSTOMER'
    | 'CHANNEL'
    | 'SUPPLIER'
    | 'MODEL';
  label: string;
  model?: string;
  multiple?: boolean;
  orgTypes?: string[];
  orgCategories?: string[];
  userTypes?: string[];
  userCategories?: string[];
  rule?: CandidateRule;
}
export type Row = Record<string, unknown>;
export const actorLabels = {
  id: '当前用户编号',
  name: '当前用户姓名',
  telephone: '当前用户手机',
  email: '当前用户邮箱',
  type: '当前用户类型',
  category: '当前用户分类',
  orgId: '所属组织编号',
  orgType: '所属组织类型',
  orgCategory: '所属组织类别',
  tenantId: '当前租户编号',
};
export const sources = {
  USER: '只选用户',
  ORG: '只选组织',
  BOTH: '用户和组织都可选',
  CUSTOMER: '客户',
  SUPPLIER: '供应伙伴',
  CHANNEL: '渠道伙伴',
  MODEL: '其他动态对象',
};
export const isPeople = (t: Relation['target']) =>
  ['USER', 'ORG', 'BOTH'].includes(t);
export function actorValues(user: Row, org: Row = {}): Row {
  return {
    id: user.id ?? user.userId,
    name: user.name ?? user.realName,
    telephone: user.telephone ?? user.mobile,
    email: user.email,
    type: user.type ?? user.userType,
    category: user.category ?? user.userCategory,
    orgId: user.orgId,
    orgType: user.orgType ?? org.type,
    orgCategory: user.orgCategory ?? org.category,
    tenantId: user.tenantId,
  };
}
export function ids(value: unknown): string[] {
  return Array.isArray(value)
    ? value.flatMap(ids)
    : String(value ?? '')
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean);
}
export function dependencies(rule?: CandidateRule): string[] {
  if (!rule) return [];
  return rule.mode === 'MATCH'
    ? rule.source === 'FIELD' && rule.ref
      ? [rule.ref]
      : []
    : (rule.children || []).flatMap(dependencies);
}
export function clearRelated(
  fields: Array<{ name: string; relation?: Relation }>,
  state: Row,
  changed: string,
) {
  const pending = new Set([changed]);
  for (const name of pending)
    for (const f of fields) {
      if (
        !pending.has(f.name) &&
        dependencies(f.relation?.rule).includes(name)
      ) {
        state[f.name] = undefined;
        pending.add(f.name);
      }
    }
}
export function validLinks(
  fields: Array<{ name: string; relation?: Relation }>,
) {
  const links = new Map(
    fields.map((f) => [f.name, dependencies(f.relation?.rule)]),
  );
  const done = new Set<string>();
  function check(key: string, seen = new Set<string>()): boolean {
    if (done.has(key)) return true;
    if (seen.has(key) || !links.has(key)) return false;
    seen.add(key);
    if (!links.get(key)!.every((k) => check(k, seen))) return false;
    seen.delete(key);
    done.add(key);
    return true;
  }
  return fields.every((f) => check(f.name));
}
// 缺少来源时整组暂停。候选本身缺少目标列时用未知值，不能被“排除”反转为通过。
export function candidateFilter(
  rule: CandidateRule | undefined,
  state: Row,
  actor: Row,
) {
  type Test = (row: Row) => boolean | undefined;
  let missing = '';
  function build(node: CandidateRule, depth = 1): Test {
    if (depth > 6) throw Error('筛选条件最多六层');
    if (node.mode === 'MATCH') {
      const ref = node.ref || '';
      const values =
        node.source === 'VALUE'
          ? node.values || []
          : node.source === 'FIELD'
            ? ids(Object.hasOwn(state, ref) ? state[ref] : null)
            : ids(Object.hasOwn(actor, ref) ? actor[ref] : null);
      if (!node.field || !values.length)
        missing =
          node.source === 'FIELD'
            ? '请先填写关联条件所需的内容'
            : node.source === 'ACTOR'
              ? '当前登录人资料不完整'
              : '请补全筛选条件';
      return (row) => {
        const key = node.field!;
        if (!Object.hasOwn(row, key) || row[key] == null) return undefined;
        const candidates = Array.isArray(row[key])
          ? (row[key] as unknown[])
          : [row[key]];
        return candidates.some((value) => values.includes(String(value)));
      };
    }
    const children = (node.children || []).map((c) => build(c, depth + 1));
    if (!children.length) missing = '请添加筛选条件';
    return (row) => {
      const results = children.map((test) => test(row));
      if (node.mode === 'NOT')
        return results[0] === undefined ? undefined : !results[0];
      if (node.mode === 'AND')
        return results.includes(false)
          ? false
          : results.includes(undefined)
            ? undefined
            : true;
      return results.includes(true)
        ? true
        : results.includes(undefined)
          ? undefined
          : false;
    };
  }
  const test = rule ? build(rule) : () => true;
  return { missing, match: (row: Row) => !missing && test(row) === true };
}
export function checkRule(rule?: CandidateRule, depth = 1): boolean {
  if (!rule) return true;
  if (depth > 6) return false;
  if (rule.mode === 'MATCH')
    return Boolean(
      rule.field && (rule.source === 'VALUE' ? rule.values?.length : rule.ref),
    );
  return Boolean(
    rule.children?.length &&
    rule.children.every((child) => checkRule(child, depth + 1)),
  );
}
export const newMatch = (): CandidateRule => ({
  mode: 'MATCH',
  source: 'VALUE',
  values: [],
});
