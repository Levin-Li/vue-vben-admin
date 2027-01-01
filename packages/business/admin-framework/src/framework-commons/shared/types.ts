import type { SelectOption } from '../api';
import type { DataAttrPolicy } from '../data-attr-policy';
import type {
  CrudListOperationCandidate,
  CrudListOperationConfig,
} from './crud-list-operations';
import type { AdministrativeAreaLevel } from './administrative-area-data';

import type { CrudExportConverter } from './crud-value-converter';
import type {
  UserOrgSelectorLoadUsers,
  UserOrgSelectorResolveRecords,
} from './user-org-selector-types';

export type CrudFieldType =
  | 'area-cascader'
  | 'code'
  | 'css'
  | 'cron'
  | 'date'
  | 'datetime'
  | 'file'
  | 'html'
  | 'image'
  | 'json'
  | 'number'
  | 'org-tree-select'
  | 'password'
  | 'qrcode'
  | 'role-select'
  | 'select'
  | 'string-array'
  | 'switch'
  | 'tags'
  | 'tenant'
  | 'user-tree-select'
  | 'time'
  | 'text'
  | 'textarea';

export interface CrudAreaCascaderConfig {
  cityCodeKey?: string;
  cityNameKey?: string;
  districtAdminCodeKey?: string;
  districtCodeKey?: string;
  districtNameKey?: string;
  provinceCodeKey?: string;
  provinceNameKey?: string;
  /** 传入后启用开通区域过滤；未传时始终使用前端本地区域数据。 */
  openAreaContext?: {
    bizCategory?: CrudDynamicText;
    bizType?: CrudDynamicText;
    domain?: CrudDynamicText;
  };
  /** 提交时将 2 位或 4 位行政编码补齐为 6 位。 */
  normalizeToSixDigits?: boolean;
  /** 页面静态声明最终可选择的行政区划层级；未声明时保持全层级选择。 */
  selectableLevels?: AdministrativeAreaLevel[];
  /** 单字段行政编码的提交和回显字段。 */
  valueKey?: string;
}

export interface CrudComplexGroupConfig {
  /** 页面内分组标识。 */
  key: string;
  /** 父复杂对象分组标识；未声明时为第一层对象。 */
  parentKey?: string;
  /** 提交到后端的嵌套属性名。 */
  submitKey: string;
  /** 扁平字段到嵌套对象属性的映射。 */
  fieldMappings: Record<string, string>;
  title: string;
}

export type CrudDynamicText =
  | string
  | ((formState: Record<string, any>) => string);

export type CrudOptionSource = 'dictionary' | 'enum';
export type CrudOptionLoader = ((
  keyword?: string,
) => Promise<SelectOption[]>) & {
  optionSource?: CrudOptionSource;
};

export interface CrudFieldConfig {
  /** 列表单字段显式开启标签化；默认按列表策略识别名称及有限选项。 */
  taggingDisplay?: 'default' | 'on';
  /** 将字段值作为组织或用户 ID 摘要展示，不改变表单类型。 */
  userOrgSummary?: 'org' | 'user';
  '@JsonSchema'?: Record<string, any> | string;
  '@JsonSchemaInline'?: boolean;
  '@JsonSchemaMode'?: 'inline' | 'popup';
  '@Jsonschema'?: Record<string, any> | string;
  '@JsonschemaInline'?: boolean;
  '@JsonschemaMode'?: 'inline' | 'popup';
  allowInput?: boolean;
  areaCascader?: CrudAreaCascaderConfig;
  /** 简要表单中使用的字段标题；普通表单仍使用 formLabel 或 label。 */
  briefLabel?: string;
  /** 简要表单专用必填提示；完整表单不因此增加必填约束。 */
  briefRequired?: boolean;
  cellSingleLine?: boolean;
  cellTooltip?: boolean;
  complexGroupKey?: string;
  /** 复杂对象、对象集合或扁平子字段的显式标记，用于排除快捷填写。 */
  complexValue?: boolean;
  /** 每个视图的缺省隐藏状态，用户明确保存的展示设置优先。 */
  defaultHidden?: Partial<
    Record<'create' | 'detail' | 'edit' | 'list' | 'query', boolean>
  >;
  defaultValue?: any;
  /** 缺省可见角色，空数组表示不额外按角色收紧；仍需通过字段和操作授权。 */
  defaultVisibleRoleCodes?: string[];

