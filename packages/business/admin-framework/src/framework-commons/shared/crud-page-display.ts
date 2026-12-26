import { DESIGN_ROOT_SIZE } from '@vben-core/foundation/shared/utils';
import type {
  CrudPageDisplayActionCandidate,
  CrudPageDisplayActionConfig,
  CrudDisplayRule,
  CrudFieldConfig,
  CrudPageDisplayConfig,
  CrudPageDisplayFieldConfig,
  CrudPageDisplayGroupConfig,
  CrudPageDisplayHeaderConfig,
  CrudPageDisplayQueryCollapsedRows,
} from './types';

export type CrudDisplayState = 'ABSENT' | 'HIDDEN' | 'VISIBLE';

export const CRUD_OPERATION_COLUMN_KEY = '__actions';
export const CRUD_OPERATION_COLUMN_LABEL = '操作';
export const DEFAULT_CRUD_OPERATION_COLUMN_WIDTH = 220;
// 仅自动列随字号加宽。空间不足时限制新增宽度，保留原有默认值。
export function operationWidth(
  width: CrudPageDisplayHeaderConfig['width'],
  fontSize: number,
  available: number,
) {
  if (typeof width === 'number' && width > 0) return width;
  const initial = DEFAULT_CRUD_OPERATION_COLUMN_WIDTH;
  if (!Number.isFinite(fontSize) || fontSize <= DESIGN_ROOT_SIZE) return initial;
  const desired = Math.round((initial * fontSize) / DESIGN_ROOT_SIZE);
  return Math.max(initial, Math.min(desired, Math.floor(available * 0.27)));
}

export const CRUD_ROW_ACTION_DETAIL_KEY = 'builtin:detail';
export const CRUD_ROW_ACTION_EDIT_KEY = 'builtin:edit';
export const CRUD_ROW_ACTION_DELETE_KEY = 'builtin:delete';

/** 复杂对象使用独立展示分组标识，避免与普通业务分组混淆。 */
export function getComplexObjectDisplayGroupKey(key: string) {
  return `complex:${key}`;
}

function isTenantInputKey(key: string) {
  return key === 'tenantId' || key === '__query_s_tenantId_eq' || /^form:[^:]+:tenantId$/.test(key);
}

/** 表单、查询别名及列表归属租户列共用平台身份限制。 */
export function isTenantOwnershipKey(key: string) {
  return key === '__tenant' || isTenantInputKey(key);
}

/** 兼容未设置行数的旧配置，清空输入后恢复两行。 */
export function normalizeWrapLines(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(1, Math.min(4, Math.trunc(value)))
    : 2;
}

export function resolveCellLines(
  list: CrudPageDisplayConfig['list'],
  column: CrudPageDisplayHeaderConfig | undefined,
) {
  if (column?.overflowStrategy === 'ellipsis') return 1;
  if (column?.overflowStrategy === 'wrap') return normalizeWrapLines(column.wrapLines);
  return list?.defaultOverflowStrategy === 'wrap'
    ? normalizeWrapLines(list.defaultWrapLines)
    : 1;
}

/** 运行页面和设置面板共用的视图默认值，不修改传入的配置。 */
export function resolveCrudPageDisplayDefaults(
  config?: CrudPageDisplayConfig,
  defaultQueryAutoSearch = true,
  widthUnit: 'px' | 'rem' = 'px',
): CrudPageDisplayConfig {
  const resolved = {
    ...config,
    version: 1 as const,
    listOperations: { ...config?.listOperations },
    create: { fields: [], ...config?.create },
    query: { fields: [], ...config?.query },
    edit: { fields: [], ...config?.edit },
    detail: { fields: [], ...config?.detail },
    list: { actions: [], headers: [], ...config?.list },
  } satisfies CrudPageDisplayConfig;
  // 仅纠正旧数据的“不提”，不影响隐提、禁提、详情、只读约束或以后明确保存的选择。
  for (const view of ['query', 'create', 'edit'] as const) {
    const holder = resolved[view];
    holder.fields = holder.fields.map((field) => {
      if (!isTenantInputKey(field.key) || field.tenantSubmitModeExplicit ||
          getDisplaySubmitMode(field) !== 'hidden-omit') return field;
      return { ...field, hidden: false, disabled: false, submitWhenHidden: false };
    });
  }
  // 兼容仅保存了旧入口脚本的页面；两个键同时存在时沿用新版脚本。
  const legacy = resolved.listOperations['settings:display'];
  if (legacy) {
    resolved.listOperations['settings:display-v2'] ??= legacy;
    delete resolved.listOperations['settings:display'];
  }
  if (typeof resolved.keepAlive !== 'boolean') delete resolved.keepAlive;
  resolved.query.autoSearch ??= defaultQueryAutoSearch;
  resolved.query.trimTextInput ??= true;
  resolved.create.trimTextInput ??= true;
  resolved.create.emptyTextAsNull ??= true;
  resolved.edit.trimTextInput ??= true;
  resolved.edit.emptyTextAsNull ??= true;
  resolved.edit.autoForceUpdateField ??= true;
  resolved.detail.showEmptyValues ??= true;
  const divisor = widthUnit === 'rem' ? DESIGN_ROOT_SIZE : 1;
  resolved.list.defaultMinColumnWidth ??= 60 / divisor;
  resolved.list.defaultMaxColumnWidth ??= 360 / divisor;
  resolved.list.defaultOverflowStrategy ??= 'ellipsis';
  resolved.list.showAllPageRows ??= false;
  resolved.list.taggingDisplay ??= 'default';
  return resolved;
}

