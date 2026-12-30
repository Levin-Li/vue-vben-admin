import type {
  UserOrgSelectorKind,
  UserOrgSelectorOrgLoadMode,
  UserOrgSelectorRecord,
  UserOrgTreeSelectNode,
} from './user-org-selector-types';

const SELECTED_GROUP_KEY = '__selected_user_org_records__';

const ORG_TYPE_ICON_MAP: Record<string, string> = {
  Branch: 'lucide:building',
  Company: 'lucide:building-2',
  Department: 'lucide:git-fork',
  ExternalOrg: 'lucide:handshake',
  Group: 'lucide:users',
  Team: 'lucide:users-round',
  TempOrg: 'lucide:calendar-clock',
};

export function getUserOrgSelectorNodeIcon(
  node: Pick<UserOrgSelectorRecord, 'kind' | 'type'>,
) {
  if (node.kind === 'user') {
    return 'lucide:user-round';
  }

  if (node.kind === 'tenant') {
    return 'lucide:landmark';
  }

  return ORG_TYPE_ICON_MAP[String(node.type || '')] || 'lucide:network';
}

export function normalizeSelectorTypes(value?: string | string[]): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item || '').trim()).filter(Boolean);
  }

  const normalized = String(value || '').trim();
  return normalized ? [normalized] : [];
}

export function encodeUserOrgSelectorKey(
  kind: UserOrgSelectorKind,
  id: string,
) {
  return `${kind}:${encodeURIComponent(id)}`;
}

export function decodeUserOrgSelectorKey(value?: unknown):
  | {
      id: string;
      kind: UserOrgSelectorKind;
    }
  | undefined {
  const text = String(value || '');
  const separatorIndex = text.indexOf(':');

  if (separatorIndex <= 0) {
    return undefined;
  }

  const kind = text.slice(0, separatorIndex);

  if (kind !== 'tenant' && kind !== 'org' && kind !== 'user') {
    return undefined;
  }

  return {
    id: decodeURIComponent(text.slice(separatorIndex + 1)),
    kind,
  };
}

function getRawChildren(item: Record<string, any>) {
  const children =
    item.children || item.childList || item.subList || item.orgList || [];
  return Array.isArray(children) ? children.filter(Boolean) : [];
}

function getRawOrgType(item: Record<string, any>) {
  return item.type ?? item.orgType ?? item.typeCode;
}

function getRawHasChildren(item: Record<string, any>, childrenLength: number) {
  if (childrenLength > 0) {
    return true;
  }

  if (typeof item.isLeaf === 'boolean') {
    return !item.isLeaf;
  }

  if (typeof item.hasChildren === 'boolean') {
    return item.hasChildren;
  }

  if (typeof item.childrenCount === 'number') {
    return item.childrenCount > 0;
  }

  return false;
}

export function isUserOrgSelectorTypeMatched(
  type: unknown,
  acceptedTypes: string[],
) {
  if (acceptedTypes.length === 0) {
    return true;
  }

  return acceptedTypes.includes(String(type || ''));
}

function canSelectKind(
  selectableTypes: UserOrgSelectorKind[] | undefined,
  kind: UserOrgSelectorKind,
) {
  return (selectableTypes || ['org', 'user']).includes(kind);
}

export function normalizeOrgSelectorRecord(
  item: Record<string, any>,
): UserOrgSelectorRecord {
  const id = String(item.id ?? item.value ?? item.code ?? '');
  const name = String(item.name ?? item.label ?? item.title ?? id);

  return {
    id,
    kind: 'org',
    name,
    raw: item,
    tenantId: String(item.tenantId ?? '').trim() || undefined,
    tenantName:
      String(item.tenantName ?? item.tenant?.name ?? '').trim() || undefined,
    type: getRawOrgType(item),
  };
}