  /** 由页面展示设置注入的轻量区块元数据，不参与提交。 */
  displayGroup?: CrudPageDisplayGroupConfig;
  /** 显式声明是否用于详情；仅查询字段默认不用于详情。 */
  detail?: boolean;
  /** 将已授权的单个详情字段转换为只读文本，不影响原始值或表单提交。 */
  detailFormatter?: (value: unknown) => string;
  disabledOnEdit?: boolean | ((context: { userInfo: unknown }) => boolean);
  /** 编辑请求中省略该字段；不影响创建请求。 */
  omitOnEdit?: boolean;
  /** 创建接口明确要求人工输入主键时，默认在创建表单展示该 ID；不影响列表、编辑、详情或查询可见性。 */
  showIdOnCreate?: boolean;
  export?: boolean;
  fixed?: 'left' | 'right' | boolean;
  form?: boolean;
  formCreate?: boolean;
  formEdit?: boolean;
  /** 条件字段只在当前表单值满足时展示、校验和提交。 */
  formVisibleWhen?: (formState: Record<string, any>) => boolean;
  /** 仅在表单中使用的动态字段标题，不影响列表与导出标题。 */
  formLabel?: CrudDynamicText;
  formVisibleForSuperAdmin?: boolean;
  fullRow?: boolean;
  help?: CrudDynamicText;
  formTooltip?: string;
  key: string;
  label: string;
  JsonSchema?: Record<string, any> | string;
  JsonSchemaInline?: boolean;
  JsonSchemaMode?: 'inline' | 'popup';
  Jsonschema?: Record<string, any> | string;
  JsonschemaInline?: boolean;
  JsonschemaMode?: 'inline' | 'popup';
  jsonSchema?: Record<string, any> | string;
  /** 对应后端 @JsonSchemaEditor 的显式声明，允许默认行操作编辑此JSON字段。 */
  jsonSchemaEditor?: boolean;
  /** 引用配置缺失时允许使用 JSON 内的自描述 Schema。 */
  jsonSchemaFallbackToEmbedded?: boolean;
  jsonSchemaInline?: boolean;
  jsonSchemaMode?: 'inline' | 'popup';
  layoutGroup?: string;
  /** 页面开发期声明的组间顺序；同组字段应使用一致值。 */
  layoutGroupOrder?: number;
  /** 显式保留少字段分组的展示标题；用于复杂对象或有独立信息意义的业务区域。 */
  layoutGroupForceDisplay?: boolean;
  layoutGroupTitle?: string;
  layoutNewRow?: boolean;
  layoutOrder?: number;
  loadOptions?: CrudOptionLoader;
  /** 表单租户变化时清除字段，候选由当前租户约束。 */
  tenantDependent?: boolean;
  /** 已启用租户联动时，未选租户仍可使用普通 loadOptions。 */
  allowWithoutTenant?: boolean;
  /** 查询组织树多选时，只提交明确勾选的节点。 */
  orgCheckStrictly?: boolean;
  /** 组织和用户选择器的候选范围。 */
  orgTypes?: string[];
  orgCategories?: string[];
  userTypes?: string[];
  userCategories?: string[];
  /** @deprecated 指定条件后始终递归剪枝。 */
  onlyShowTypeMatchNode?: boolean;
  /** 初始是否压缩非匹配路径，默认开启。 */
  compressUnmatchedNodes?: boolean;
  showMatchHint?: boolean;
  tenantLoadOptions?: (
    tenantId: string,
    keyword?: string,
  ) => Promise<SelectOption[]>;
  /** 用户选择的业务范围加载器，接收当前展开组织。 */
  userLoadApi?: UserOrgSelectorLoadUsers;
  /** 用户候选是否启用；不配置时不额外限制。 */
  userEnable?: boolean;
  /** 编辑或查询已有用户 ID 时解析显示名称。 */
  userResolveRecords?: UserOrgSelectorResolveRecords;
  maxLength?: number;
  /** 金额展示覆盖；money 可显式指定或排除金额语义，未配置时按字段名与标题识别。 */
  moneyDisplay?: {
    chineseUnitTooltip?: boolean;
    grouping?: 'four' | 'none' | 'three';
    money?: boolean;
    /** 金额单位；未指定时为“元”，显式空字符串可隐藏单位。 */
    unit?: string;
  };
  /** 数值展示是否使用千分位；默认使用。 */
  numberGrouping?: boolean;
  multiple?: boolean | ((formState: Record<string, any>) => boolean);
  maxUploadCount?: number | ((formState: Record<string, any>) => number);
  options?: SelectOption[];
  placeholder?: CrudDynamicText;
  /** 范围控件的两端占位提示。 */
  rangeStartPlaceholder?: string;
  rangeEndPlaceholder?: string;
  remoteSearch?: boolean;
  /** 仅有读取方法、没有对应设置方法的属性；详情默认隐藏但可由展示设置显式开启。 */
  readOnly?: boolean;
  /** 后端属性是否有实际字段；纯计算 getter 明确标记 false。 */
  hasBackingField?: boolean;
  required?: boolean;
  /** 在新增或编辑视图分别声明必填；required=true 仍约束两个视图。 */
  requiredByView?: Partial<Record<'create' | 'edit', boolean>>;
  search?: boolean;
  searchOrder?: number;
  /** 空查询选项的自定义标题，非空时始终添加，缺省跟随查询总开关。 */
  emptyQueryLabel?: string;
  searchParamName?: string;
  /** 成对时间控件提交的范围参数；仅在后端明确支持该参数时配置。 */
  rangeQueryKey?: string;
  /** 后端排序字段；展示字段来自 join 或计算属性时显式声明。 */
  sortField?: string;
  showEmptyImage?: boolean;
  /** 只影响列表初始顺序，页面展示设置和用户列顺序优先。 */
  tableOrder?: number;
  sortable?: boolean;
  span?: number;
  table?: boolean;
  tableMaxWidth?: number;
  tableValue?: (record: Record<string, any>) => any;
  type?: CrudFieldType;
  uploadPath?: string;
  /** 返回校验错误文本时阻止提交；空值是否允许仍由 required 决定。 */
  validator?: (
    value: any,
    formState: Record<string, any>,
  ) => string | undefined;
  valueType?: 'boolean' | 'number' | 'string';
  visibleForPlatformUser?: boolean;
  width?: number;
}