/** 仅为显式声明 DomainObject 的页面补入标准领域字段，避免向其它接口伪造参数。 */
export function resolveDomainObjectCrudFields(
  fields: CrudFieldConfig[],
  domainObject: boolean | undefined,
  domainIdField: CrudFieldConfig,
) {
  if (!domainObject || fields.some((field) => field.key === 'domainId')) {
    return fields;
  }
  return [...fields, domainIdField];
}

/** 将符合开发期分组门槛的静态布局组转换为详情可渲染的展示分组。 */
export function resolveStaticDisplayGroup(
  fields: CrudFieldConfig[],
  groupKey: string | undefined,
): CrudPageDisplayGroupConfig | undefined {
  if (!groupKey || fields.length < 7) return undefined;

  const groupFields = fields.filter(
    (field) =>
      field.layoutGroup === groupKey && Boolean(field.layoutGroupTitle?.trim()),
  );
  if (!isEligibleStaticDisplayGroup(groupFields)) return undefined;

  return {
    defaultExpanded: true,
    displayStyle: 'divider',
    key: groupKey,
    order: Math.min(
      ...groupFields.map(
        (field) => field.layoutOrder ?? Number.MAX_SAFE_INTEGER,
      ),
    ),
    title: groupFields.find((field) => field.layoutGroupTitle?.trim())
      ?.layoutGroupTitle,
  };
}

/** 显式保留或复杂对象可单独成组，普通静态分组至少包含三个字段。 */
export function isEligibleStaticDisplayGroup(fields: CrudFieldConfig[]) {
  return (
    fields.length >= 3 ||
    fields.some((field) => field.complexValue || field.layoutGroupForceDisplay)
  );
}