export function normalizeUserSelectorRecord(
  item: Record<string, any>,
  org?: UserOrgSelectorRecord,
): UserOrgSelectorRecord {
  const id = String(item.id ?? item.value ?? item.code ?? '');
  const name = String(
    item.name ??
      item.nickname ??
      item.loginName ??
      item.label ??
      item.title ??
      id,
  );

  return {
    id,
    kind: 'user',
    name,
    orgId: String(item.orgId ?? org?.id ?? ''),
    orgName: String(item.orgName ?? org?.name ?? ''),
    raw: item,
    tenantId: String(item.tenantId ?? org?.tenantId ?? '').trim() || undefined,
    type: item.type ?? item.userType ?? item.typeCode,
  };
}

export function toUserOrgTreeSelectNode(
  record: UserOrgSelectorRecord,
  extra: Partial<UserOrgTreeSelectNode> = {},
): UserOrgTreeSelectNode {
  const key = encodeUserOrgSelectorKey(record.kind, record.id);

  return {
    ...record,
    key,
    label: record.name || record.id,
    title: record.name || record.id,
    value: key,
    ...extra,
  };
}

export function buildUserOrgSelectorOrgTree(
  items: Record<string, any>[],
  options: {
    allowSelectOrg?: boolean;
    allowSelectUser?: boolean;
    depth?: number;
    maxLoadDeep?: number;
    selectableTypes?: UserOrgSelectorKind[];
    onlyLeafNode?: boolean;
    onlyNotLeafNode?: boolean;
    /** @deprecated 传入组织条件后始终递归剪枝。 */
    onlyShowTypeMatchNode?: boolean;
    orgLoadMode?: UserOrgSelectorOrgLoadMode;
    orgTypes: string[];
    orgCategories?: string[];
  },
  seen = new Set<string>(),
  shared = new Set<string>(),
): UserOrgTreeSelectNode[] {
  const depth = options.depth ?? 1;
  const maxLoadDeep = options.maxLoadDeep ?? 0;

  // 授权接口可能同时返回树根和它的平铺后代，优先保留树中的父子关系。
  const nestedIds = new Set<string>();
  if (seen.size === 0) {
    const parents = new Map<string, string>();
    const visited = new WeakSet<object>();
    const collect = (item: Record<string, any>) => {
      if (visited.has(item)) return;
      visited.add(item);
      for (const child of getRawChildren(item)) {
        const id = normalizeOrgSelectorRecord(child).id;
        if (id) {
          nestedIds.add(id);
          const parent = normalizeOrgSelectorRecord(item).id;
          if (parents.has(id) && parents.get(id) !== parent) shared.add(id);
          parents.set(id, parent);
        }
        collect(child);
      }
    };
    items.forEach(collect);
  }

  // 先处理真实根节点，再补充因深度限制未被构建的平铺节点。
  const orderedItems = nestedIds.size
    ? [
        ...items.filter(
          (item) => !nestedIds.has(normalizeOrgSelectorRecord(item).id),
        ),
        ...items.filter((item) =>
          nestedIds.has(normalizeOrgSelectorRecord(item).id),
        ),
      ]
    : items;
  return orderedItems.reduce<UserOrgTreeSelectNode[]>((result, item) => {
    const record = normalizeOrgSelectorRecord(item);

    if (!record.id || seen.has(record.id)) {
      return result;
    }
    seen.add(record.id);

    const rawChildren = getRawChildren(item);
    const canBuildChildren = maxLoadDeep <= 0 || depth < maxLoadDeep;
    const children = canBuildChildren
      ? buildUserOrgSelectorOrgTree(
          rawChildren,
          {
            ...options,
            depth: depth + 1,
          },
          seen,
          shared,
        )
      : [];
    const orgTypeMatched =
      isUserOrgSelectorTypeMatched(record.type, options.orgTypes) &&
      isUserOrgSelectorTypeMatched(
        item.category ?? item.orgCategory,
        options.orgCategories || [],
      );

    // 非匹配父级仍承载路径，懒加载时不能提前删除尚未展开的分支。
    const knownLeaf =
      item.isLeaf === true ||
      item.hasChildren === false ||
      item.childrenCount === 0;
    const pendingChildren =
      options.orgLoadMode === 'lazy' &&
      canBuildChildren &&
      rawChildren.length === 0 &&
      !knownLeaf;
    if (!orgTypeMatched && !children.length && !pendingChildren) {
      return result;
    }

    const hasChildren = getRawHasChildren(item, rawChildren.length);
    const allowSelectOrg =
      options.allowSelectOrg ?? canSelectKind(options.selectableTypes, 'org');
    const allowSelectUser =
      options.allowSelectUser ?? canSelectKind(options.selectableTypes, 'user');
    const canAttemptLazyLoad =
      options.orgLoadMode === 'lazy' && canBuildChildren && !knownLeaf;
    const isLeaf =
      options.orgLoadMode === 'lazy' && canAttemptLazyLoad
        ? false
        : !hasChildren;
    const matchLeafRule =
      (!options.onlyLeafNode || isLeaf) &&
      (!options.onlyNotLeafNode || !isLeaf);
    const orgSelectable =
      allowSelectOrg &&
      orgTypeMatched &&
      matchLeafRule &&
      item.disabled !== true;
    const canLoadUsers = allowSelectUser && orgTypeMatched;

    result.push(
      toUserOrgTreeSelectNode(record, {
        canLoadUsers,
        pathOnly: !orgTypeMatched,
        sharedPath: shared.has(record.id),
        pendingChildren,
        children,
        depth,
        disabled: !orgSelectable,
        hasChildren,
        isLeaf:
          options.orgLoadMode === 'lazy'
            ? !canAttemptLazyLoad && !canLoadUsers && children.length === 0
            : !canLoadUsers && children.length === 0,
        loadAttempted: false,
        selectable: orgSelectable,
      }),
    );

    return result;
  }, []);
}