export interface CrudDisplayDependencyRule {
  fieldKeys: string[];
}

export interface CrudDisplayExclusiveRule {
  fieldKeys: string[];
}

export interface CrudDisplayRule {
  dependsOn?: CrudDisplayDependencyRule;
  exclusiveWith?: CrudDisplayExclusiveRule;
  expression?: string;
}

export interface CrudDisplayDefaultValue {
  applyWhen?: 'initialize' | 'initialize-or-first-visible';
  value?: any;
}

export interface CrudPageDisplayFieldConfig {
  /** 留空继承控件默认；各表单视图独立保存。 */
  placeholder?: string;
  rangeStartPlaceholder?: string;
  rangeEndPlaceholder?: string;
  /** 显式非空时始终添加全部选项，不受查询总开关影响。 */
  emptyQueryLabel?: string;
  /** 编辑字段覆盖表单强制更新默认；未设置为跟随表单。 */
  forceUpdate?: boolean;
  /** 区分早期默认不提和管理员在新面板中主动选择的租户提交方式。 */
  tenantSubmitModeExplicit?: boolean;
  /** 仅收紧当前视图的显示范围，不能覆盖源字段的平台身份要求。 */
  visibleForPlatformUser?: boolean;
  defaultValue?: CrudDisplayDefaultValue;
  /** 仅可将原本可选字段加严为必填；不能取消原始字段必填约束。 */
  required?: boolean;
  hidden?: boolean;
  /** 隐藏控件时仍按权限、条件和分组契约校验提交；默认不提交。 */
  submitWhenHidden?: boolean;
  /** UI 禁用仅限制字段交互，仍按契约参与校验和提交。 */
  disabled?: boolean;
  inputDisplay?: 'default' | 'inline-options';
  key: string;
  label?: string;
  /** 查询字段标题展示策略；default 继承查询表单默认值。 */
  titleVisibility?: 'default' | 'hidden' | 'visible';
  /** 覆盖当前视图的文本输入去首尾空白；未设置时跟随该视图页面默认。 */
  trimTextInput?: boolean;
  /** 覆盖当前视图的完全为空文本是否按 null 提交；未设置时跟随页面默认。 */
  emptyTextAsNull?: boolean;
  layoutGroup?: string;
  /** 显式取消开发阶段默认分组。 */
  layoutGroupExcluded?: boolean;
  order?: number;
  visibleRoleCodes?: string[];
  visibility?: CrudDisplayRule;
}