export function findDisplayRuleCycle(items: CrudPageDisplayFieldConfig[]) {
  const itemKeys = new Set(items.map((item) => item.key));
  const edges = new Map<string, string[]>();
  for (const item of items) {
    const rule = item.visibility;
    const targets = [
      ...(rule?.dependsOn?.fieldKeys || []),
      ...(rule?.exclusiveWith?.fieldKeys || []),
    ].filter((key) => itemKeys.has(key));
    edges.set(item.key, targets);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const path: string[] = [];
  const visit = (key: string): string[] | undefined => {
    const cycleStart = path.indexOf(key);
    if (cycleStart >= 0) return [...path.slice(cycleStart), key];
    if (visited.has(key)) return undefined;
    visiting.add(key);
    path.push(key);
    for (const target of edges.get(key) || []) {
      const cycle = visit(target);
      if (cycle) return cycle;
    }
    path.pop();
    visiting.delete(key);
    visited.add(key);
    return undefined;
  };
  for (const item of items) {
    const cycle = visit(item.key);
    if (cycle) return cycle;
  }
  return undefined;
}

export function hasDisplayRuleCycle(items: CrudPageDisplayFieldConfig[]) {
  return Boolean(findDisplayRuleCycle(items));
}

export function hasServerListHeaderConfig(
  config: CrudPageDisplayConfig | undefined,
) {
  return Boolean(config?.list?.headers?.length);
}

export function resolvePageDisplayViewTitle(
  field: Pick<CrudPageDisplayFieldConfig, 'label'> | undefined,
  fallbackTitle: string,
) {
  return field?.label?.trim() || fallbackTitle;
}

export function canUseLocalTableColumnSettings(
  config: CrudPageDisplayConfig | undefined,
  tableFieldCount: number,
  hasServerPageDisplaySetting = false,
) {
  return tableFieldCount > 0;
}

export function resolvePageDisplaySettingCode(
  currentRoutePath: string | undefined,
) {
  return currentRoutePath?.trim() || undefined;
}

export function resolvePageDisplayContextKey(
  userInfo: Record<string, any> | undefined,
  hostname: string | undefined,
) {
  const source = userInfo || {};
  return [
    source.tenantId || '',
    hostname || '',
    source.type || source.userType || '',
    source.category || source.userCategory || '',
    source.orgCategory || source.orgId || '',
    source.orgType || source.org?.type || '',
  ].join(':');
}

/** 恢复页面展示配置中的查询区默认折叠语义。 */
export function resolveQueryCollapsedRows(
  config: CrudPageDisplayConfig | undefined,
) {
  return config?.query?.unassignedExpandedRows ?? 1;
}

export function resolveQueryCollapsedFieldCount(
  fieldCount: number,
  columnCount: number,
  collapsedRows: CrudPageDisplayQueryCollapsedRows | undefined,
) {
  const totalFields = Math.max(Math.floor(fieldCount || 0), 0);
  if (collapsedRows === 'all') return totalFields;

  const rows = Math.min(Math.max(collapsedRows || 1, 1), 10);
  const columns = Math.max(Math.floor(columnCount || 0), 1);
  return Math.min(totalFields, Math.max(rows * columns - 1, 1));
}

export function shouldAutoQuery(
  autoSearchEnabled: boolean,
  ready: boolean,
  suppressed: boolean,
) {
  return autoSearchEnabled && ready && !suppressed;
}

/** 单个普通文本查询字段适合使用防抖自动查询。 */
export function shouldUseSingleTextQueryAutoSearch(
  fields: CrudFieldConfig[],
  autoSearchEnabled: boolean,
) {
  if (autoSearchEnabled || fields.length !== 1) {
    return false;
  }

  const [field] = fields;
  return (
    !field.multiple &&
    (field.type === undefined || field.type === 'text') &&
    field.valueType !== 'boolean' &&
    field.valueType !== 'number'
  );
}

export function shouldShowManualQueryButton(
  canQuery: boolean,
  autoSearchEnabled: boolean,
) {
  return canQuery && !autoSearchEnabled;
}

export function shouldAutoForceUpdateField(
  config: CrudPageDisplayConfig | undefined,
) {
  return config?.edit?.autoForceUpdateField !== false;
}

export function supportsInlineChoiceOptions(
  field: Pick<
    CrudFieldConfig,
    'type' | 'valueType' | 'options' | 'loadOptions'
  >,
) {
  return (
    field.type === 'switch' ||
    field.valueType === 'boolean' ||
    Array.isArray(field.options) ||
    field.loadOptions?.optionSource === 'dictionary' ||
    field.loadOptions?.optionSource === 'enum'
  );
}

/** 与 CRUD 列表实际渲染保持一致的默认列宽，用于配置面板回填。 */
export function resolveDefaultTableColumnWidth(
  field: Pick<
    CrudFieldConfig,
    'key' | 'label' | 'sortable' | 'type' | 'valueType' | 'width'
  >,
) {
  if (field.width) return field.width;
  if (field.type === 'datetime') return 180;
  if (field.type === 'date' || field.type === 'time') return 140;
  if (field.type === 'image') return 96;
  if (field.type === 'switch' || field.valueType === 'boolean') return 110;
  if (field.type === 'number' || field.valueType === 'number') return 110;

  const sorterWidth =
    field.sortable !== false && field.key !== '__tenant' ? 40 : 24;
  return Math.min(
    180,
    Math.max(96, field.label.length * 14 + sorterWidth, 120),
  );
}

/** 列宽不足时保持最小宽度；仅把多余空间按配置分配给各列。 */
export function distributeExtraTableWidth(
  minimumWidths: number[],
  availableWidth: number,
) {
  const widths = minimumWidths.map((width) => Math.max(Math.round(width), 1));
  const minimumTotal = widths.reduce((total, width) => total + width, 0);
  const extraWidth = Math.max(Math.floor(availableWidth) - minimumTotal, 0);
  if (!extraWidth || !widths.length) return widths;

  const totalWeight = widths.reduce((total, width) => total + width, 0);
  let distributed = 0;
  return widths.map((width, index) => {
    const extra =
      index === widths.length - 1
        ? extraWidth - distributed
        : Math.round((extraWidth * (widths[index] ?? width)) / totalWeight);
    distributed += extra;
    return width + extra;
  });
}

/** 组织信息可能来自登录用户的直连字段或嵌套组织对象，统一为脚本上下文。 */
export function buildOrganizationScriptContext(
  userInfo: Record<string, any> | undefined,
) {
  const source = userInfo || {};
  const nested = source.org || source.organization || source.dept;
  const org =
    nested && typeof nested === 'object' ? (nested as Record<string, any>) : {};
  return {
    code:
      org.code ?? source.orgCode ?? source.organizationCode ?? source.deptCode,
    enable:
      org.enable ??
      source.orgEnable ??
      source.organizationEnable ??
      source.deptEnable,
    id:
      org.id ??
      source.orgId ??
      source.organizationId ??
      source.deptId ??
      source.currentOrgId ??
      source.defaultOrgId,
    level:
      org.level ??
      source.orgLevel ??
      source.organizationLevel ??
      source.deptLevel,
    name:
      org.name ?? source.orgName ?? source.organizationName ?? source.deptName,
    parentId:
      org.parentId ??
      source.orgParentId ??
      source.organizationParentId ??
      source.deptParentId,
    path:
      org.path ?? source.orgPath ?? source.organizationPath ?? source.deptPath,
    type:
      org.type ?? source.orgType ?? source.organizationType ?? source.deptType,
  };
}

export function shouldStartQueryGroupOnNewLine(
  groupKey: string | undefined,
  previousGroupKey: string | undefined,
) {
  return Boolean(groupKey && groupKey !== previousGroupKey);
}

export function isRoleVisibilitySatisfied(
  visibleRoleCodes: string[] | undefined,
  userRoleCodes: Iterable<string>,
) {
  if (!visibleRoleCodes?.length) return true;
  const userRoles = new Set(userRoleCodes);
  return visibleRoleCodes.some((roleCode) => userRoles.has(roleCode));
}

/** 分组条件在字段条件之前生效；不展示分组时，其中字段没有展示或提交资格。 */
export function isDisplayGroupVisible(
  group: Pick<CrudPageDisplayGroupConfig, 'visibleRoleCodes'> | undefined,
  expressionResult: boolean,
  userRoleCodes: Iterable<string>,
) {
  return (
    expressionResult &&
    isRoleVisibilitySatisfied(group?.visibleRoleCodes, userRoleCodes)
  );
}

export function getDefaultVisibleRoleCodes(
  field: string | Pick<CrudFieldConfig, 'key' | 'defaultVisibleRoleCodes'>,
) {
  if (typeof field !== 'string' && field.defaultVisibleRoleCodes !== undefined)
    return [...field.defaultVisibleRoleCodes];
  const fieldKey = typeof field === 'string' ? field : field.key;
  if (fieldKey === 'domainId') return ['R_PLATFORM_SA'];
  if (fieldKey === 'orgId') {
    return ['R_ORG_ADMIN', 'R_PLATFORM_SA', 'R_ADMIN', 'R_PLATFORM_ADMIN'];
  }
  return [];
}

export function initializeVisibleRoleCodes(
  field: Pick<CrudPageDisplayFieldConfig, 'key' | 'visibleRoleCodes'> &
    Pick<CrudFieldConfig, 'defaultVisibleRoleCodes'>,
) {
  return Object.hasOwn(field, 'visibleRoleCodes')
    ? field.visibleRoleCodes || []
    : getDefaultVisibleRoleCodes(field);
}

export function getDefaultFieldHidden(
  field:
    | string
    | Pick<
        CrudFieldConfig,
        | 'defaultHidden'
        | 'detail'
        | 'hasBackingField'
        | 'form'
        | 'formCreate'
        | 'formEdit'
        | 'key'
        | 'readOnly'
        | 'showIdOnCreate'
      >,
  options: {
    hideDomainId?: boolean;
    view?: 'create' | 'detail' | 'edit' | 'list' | 'query';
  } = { hideDomainId: false },
) {
  const key = typeof field === 'string' ? field : field.key;
  const explicit =
    typeof field !== 'string' && options.view
      ? field.defaultHidden?.[options.view]
      : undefined;
  if (explicit !== undefined) return explicit;
  if (
    options.view === 'create' &&
    key === 'id' &&
    typeof field !== 'string' &&
    field.showIdOnCreate
  ) {
    return false;
  }
  if (
    options.view === 'detail' &&
    typeof field !== 'string' &&
    field.detail !== true &&
    field.hasBackingField === false
  ) {
    return true;
  }
  // DomainObject 的 domainId 是数据范围定位字段；新增、编辑、详情与列表默认隐藏，
  // 页面展示设置显式保存展示状态后仍可覆盖这个默认值。查询条件不应用此默认值。
  const isSystemHidden =
    ['editable', 'id', 'lastUpdateTime', 'orderCode'].includes(key) ||
    (options.hideDomainId === true && key === 'domainId');
  return isSystemHidden;
}

export function initializeFieldHidden(
  field: Pick<CrudPageDisplayFieldConfig, 'hidden' | 'key'> &
    Pick<CrudFieldConfig, 'defaultHidden'>,
  options: Parameters<typeof getDefaultFieldHidden>[1] = {},
) {
  return Object.hasOwn(field, 'hidden')
    ? field.hidden === true
    : getDefaultFieldHidden(field, options);
}

export function initializeHeaderVisibility(
  header: Pick<CrudPageDisplayHeaderConfig, 'key' | 'visible'> &
    Pick<CrudFieldConfig, 'defaultHidden'>,
  options: { hideDomainId?: boolean } = { hideDomainId: false },
) {
  const defaultMode = getDefaultFieldHidden(header, {
    ...options,
    view: 'list',
  })
    ? 'hidden'
    : 'always';
  if (!Object.hasOwn(header, 'visible')) {
    return { mode: defaultMode as 'always' | 'hidden' | 'script' };
  }

  const visible = header.visible
    ? { ...header.visible }
    : { mode: defaultMode as 'always' | 'hidden' | 'script' };

  visible.mode ||= visible.expression?.trim() ? 'script' : defaultMode;

  return visible;
}

export function resolveRuntimeDisplayField(
  field: CrudPageDisplayFieldConfig,
  options: Parameters<typeof getDefaultFieldHidden>[1] = {},
): CrudPageDisplayFieldConfig {
  return {
    ...field,
    hidden: initializeFieldHidden(field, options),
    inputDisplay: field.inputDisplay || 'default',
    visibleRoleCodes: initializeVisibleRoleCodes(field),
  };
}

export function resolveRuntimeDisplayHeader(
  header: CrudPageDisplayHeaderConfig,
): CrudPageDisplayHeaderConfig {
  return {
    ...header,
    visible: initializeHeaderVisibility(header),
    visibleRoleCodes: initializeVisibleRoleCodes(header),
  };
}

function hasSameStringValues(
  left: string[] | undefined,
  right: string[] | undefined,
) {
  return (
    left === right ||
    (left?.length === right?.length &&
      left?.every((value, index) => value === right?.[index]))
  );
}

/** 页面配置应为自定义行操作声明稳定键；标签键仅用于兼容已有页面。 */
export function getCrudRowActionDisplayKey(action: {
  displayKey?: string;
  label: string;
}) {
  return action.displayKey?.trim() || `custom:${action.label}`;
}

/** 设置抽屉和运行时共享当前页面可配置行操作的默认值。 */
export function reconcileCrudPageDisplayActions(
  actions: CrudPageDisplayActionConfig[] | undefined,
  candidates: CrudPageDisplayActionCandidate[],
) {
  const existing = new Map(
    (actions || []).map((action) => [action.key, action]),
  );
  const seen = new Set<string>();

  return candidates
    .flatMap((candidate, index) => {
      if (seen.has(candidate.key)) return [];
      seen.add(candidate.key);
      const current = existing.get(candidate.key);
      return [
        current
          ? current.label === candidate.label &&
            current.visible &&
            current.order !== undefined
            ? current
            : {
                ...current,
                label: candidate.label,
                order: current.order ?? index,
                visible: current.visible || { mode: 'always' },
                visibleRoleCodes: initializeVisibleRoleCodes(current),
              }
          : {
              key: candidate.key,
              label: candidate.label,
              order: index,
              visible: { mode: 'always' as const },
              visibleRoleCodes: [],
            },
      ];
    })
    .toSorted((left, right) => (left.order ?? 0) - (right.order ?? 0));
}

export function reconcileCrudPageDisplayHeaders(
  headers: CrudPageDisplayHeaderConfig[],
  fields: Array<
    Pick<
      CrudFieldConfig,
      | 'defaultHidden'
      | 'defaultVisibleRoleCodes'
      | 'key'
      | 'label'
      | 'sortable'
      | 'table'
      | 'type'
      | 'valueType'
      | 'width'
    >
  >,
  options: { hideDomainId?: boolean; includeOperationColumn?: boolean; remDefaults?: boolean } = {},
) {
  const existing = new Map(headers.map((header) => [header.key, header]));
  const listFields = fields
    .filter((field) => field.table)
    .concat(
      options.includeOperationColumn
        ? {
            key: CRUD_OPERATION_COLUMN_KEY,
            label: CRUD_OPERATION_COLUMN_LABEL,
            table: true,
          }
        : [],
    );

  const reconciled = listFields.map((field, index) => {
    const current = existing.get(field.key);
    const defaultWidth = resolveDefaultTableColumnWidth(field) / (options.remDefaults ? DESIGN_ROOT_SIZE : 1);
    const defaults: CrudPageDisplayHeaderConfig = current || {
      key: field.key,
      label: field.label,
      order: index,
      valueDisplay: { mode: 'default' },
      visible: initializeHeaderVisibility(field, {
        hideDomainId: options.hideDomainId === true,
      }),
      visibleRoleCodes: getDefaultVisibleRoleCodes(field),
      width: field.key === CRUD_OPERATION_COLUMN_KEY ? undefined : defaultWidth,
    };
    const label = defaults.label || field.label;
    const order =
      field.key === CRUD_OPERATION_COLUMN_KEY
        ? Number.MAX_SAFE_INTEGER
        : (defaults.order ?? index);
    const visible = initializeHeaderVisibility({ ...field, ...defaults });
    const visibleRoleCodes = initializeVisibleRoleCodes({
      visibleRoleCodes: getDefaultVisibleRoleCodes(field),
      ...defaults,
    });
    // REM 设置保留已有的自动宽度，不把当前表格分配结果写回配置。
    const width =
      defaults.width && (options.remDefaults || defaults.width !== 'auto')
        ? defaults.width
        : field.key === CRUD_OPERATION_COLUMN_KEY
          ? undefined
          : defaultWidth;

    if (
      current &&
      current.label === label &&
      current.order === order &&
      current.width === width &&
      current.visible?.expression === visible.expression &&
      current.visible?.mode === visible.mode &&
      hasSameStringValues(current.visibleRoleCodes, visibleRoleCodes)
    ) {
      return current;
    }

    return {
      ...defaults,
      label,
      order,
      visible,
      visibleRoleCodes,
      width,
    };
  });
  return [
    ...reconciled,
    ...headers.filter((header) => header.virtual === true),
  ].toSorted((left, right) => {
    // 操作列固定收尾，避免历史虚拟列因相同最大顺序值排到操作列之后。
    if (left.key === CRUD_OPERATION_COLUMN_KEY) return 1;
    if (right.key === CRUD_OPERATION_COLUMN_KEY) return -1;
    return (
      (left.order ?? Number.MAX_SAFE_INTEGER) -
      (right.order ?? Number.MAX_SAFE_INTEGER)
    );
  });
}

function getNestedRecord(
  record: Record<string, any> | undefined,
  keys: string[],
): Record<string, any> | undefined {
  for (const key of keys) {
    const value = record?.[key];
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, any>;
    }
  }
  return undefined;
}