/** 子树异步加载完才可判空。原位更新父子关系，保留其它并行加载任务持有的节点引用。 */
export function pruneSelectorPaths(
  nodes: UserOrgTreeSelectNode[],
  userOnly = false,
): UserOrgTreeSelectNode[] {
  return nodes.filter((node) => {
    if (node.children?.length)
      node.children = pruneSelectorPaths(node.children, userOnly);
    if (node.kind === 'tenant' && !node.selectable)
      return !!node.children?.length;
    if (
      userOnly &&
      node.kind === 'org' &&
      node.loadAttempted &&
      !node.children?.length
    )
      return false;
    return !node.pathOnly || !!node.children?.length || !!node.pendingChildren;
  });
}

export function flattenUserOrgTreeNodes(nodes: UserOrgTreeSelectNode[]) {
  const result: UserOrgTreeSelectNode[] = [];

  for (const node of nodes) {
    if (node.key !== SELECTED_GROUP_KEY) {
      result.push(node);
    }

    if (node.children?.length) {
      result.push(...flattenUserOrgTreeNodes(node.children));
    }
  }

  return result;
}

export function buildSelectedRecordGroupNode(
  records: UserOrgSelectorRecord[],
  existingKeys: Set<string>,
): UserOrgTreeSelectNode | undefined {
  const children = records
    .map((record) => toUserOrgTreeSelectNode(record))
    .filter((node) => !existingKeys.has(node.key));

  if (children.length === 0) {
    return undefined;
  }

  return {
    id: SELECTED_GROUP_KEY,
    kind: 'org',
    key: SELECTED_GROUP_KEY,
    label: '当前选择',
    name: '当前选择',
    title: '当前选择',
    value: SELECTED_GROUP_KEY,
    selectable: false,
    disabled: true,
    children,
  };
}

export function limitUserOrgSelectorRecords(
  records: UserOrgSelectorRecord[],
  maxSelectCount: number,
) {
  if (maxSelectCount === 1) {
    return {
      limited: records.length > 1,
      records: records.slice(-1),
    };
  }

  if (maxSelectCount > 1 && records.length > maxSelectCount) {
    return {
      limited: true,
      records: records.slice(0, maxSelectCount),
    };
  }

  return {
    limited: false,
    records,
  };
}

export function getSelectedGroupKey() {
  return SELECTED_GROUP_KEY;
}

export interface SelectorFilters {
  inType?: string[];
  inCategory?: string[];
}

export function selectorFilters(
  types?: string[],
  categories?: string[],
): SelectorFilters {
  return {
    ...(types?.length ? { inType: types } : {}),
    ...(categories?.length ? { inCategory: categories } : {}),
  };
}