/** 表单/详情中的轻量展示区块；用于视觉分隔，不产生额外的数据容器。 */
export interface CrudPageDisplayGroupConfig {
  /** 新增编辑是否显示提交数据勾选；默认不显示。 */
  showSubmitCheckbox?: boolean;
  displayStyle?: 'border' | 'card' | 'divider';
  /** 保存配置使用的稳定分组标识。 */
  key: string;
  /** 区块标题；为空时使用分组标识。 */
  title?: string;
  /** 同一视图中区块的展示顺序。 */
  order?: number;
  /** 首次打开表单或详情时是否展开，默认展开。 */
  defaultExpanded?: boolean;
  /** 首次打开时默认展示的字段行数；all 表示展示全部。 */
  defaultExpandedRows?: CrudPageDisplayQueryCollapsedRows;
  /** 当前用户需具备其中任一角色才展示整个分组；为空时不限制。 */
  visibleRoleCodes?: string[];
  /** 以当前表单、用户、组织和租户上下文决定整个分组是否展示。 */
  visibility?: CrudDisplayRule;
}

export interface CrudPageDisplayGroupedViewConfig {
  fields: CrudPageDisplayFieldConfig[];
  groups?: CrudPageDisplayGroupConfig[];
  /** 未归入任何分组字段的默认展开行数。 */
  unassignedExpandedRows?: CrudPageDisplayQueryCollapsedRows;
  /** 无归属分组在当前视图全部分组中的展示顺序。 */
  unassignedOrder?: number;
}

export type CrudFormInitialMode = 'auto' | 'brief' | 'wizard' | 'quick' | 'normal';

export interface CrudPageDisplayFormViewConfig extends CrudPageDisplayGroupedViewConfig {
  modalMaxHeight?: string;
  modalMaxWidth?: string;
  /** 首次打开表单的模式；未设置时采用自动规则。 */
  initialMode?: CrudFormInitialMode;
  /** 新增/编辑表单单行文本输入默认去除首尾空白。默认开启。 */
  trimTextInput?: boolean;
  /** 新增/编辑表单完全为空的文本默认提交 null；关闭时保留旧空值序列化。默认开启。 */
  emptyTextAsNull?: boolean;
  /** 旧版快捷开关；仅在未设置 initialMode 时兼容读取。 */
  quickFill?: boolean;
}

export interface CrudPageDisplayDetailViewConfig extends CrudPageDisplayFormViewConfig {
  /** 默认展示空值；关闭时隐藏空字符串、空数组及空 JSON 对象。 */
  showEmptyValues?: boolean;
}

export interface CrudPageDisplayEditViewConfig extends CrudPageDisplayFormViewConfig {
  /** 为当前编辑表单提交的已上传字段启用服务端空值强制更新。默认开启。 */
  autoForceUpdateField?: boolean;
}

export interface CrudPageDisplayQueryViewConfig extends CrudPageDisplayGroupedViewConfig {
  autoSearch?: boolean;
  /** 查询字段单行文本输入默认去除首尾空白。默认开启。 */
  trimTextInput?: boolean;
  /** 仅控制未自定义全部标题的字段，默认关闭。 */
  addAllOption?: boolean;
  multiRowLayout?: 'equal' | 'natural';
  /** 开启后，未明确覆盖的查询字段默认不展示标题。 */
  defaultHideFieldTitle?: boolean;
  collapsedRows?: CrudPageDisplayQueryCollapsedRows;
  defaultExpanded?: boolean;
}