/**
 * 租户脚本上下文只暴露当前前端已持有的安全字段，不注入 appSecret、encryptKey 等敏感信息。
 */
export function buildTenantScriptContext(
  tenantSiteInfo: Record<string, any> | undefined,
  userInfo: Record<string, any> | undefined,
) {
  const tenantRecord = getNestedRecord(userInfo, [
    'tenant',
    'tenantInfo',
    'currentTenant',
  ]);
  const siteInfo =
    getNestedRecord(tenantSiteInfo, ['siteInfo']) ||
    getNestedRecord(tenantRecord, ['siteInfo']) ||
    getNestedRecord(getNestedRecord(userInfo, ['tenantSiteInfo']), [
      'siteInfo',
    ]);

  return {
    code: tenantRecord?.code ?? userInfo?.tenantCode,
    copyright:
      siteInfo?.copyright ??
      tenantSiteInfo?.copyright ??
      tenantRecord?.copyright,
    domain:
      tenantSiteInfo?.domain ?? tenantRecord?.domain ?? userInfo?.tenantDomain,
    id:
      tenantSiteInfo?.tenantId ??
      tenantRecord?.id ??
      tenantRecord?.tenantId ??
      userInfo?.tenantId,
    logo: siteInfo?.logo ?? tenantSiteInfo?.logo ?? tenantRecord?.logo,
    mainImg:
      siteInfo?.mainImg ?? tenantSiteInfo?.mainImg ?? tenantRecord?.mainImg,
    name: tenantSiteInfo?.name ?? tenantRecord?.name ?? userInfo?.tenantName,
    shortcutIcon:
      siteInfo?.shortcutIcon ??
      tenantSiteInfo?.shortcutIcon ??
      tenantRecord?.shortcutIcon,
    siteInfo: siteInfo
      ? {
          copyright: siteInfo.copyright,
          logo: siteInfo.logo,
          mainImg: siteInfo.mainImg,
          shortcutIcon: siteInfo.shortcutIcon,
          techSupport: siteInfo.techSupport,
          title: siteInfo.title,
          titleImg: siteInfo.titleImg,
        }
      : undefined,
    sysLogo: tenantSiteInfo?.sysLogo ?? tenantRecord?.sysLogo,
    sysName: tenantSiteInfo?.sysName ?? tenantRecord?.sysName,
    techSupport:
      siteInfo?.techSupport ??
      tenantSiteInfo?.techSupport ??
      tenantRecord?.techSupport,
    tenantId:
      tenantSiteInfo?.tenantId ??
      tenantRecord?.tenantId ??
      tenantRecord?.id ??
      userInfo?.tenantId,
    title: siteInfo?.title ?? tenantSiteInfo?.title ?? tenantRecord?.title,
    titleImg:
      siteInfo?.titleImg ?? tenantSiteInfo?.titleImg ?? tenantRecord?.titleImg,
  };
}

