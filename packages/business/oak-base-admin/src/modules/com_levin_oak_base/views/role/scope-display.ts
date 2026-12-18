export type ScopeKind = 'domain' | 'org' | 'tenant';

const presets: Record<ScopeKind, Record<string, string>> = {
  tenant: { _ALL_: '全部租户', _DEFAULT_: '用户默认租户', _NONE_: '无租户' },
  domain: { _ALL_: '全部领域', _NONE_: '无领域' },
  org: {
    _ALL_ROOT_: '全部根组织',
    _DEFAULT_: '用户默认组织',
    _NONE_: '无组织',
  },
};
const modes: Record<string, string> = {
  Self: '仅自身',
  DirectChild: '仅直接下级',
  SelfAndDirectChild: '自身及直接下级',
  SelfAndAllChild: '自身及全部下级',
  IdPath: '基于 ID 的路径',
  NamePath: '基于名称的路径',
  Groovy: 'Groovy 表达式',
};

export function formatScope(
  kind: ScopeKind,
  value: unknown,
  names: Record<string, string> = {},
): string {
  if (!Array.isArray(value)) return '';
  return value
    .map((item) => {
      const [id = '', rawMode = 'SelfAndAllChild'] = String(item).split('|');
      const kindLabels = { org: '组织', tenant: '租户', domain: '领域' };
      const label =
        presets[kind][id] || names[id] || `未能解析的${kindLabels[kind]}`;
      if (kind !== 'org' || id === '_NONE_') return label;
      const [mode = '', expression] = rawMode.split('#');
      return `${label}（${modes[mode] || '未知匹配方式'}${expression ? '，具体规则见数据权限配置' : ''}）`;
    })
    .join('、');
}

/** 仅汇总列表已授权返回的规则，不补查角色详情或显示内部标识。 */
export function orgScopeSummary(
  record: Record<string, unknown>,
  names: Record<string, string>,
) {
  // 两个字段受同一属性组控制。响应序列化可能省略空的一侧，不因此丢弃另一侧。
  const read = (value: unknown) => {
    if (value == null) return [];
    if (!Array.isArray(value)) return undefined;
    return value.map((rule) => formatScope('org', [rule], names));
  };
  const allowed = read(record.orgScopeList);
  const denied = read(record.deniedOrgScopeList);
  if (
    !allowed ||
    !denied ||
    (!Object.hasOwn(record, 'orgScopeList') &&
      !Object.hasOwn(record, 'deniedOrgScopeList'))
  ) {
    return { allowed: [], denied: [], complex: false, summary: '不可见' };
  }
  const count = allowed.length + denied.length;
  const first = allowed[0] ?? denied[0] ?? '';
  const summary =
    count === 0
      ? '未设置'
      : count === 1
        ? (allowed.length ? '允许' : '禁止') + first
        : [
            allowed.length && `允许 ${allowed.length} 项`,
            denied.length && `禁止 ${denied.length} 项`,
          ]
            .filter(Boolean)
            .join('，');
  const complex =
    count > 1 ||
    [record.orgScopeList, record.deniedOrgScopeList].some(
      (rules) =>
        Array.isArray(rules) &&
        rules.some((rule) => String(rule).includes('#')),
    );
  return { allowed, denied, summary, complex };
}