export interface CrudPageDisplayHeaderConfig extends CrudPageDisplayFieldConfig {
  taggingDisplay?: 'default' | 'on';
  /** 前端展示专用列，不映射后端实体字段。 */
  virtual?: boolean;
  /** 虚拟列引用的真实字段键，不接受表达式。 */
  sortField?: string;
  /** 列固定位置；缺失时继承页面字段默认，none 用于明确取消默认固定。 */
  fixed?: 'left' | 'none' | 'right';
  /** 是否允许表头排序；缺失时继承页面静态字段的排序能力。 */
  sortable?: boolean;
  maxWidth?: number;
  minWidth?: number;
  overflowStrategy?: 'ellipsis' | 'wrap';
  wrapLines?: number;
  title?: string;
  valueDisplay?: { expression?: string; mode: 'default' | 'script' };
  visible?: { expression?: string; mode: 'always' | 'hidden' | 'script' };
  width?: number | 'auto';
}

/** 列表行内具体操作的展示设置；只能额外隐藏操作，不能替代权限或业务限制。 */
export interface CrudPageDisplayActionConfig {
  key: string;
  label: string;
  maxWidth?: number;
  minWidth?: number;
  order?: number;
  overflowStrategy?: 'ellipsis' | 'wrap';
  title?: string;
  /** 值展示脚本返回非空值时，作为按钮名称的最高优先级来源。 */
  valueDisplay?: { expression?: string; mode: 'default' | 'script' };
  /** 与普通展示属性一致：限制可见角色。 */
  visibleRoleCodes?: string[];
  visible?: { expression?: string; mode: 'always' | 'hidden' | 'script' };
  width?: number | 'auto';
}

/** 页面展示设置抽屉的可配置行操作候选项，不作为持久化契约。 */
export interface CrudPageDisplayActionCandidate {
  key: string;
  label: string;
}

export type CrudPageDisplayQueryCollapsedRows =
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 'all';

export interface CrudPageDisplayConfig {
  /** 标签切换时是否保留页面实例；缺省沿用路由声明。 */
  keepAlive?: boolean;
  /** 左右工具栏的附加显示表达式，只能收紧原有可见条件。 */
  listOperations?: CrudListOperationConfig;
  create?: CrudPageDisplayFormViewConfig;
  detail?: CrudPageDisplayDetailViewConfig;
  edit?: CrudPageDisplayEditViewConfig;
  list?: {
    /** 默认仅标签化名称与有限选项；关闭可由单列显式开启覆盖。 */
    taggingDisplay?: 'default' | 'off';
    clickRowDetail?: boolean;
    actionDisplay?: 'auto' | 'fixed';
    visibleActionCount?: number;
    actions?: CrudPageDisplayActionConfig[];
    defaultMaxColumnWidth?: number;
    defaultMinColumnWidth?: number;
    defaultOverflowStrategy?: 'ellipsis' | 'wrap';
    defaultWrapLines?: number;
    headers: CrudPageDisplayHeaderConfig[];
    /** 完整显示分页行，取消表格内纵向滚动，允许页面内容区域纵向滚动。 */
    showAllPageRows?: boolean;
  };
  query?: CrudPageDisplayQueryViewConfig;
  version: 1;
}

export interface CrudRowAction {
  /** 仅展示界面或读取数据。未声明的扩展操作一律要求用户确认。 */
  readOnly?: boolean;
  /** 直接请求防重。true 单按钮，非空字符串为同范围互斥组，false 显式关闭。 */
  loading?: boolean | string;
  /** 请求前的异步确认，取消时不执行 handler、成功提示或列表刷新。 */
  beforeRequest?: (payload: any) => Promise<boolean>;
  action?: string;
  actionData?: string;
  /** 工具栏操作显式指定按钮主题；未声明时保留普通按钮。 */
  buttonType?: 'dashed' | 'default' | 'link' | 'primary' | 'text';
  badgeCount?: (record: Record<string, any>) => number;
  /** 平台公共记录上允许调用方打开只读查看入口。 */
  allowTenantPublicReadonly?: boolean;
  /** 独立的小角标；数量小于 1 时隐藏，label 用作悬停提示。 */
  badgeItems?: (record: Record<string, any>) => Array<{
    count: number;
    label: string;
    tone: 'action' | 'danger' | 'field' | 'menu' | 'success';
  }>;
  confirmText?: string;
  confirmTitle?: string;
  danger?: boolean;
  /** 稳定操作标识；列表/批量操作必须声明后才能配置显示脚本，旧行操作保留原标签兜底规则。 */
  displayKey?: string;
  failAction?: string;
  /**
   * 简单流程事件表单的三态声明：null 继承完整事件表单、空数组表示无表单需确认、非空数组表示已有专用表单。
   * 未声明时不是简单流程事件，不参与流程确认兜底。
   */
  flowFormFields?: null | string[];
  handler: (payload: any) => Promise<any>;
  label: string;
  opRefTargetListName?: string;
  opRefTargetType?: string;
  permission?: string | string[];
  reloadAfterAction?: boolean;
  /** 按记录显示操作名称，固定 label 仍用于操作标识和配置。 */
  rowLabel?: (record: Record<string, any>) => string;
  /** 执行前要求输入非空拒绝原因，并附加到操作载荷的 _operatorAction。 */
  reasonRequired?: boolean;
  resultActionData?: string;
  successAction?: string;
  successMessage?: false | string;
  visible?: (record: Record<string, any>) => boolean;
  visibleOn?: string;
}