export function sortDisplayGroups(groups: CrudPageDisplayGroupConfig[]) {
  return [...groups].toSorted(
    (left, right) =>
      (left.order ?? Number.MAX_SAFE_INTEGER) -
      (right.order ?? Number.MAX_SAFE_INTEGER),
  );
}

/** 已编号分组按 order 排列；未归属字段固定排在所有已编号分组之后。 */
export function resolveDisplayGroupOrder(
  groups: CrudPageDisplayGroupConfig[] | undefined,
  groupKey: string | undefined,
  unassignedOrder?: number,
) {
  const orderedGroups = sortDisplayGroups(groups || []);
  const index = groupKey
    ? orderedGroups.findIndex((group) => group.key === groupKey)
    : -1;
  return index >= 0
    ? (orderedGroups[index]?.order ?? index)
    : (unassignedOrder ?? orderedGroups.length);
}

export function moveDisplayGroup(
  groups: CrudPageDisplayGroupConfig[],
  group: CrudPageDisplayGroupConfig,
  offset: -1 | 1,
) {
  const orderedGroups = sortDisplayGroups(groups);
  const index = orderedGroups.indexOf(group);
  const target = orderedGroups[index + offset];
  if (!target) return false;
  [group.order, target.order] = [target.order, group.order];
  return true;
}

