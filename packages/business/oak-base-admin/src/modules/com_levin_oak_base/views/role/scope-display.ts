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