export type CrudPathConfig =
  | string
  | ((
      values: Record<string, any>,
      editingRecord: null | Record<string, any>,
    ) => string);

export type CrudDataAttrOperation =
  | 'batchCreate'
  | 'create'
  | 'delete'
  | 'list'
  | 'retrieve'
  | 'update';

export interface CrudApiService {
  batchCreate?: (data?: any, options?: any) => Promise<any>;
  create?: (data?: any, options?: any) => Promise<any>;
  delete?: (
    params?: any,
    options?: any,
    record?: Record<string, any>,
  ) => Promise<any>;
  list?: (params?: any, options?: any) => Promise<any>;
  /** 可选的导出读取入口；不提供时继续使用 list。 */
  listForExport?: (params?: any, options?: any) => Promise<any>;
  retrieve?: (params?: any, options?: any) => Promise<any>;
  update?: (data?: any, options?: any) => Promise<any>;
}

export interface CrudExportTemplateField {
  alias?: string;
  converter?: CrudExportConverter;
  key: string;
  label?: string;
  order?: number;
  selected?: boolean;
  width?: number;
}

export interface CrudExportTemplateConfig {
  fieldAliases?: Record<string, string>;
  fieldOrderKeys?: string[];
  fieldWidths?: Record<string, number>;
  fields?: CrudExportTemplateField[];
  selectedFieldKeys?: string[];
  version?: number;
}

export interface CrudExportTemplateRecord {
  category?: string;
  code?: string;
  config?: any;
  editable?: boolean;
  fileType?: string;
  groupName?: string;
  id?: number | string;
  name: string;
  orgId?: null | string;
  orgShared?: boolean;
  ownerId?: null | string;
  targetType?: string;
  tenantId?: null | string;
  tenantShared?: boolean;
  type?: string;
}

export interface CrudExportTemplateContext {
  apiBase: string;
  apiModuleBase?: string;
  /** 浏览器路由与当前 ListTable 组合的模板编码。 */
  code: string;
  listPath: string;
  listTableName?: string;
  listTitle: string;
  targetType: string;
  title: string;
}

export interface CrudExportTemplateService {
  /** 模板服务和业务导出分别鉴权。闭包适配器传入原服务供读取方法元数据。 */
  permissionService?: object;
  create?: (
    data: Record<string, any>,
    context: CrudExportTemplateContext,
  ) => Promise<any>;
  delete?: (
    params: Record<string, any>,
    context: CrudExportTemplateContext,
  ) => Promise<any>;
  list?: (
    params: Record<string, any>,
    context: CrudExportTemplateContext,
  ) => Promise<
    CrudExportTemplateRecord[] | { items?: CrudExportTemplateRecord[] }
  >;
}

export interface CrudListTableConfig {
  allowCreate?: boolean;
  allowDelete?: boolean;
  allowEdit?: boolean;
  /** 查询接口是否可用；停用时即使拥有通配权限也不显示或执行查询。 */
  allowQuery?: boolean;
  allowRetrieve?: boolean;
  key: string;
  label?: string;
  listPath?: string;
  name?: string;
  tableName?: string;
  title?: string;
}