export function releaseDisplayGroupFields(
  fields: CrudPageDisplayFieldConfig[],
  groupKey: string,
) {
  for (const field of fields) {
    if (field.layoutGroup === groupKey) field.layoutGroup = undefined;
  }
}

export function moveDisplayFieldToGroupEnd(
  fields: CrudPageDisplayFieldConfig[],
  field: CrudPageDisplayFieldConfig,
  groupKey: string | undefined,
) {
  field.layoutGroup = groupKey;
  const siblings = fields.filter(
    (item) => item !== field && item.layoutGroup === groupKey,
  );
  field.order = Math.max(-1, ...siblings.map((item) => item.order ?? -1)) + 1;
}

export function resolveDisplayGroupExpandedFieldCount(
  fieldCount: number,
  columnCount: number,
  expandedRows: CrudPageDisplayQueryCollapsedRows | 0 | undefined,
) {
  const totalFields = Math.max(Math.floor(fieldCount || 0), 0);
  if (expandedRows === 'all') return totalFields;
  const rows = Math.min(Math.max(expandedRows || 0, 0), 10);
  const columns = Math.max(Math.floor(columnCount || 0), 1);
  return Math.min(totalFields, rows * columns);
}

function dependencySatisfied(
  rule: CrudDisplayRule | undefined,
  states: Record<string, CrudDisplayState>,
) {
  const dependencies = rule?.dependsOn;
  if (!dependencies?.fieldKeys.length) return true;
  const values = dependencies.fieldKeys.map((key) => states[key] !== 'HIDDEN');
  return values.every(Boolean);
}