// undefined 表示该维度不限；两个非空集合无交集时整个查询无解，禁止退化为不传条件。
export function intersectFilters(
  ...conditions: (SelectorFilters | undefined)[]
) {
  const result: SelectorFilters = {};
  for (const key of ['inType', 'inCategory'] as const) {
    for (const condition of conditions) {
      const values = normalizeSelectorTypes(condition?.[key]);
      if (!values.length) continue;
      const previous = result[key];
      result[key] = previous
        ? previous.filter((value) => values.includes(value))
        : [...new Set(values)];
      if (!result[key]?.length) return null;
    }
  }
  return result;
}

type LoaderScope = { filters?: SelectorFilters | null; tenantId?: string };
const loaderScopes = new WeakMap<object, LoaderScope>();

// 让同一选择器的展示、展开和搜索共用固定条件；按值监听，避免父级重绘创建新函数时重复加载。
export function scopedLoader<T extends object>(
  loader: T,
  scope: LoaderScope,
): T {
  loaderScopes.set(loader, scope);
  return loader;
}

export function selectorScope(loader?: object): LoaderScope {
  return (loader && loaderScopes.get(loader)) || {};
}

// 仅授信框架最小投影加载器已提交的精确过滤范围，不能把缺失字段当作通配符。
export const filteredCandidate = Symbol('filteredCandidate');
export function matchesSelectorUser(
  record: UserOrgSelectorRecord,
  types: string[],
  categories: string[],
) {
  const raw = record.raw ?? {};
  const checked = Reflect.get(raw, filteredCandidate) as
    | SelectorFilters
    | undefined;
  const matches = (actual: unknown, allowed: string[], verified?: string[]) =>
    isUserOrgSelectorTypeMatched(actual, allowed) ||
    (actual == null &&
      !!verified?.length &&
      verified.every((value) => allowed.includes(value)));
  return (
    matches(record.type, types, checked?.inType) &&
    matches(raw.category ?? raw.userCategory, categories, checked?.inCategory)
  );
}

export interface SelectorLabels {
  orgTypes?: Record<string, string>;
  orgCategories?: Record<string, string>;
  userTypes?: Record<string, string>;
  userCategories?: Record<string, string>;
}

export function selectorMatchHint(
  orgTypes: string[],
  orgCategories: string[],
  userTypes?: string[],
  userCategories: string[] = [],
  labels: SelectorLabels = {},
) {
  const lines: string[] = [];
  const add = (
    field: string,
    values: string[],
    names?: Record<string, string>,
  ) => {
    if (!values.length) return;
    const namesOrCodes = [
      ...new Set(values.map((value) => names?.[value] || value)),
    ];
    lines.push(field + ' = ' + namesOrCodes.join(' 或 '));
  };
  add('组织类型', orgTypes, labels.orgTypes);
  add('组织类别', orgCategories, labels.orgCategories);
  if (userTypes) {
    add('用户类型', userTypes, labels.userTypes);
    add('账号类别', userCategories, labels.userCategories);
  }
  return lines.join('\n');
}

/** 在已剪枝的树上分段。只跳过同租户的中间单路节点，保留每段首节点及其真实键。 */
export function compressSelectorPaths(
  nodes: UserOrgTreeSelectNode[],
): UserOrgTreeSelectNode[] {
  function singlePath(node: UserOrgTreeSelectNode) {
    return (
      node.kind === 'org' &&
      node.pathOnly &&
      !node.pendingChildren &&
      !node.sharedPath &&
      node.children?.length === 1 &&
      node.children[0]?.tenantId === node.tenantId
    );
  }
  return nodes.map((head) => {
    let tail = head;
    const titles = [head.title];
    const keys: string[] = [];
    while (singlePath(tail)) {
      const next = tail.children![0]!;
      if (!singlePath(next)) break;
      titles.push(next.title);
      keys.push(next.key);
      tail = next;
    }
    return {
      ...head,
      ...(keys.length
        ? { pathTitle: titles.join(' → '), collapsedKeys: keys }
        : {}),
      children: compressSelectorPaths(tail.children || []),
    };
  });
}