/** 普通单列表导航返回时的一次性界面状态，不包含记录、选中行或请求凭据。 */
export interface CrudListViewState {
  listKey: string;
  query: Record<string, unknown>;
  expanded: boolean;
  pageIndex: number;
  pageSize: number;
  sorter: { columnKey?: string; field?: string; order?: 'ascend' | 'descend' };
}

export interface CrudPageConfig {
  /** 用户页专用。仅允许带清单确认和回读的单条普通资料。 */
  agentProfile?: 'user';
  /** 已登记页面在助手打开普通新增表单前，复核工具栏权限并切换业务模式。 */
  prepareAgentCreate?: (visible: (key: string) => boolean) => boolean;
  /** 实体实现 OrganizedObject 时显式声明，不能仅按字段名推断。 */
  organizedObject?: boolean;
  /** 主记录保存后执行独立业务操作；失败返回明确的部分成功提示。 */
  afterSave?: (context: {
    created: boolean;
    editingRecord: null | Record<string, any>;
    formState: Record<string, any>;
    id: string;
  }) => Promise<string | undefined>;
  /** 当前页面新增/编辑的简要表单重点字段；未声明时不启用简要视图。 */
  briefFields?: Partial<Record<'create' | 'edit', string[]>>;
  /** 打开或返回简要表单时同步页面专属的临时输入值。 */
  briefOnEnter?: (
    formState: Record<string, any>,
    editingRecord: null | Record<string, any>,
  ) => void;
  /** 离开简要表单时将临时输入同步到完整表单。 */
  briefOnExit?: (
    formState: Record<string, any>,
    editingRecord: null | Record<string, any>,
  ) => void;
  /** 本页简要视图缺少任一字段时整体回退完整表单。 */
  briefRequiredFields?: Partial<Record<'create' | 'edit', string[]>>;
  /** 字段排除后转换页面专属的简要输入，后端字段权限仍会复核。 */
  finalizeBriefSubmit?: (
    payload: Record<string, any>,
    formState: Record<string, any>,
    editingRecord: null | Record<string, any>,
    canSubmitField: (key: string) => boolean,
  ) => Record<string, any>;
  /** 显式登记 toolbar-extra 等扩展按钮，稳定键不得随显示名称改变。 */
  listOperations?: CrudListOperationCandidate[];
  apiBase: string;
  apiModuleBase?: string;
  apiService?: CrudApiService;
  /** 显式声明需原样保留并校验的范围/定位参数，禁止当作赋值字段裁剪。 */
  dataAttrConditionKeys?: string[];
  /** 页面显式提供当前操作的完整属性策略；失败时保持关闭，不退回全局策略。 */
  dataAttrPolicyProvider?: (
    operation: CrudDataAttrOperation,
  ) => Promise<DataAttrPolicy>;
  /** 同一资源操作对应多个实际处理器时，显式指定字段策略目标；不从服务方法名称猜路径。 */
  dataAttrTargets?: Partial<
    Record<
      'batchCreate' | 'create' | 'delete' | 'list' | 'retrieve' | 'update',
      { contentType?: string; method: string; path: string }
    >
  >;
  allowCreate?: boolean;
  allowDelete?: boolean;
  allowEdit?: boolean;
  /** 禁止无法保证完整性的导出；不影响刷新、列设置等工具。 */
  allowExport?: boolean;
  /** 停用页面查询时不请求列表和其字段策略。 */
  allowQuery?: boolean;
  allowRetrieve?: boolean;
  complexGroups?: CrudComplexGroupConfig[];
  /** 编辑及行内开关在提交前共用，取消时保持原记录。 */
  confirmUpdate?: (
    values: Record<string, unknown>,
    original: Record<string, unknown>,
  ) => Promise<boolean>;
  /** 仅隐藏内置新增按钮，供显式扩展入口复用标准表单；不影响操作授权。 */
  createButtonVisible?: boolean;
  /** 自动模式下是否默认收起新增表单的非必填项。 */
  autoQuickFill?: boolean;
  /** 多个专用新增入口共用页面时，可覆盖新增弹窗标题而不改变列表标题。 */
  createFormTitle?: string;
  /** 新增与编辑使用同一有序字段集，保留授权过滤，不影响批量导入。 */
  singlePageForm?: {
    fields: string[];
    columns: number;
    /** 仅锁定本次 prepareCreate 明确带入的值。 */
    lockPreparedFields?: string[];
  };
  createPath?: CrudPathConfig;
  createPermission?: string | string[];
  /** 新增时允许页面转换器补入的隐藏必需字段；未列出的隐藏字段仍被最终提交白名单排除。 */
  createSubmitKeys?: string[];
  defaultFormValues?: Record<string, any>;
  defaultQuery?: Record<string, any>;
  /** 未保存查询展示偏好时，是否默认随查询条件变化自动查询。 */
  defaultQueryAutoSearch?: boolean;
  /** 标准删除确认框的附加说明，未配置时使用默认提示。 */
  deleteConfirmText?: string;
  deletePath?: string;
  deletePermission?: string | string[];
  deleteVisibleOn?: string;
  detailPath?: string;
  detailPermission?: string | string[];
  detailVisibleOn?: string;
  description?: string;
  /** 实体实现 DomainObject；公共 CRUD 据此补入可由页面展示设置管理的领域标识字段。 */
  domainObject?: boolean;
  /** 开发时明确声明实体具有租户归属，租户用户不得对公共记录执行行操作。 */
  tenantObject?: boolean;
  editPermission?: string | string[];
  editVisibleOn?: string;
  exportTemplateService?: CrudExportTemplateService;
  /** 仅补充详情响应字段，不改变新增、编辑、查询和列表字段。 */
  detailExtraFields?: CrudFieldConfig[];
  /** 详情返回对象字段契约；无记录时用于详情设置候选。 */
  detailFields?: CrudFieldConfig[];
  fields: CrudFieldConfig[];
  formMaxColumns?: number;
  /** 可清空的初始查询模型；不会作为隐藏固定参数反复合并进请求。 */
  initialQuery?: Record<string, any>;
  /** 普通分页列表仅重置查询输入，保留当前结果、排序和页码，等待显式查询或刷新。 */
  resetQueryInputsOnly?: boolean;
  listPath?: string;
  listTables?: CrudListTableConfig[];
  /** 编辑前读取完整且已授权的对象，返回值替代列表行而非与其合并。 */
  loadEditRecord?: (
    record: Record<string, any>,
  ) => Promise<Record<string, any>>;
  modalWidth?: number | string;
  /** 显式宽度是否作为硬上限；仅用于需要紧凑布局的页面。 */
  modalWidthStrict?: boolean;
  /** 页面显式区分同路由下的业务设置身份；缺省沿用当前路由路径。 */
  pageDisplaySettingCode?: string;
  /** 显式游标分页；默认使用总数分页。游标列表返回 items、hasMore、nextCursor。 */
  paginationMode?: 'cursor';
  recordKey?: string;
  /** 内置详情入口文案；未配置时为“详情”。 */
  retrieveLabel?: string;
  permissionDomain?: string;
  permissionResourceName?: string;
  permissionTypePrefix?: string;
  /** 新增前加载当前上下文和默认值，不把默认值视为已有编辑记录。 */
  // 允许无需默认值的异步准备回调自然返回 void。
  // eslint-disable-next-line @typescript-eslint/no-invalid-void-type
  prepareCreate?: () => Promise<Record<string, any> | void>;
  queryPermission?: string | string[];
  /** 未配置页面展示数量时，操作列默认直接显示的按钮数。 */
  defaultVisibleActionCount?: number;
  /** 新增成功后回到第一页，平台用户同步所属租户查询条件。 */
  followCreatedTenant?: boolean;
  rowActions?: CrudRowAction[];
  searchCollapsedCount?: number;
  /** 当前实体排序字段别名前缀；用于同实体 join 下限定默认排序字段。 */
  sortFieldPrefix?: string;
  /** 从当前后端动态模型取得的有权排序能力；不能用前端字段类型代替。 */
  sortFields?: Record<string, {
    /** 排序与筛选分离时，仅对服务端授权列校验独立的 orderBy、orderDir 输入。 */
    inputMode?: 'sortParams';
    stringLength?: null | number;
    permissionFields?: string[];
  }>;
  tableName?: string;
  title: string;
  transformSubmit?: (
    values: Record<string, any>,
    editingRecord: null | Record<string, any>,
  ) => Promise<Record<string, any>> | Record<string, any>;
  updatePath?: string;
}