function exclusionSatisfied(
  rule: CrudDisplayRule | undefined,
  states: Record<string, CrudDisplayState>,
) {
  return (rule?.exclusiveWith?.fieldKeys || []).every(
    (key) => states[key] !== 'VISIBLE',
  );
}

export function resolveDisplayStates(
  items: CrudPageDisplayFieldConfig[],
  expressionResults: Record<string, boolean> = {},
  excludedKeys: ReadonlySet<string> = new Set(),
) {
  const states: Record<string, CrudDisplayState> = Object.fromEntries([
    ...items.map((item) => [item.key, item.hidden ? 'HIDDEN' : 'VISIBLE']),
    ...[...excludedKeys].map((key) => [key, 'HIDDEN']),
  ]);
  for (let index = 0; index < items.length + 1; index += 1) {
    let changed = false;
    for (const item of items) {
      const visible =
        !excludedKeys.has(item.key) &&
        !item.hidden &&
        dependencySatisfied(item.visibility, states) &&
        exclusionSatisfied(item.visibility, states) &&
        expressionResults[item.key] !== false;
      const next = visible ? 'VISIBLE' : 'HIDDEN';
      if (states[item.key] !== next) {
        states[item.key] = next;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return states;
}

/** 控件展示与提交资格分开；隐藏提交仍须满足原有条件依赖。 */
export function resolveDisplaySubmitKeys(
  items: CrudPageDisplayFieldConfig[],
  expressionResults: Record<string, boolean> = {},
  excludedKeys: ReadonlySet<string> = new Set(),
) {
  const states = resolveDisplayStates(items, expressionResults, excludedKeys);
  return new Set(
    items
      .filter(
        (item) =>
          !excludedKeys.has(item.key) &&
          (states[item.key] === 'VISIBLE' ||
            (item.hidden === true &&
              item.submitWhenHidden === true &&
              dependencySatisfied(item.visibility, states) &&
              exclusionSatisfied(item.visibility, states) &&
              expressionResults[item.key] !== false)),
      )
      .map((item) => item.key),
  );
}

export type CrudDisplaySubmitMode =
  | 'display-submit'
  | 'disabled-submit'
  | 'hidden-submit'
  | 'hidden-omit';

export function getDisplaySubmitMode(
  field: CrudPageDisplayFieldConfig,
): CrudDisplaySubmitMode {
  if (!field.hidden)
    return field.disabled === true ? 'disabled-submit' : 'display-submit';
  return field.submitWhenHidden === true ? 'hidden-submit' : 'hidden-omit';
}

export function setDisplaySubmitMode(
  field: CrudPageDisplayFieldConfig,
  mode: CrudDisplaySubmitMode,
) {
  if (isTenantInputKey(field.key)) field.tenantSubmitModeExplicit = true;
  field.hidden = mode === 'hidden-submit' || mode === 'hidden-omit';
  field.disabled = mode === 'disabled-submit';
  field.submitWhenHidden = mode === 'hidden-submit';
}

export function sortDisplayItems<T extends CrudPageDisplayFieldConfig>(
  items: T[],
) {
  return [...items].sort(
    (left, right) =>
      (left.order ?? Number.MAX_SAFE_INTEGER) -
      (right.order ?? Number.MAX_SAFE_INTEGER),
  );
}
