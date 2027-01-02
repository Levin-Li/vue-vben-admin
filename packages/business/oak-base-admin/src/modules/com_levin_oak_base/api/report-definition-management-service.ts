import { CRUD, ResAuthorize, Service } from '@levin/admin-framework';
import { ReportRequestService } from './report-request-service';
import { reportTenantView } from './report-request-service';

import { OAK_BASE_API_MODULE } from './_module';
import type { ReportDatabaseType, ReportExternalMetadata } from './report-data-source-service';

export interface ReportDesignDataSource { id: string; name: string; databaseType: ReportDatabaseType }

// 页面参数、数据集及组件与后端声明式配置保持一致，不接受脚本或 SQL。
export type ReportParameterType =
  | 'BOOLEAN'
  | 'DATE'
  | 'DATE_RANGE'
  | 'DATETIME'
  | 'DATETIME_RANGE'
  | 'ENUM'
  | 'NUMBER'
  | 'ORGANIZATION'
  | 'TIME_GRAIN'
  | 'TEXT';

export type ReportFieldType =
  | 'BOOLEAN'
  | 'DATE'
  | 'DATETIME'
  | 'DECIMAL'
  | 'ENUM'
  | 'INTEGER'
  | 'ORGANIZATION'
  | 'STRING';

export interface ReportSourceField {
  description?: null | string;
  choices?: Array<{ label: string; value: string }>;
  id: string;
  title: string;
  type: ReportFieldType;
}

export interface ReportSource {
  modelKey?:null|string;
  modelVersion?:null|number;
  moduleId?: null | string;
  moduleName?: null | string;
  entityName?: null | string;
  scopeCapabilities?: { tenant: boolean; organization: boolean; personal?: boolean; confidential?: boolean; defaultKinds?: Array<NonNullable<ReportDataset['scopeConditions']>[number]['kind']> };
  description?: null | string;
  fields: ReportSourceField[];
  id: string;
  title: string;
}

export interface ReportRelation {
  id: string;
  leftField: string;
  leftSource: string;
  leftPrimaryKey?: boolean;
  multipliesLeft: boolean;
  rightField: string;
  rightSource: string;
}

export interface SelectedTenantOperations {
  shared?: boolean;
  menu?: boolean;
  review?: boolean;
  lifecycle?: boolean;
  restore?: boolean;
}

export interface ReportSourceCatalog {
  systemDatabaseType?:string|null;
  conditionSources?: ReportSource[];
  scopeConditionPermissions?: { canDisableTenant: boolean; canDisableOrganization: boolean; canDisablePersonal?: boolean; canDisableConfidential?: boolean };
  filterVariables?: Array<{ id:string; title:string; description:string; type:ReportFieldType; operator:ReportDatasetFilter['operator']; groupable:boolean }>;
  sharedExternalAvailable?: boolean;
  sharedExternalTypes?: string[];
  relations: ReportRelation[];
  sources: ReportSource[];
}

export type ReportTextContext = 'CURRENT_USER_ID' | 'CURRENT_USER_NAME' | 'CURRENT_USER_LOGIN_NAME' | 'CURRENT_USER_NICKNAME'
  | 'CURRENT_USER_EMAIL' | 'CURRENT_USER_TELEPHONE' | 'CURRENT_TENANT_ID' | 'CURRENT_ORG_NAME';

export interface ReportParameter {
  choices?: Array<{ label: string; value: string }>;
  defaultContext?: ReportTextContext | 'CURRENT_ORG_ID';
  defaultValue?: string;
  key: string;
  required: boolean;
  requiredForAll: boolean;
  title?: string;
  owner?: string;
  type: ReportParameterType;
}

export interface ReportCaseResult { mode: 'FIELD' | 'VALUE' | 'NULL'; value?: string }
export interface ReportFormula { enabledWhen?: ReportFormula; op: string; args?: ReportFormula[]; name?: string; value?: string }
export interface ReportAnalysis {
  kind: 'YOY'|'PREVIOUS'|'RUNNING'|'SHARE'|'RANK'|'DENSE_RANK'|'ROW_NUMBER'|'MOVING_SUM'|'RUNNING_SHARE'|'MOVING_AVG'|'LAG'|'LEAD'|'TOP_N'|'ABC'|'PERCENTILE'|'VARIANCE'|'STDDEV'|'GROUP_TOTAL'|'FILL_ZERO'|'CLOSING_BALANCE';
  mode?:'VALUE'|'DIFF'|'GROWTH';
  direction?:'ASC'|'DESC';
  orderId?:string; partitionIds?:string[]; span?:number;
}
export interface ReportDatasetField {
  analysis?:ReportAnalysis;
  via?: string;
  reduce?: 'COUNT'|'UNIQUE'|'SUM'|'AVG'|'MIN'|'MAX';
  formula?: ReportFormula;
  formulaType?: 'DECIMAL' | 'STRING' | 'DATE' | 'DATETIME' | 'BOOLEAN' | 'ORGANIZATION';
  attributeGroups?: string[];
  coalesce?: string[];
  branches?: { match: 'ALL' | 'ANY'; conditions: ReportDatasetFilter[]; result: ReportCaseResult }[];
  otherwise?: ReportCaseResult;
  fieldId?: string;
  aggregation: 'CALC' | 'UNIQUE' | 'AVG' | 'COUNT' | 'MAX' | 'MIN' | 'NONE' | 'SUM';
  display?: 'MONEY' | 'PLAIN' | 'QUANTITY';
  grain?: 'DAY' | 'MONTH' | 'YEAR' | 'QUARTER' | 'WEEK';
  grainParameter?: string;
  name: string;
  sort?: 'ASC' | 'DESC';
  sortPriority?: number;
  nulls?: 'FIRST' | 'LAST';
  source: string;
  title?: null | string;
  unit?: string;
}

export interface ReportDatasetFilter {
  groupPath?: string;
  compareField?: string;
  period?: string;
  days?: number;
  boundary?: 'START' | 'END';
  context?: ReportTextContext | 'AUTHORIZED_ORG_IDS' | 'CURRENT_ORG_ID' | 'AUTHORIZED_USER_IDS' | 'CURRENT_CONFIDENTIAL_LEVEL';
  /** 固定常量以字符串传递，由服务端按字段类型解析，不能由页面参数覆盖。 */
  literal?: string;
  name: string;
  operator: 'EQ' | 'NE' | 'GT' | 'GE' | 'IN' | 'LE' | 'LT' | 'ONE_OF' | 'NOT_IN' | 'IS_NULL' | 'NOT_NULL' | 'CONTAINS' | 'PREFIX' | 'SUFFIX';
  literals?: string[];
  parameter?: string;
  source: string;
}

export interface ReportHaving {
  groupPath?: string;
  fieldId: string;
  operator: 'EQ' | 'NE' | 'GT' | 'GE' | 'LT' | 'LE' | 'IS_NULL' | 'NOT_NULL';
  literal?: string;
}

export interface ReportJoinRule {
  expression?: ReportFormula;
  title?: string;
  mode:'JOIN'|'SUMMARY'|'EXISTS'|'NOT_EXISTS';
  conditions?: Array<{name:string; operator:ReportDatasetFilter['operator']; literal:string}>;
}
export interface ReportDataset {
  permissionModel?: 'DATASET';
  whereExpression?: ReportFormula;
  havingExpression?: ReportFormula;
  joinRules?: Record<string,ReportJoinRule>;
  filterMatch?: 'ALL' | 'ANY';
  having?: ReportHaving[];
  havingMatch?: 'ALL' | 'ANY';
  dataSourceId?: string;
  modelSources?:Array<{id:string;key:string;version:number}>;
  queryRelations?: Array<{id:string;leftSource:string;rightSource:string;leftField:string;rightField:string}>;
  externalRelations?: Array<{ id: string; leftSource: string; leftField: string; rightSource: string; rightField: string }>;
  scopeConditions?: Array<{ source: string; kind: 'TENANT' | 'ORGANIZATION' | 'ORG_ACCESS' | 'PERSONAL' | 'CONFIDENTIAL'; enabled: boolean }>;
  sharedDatasetId?: string;
  sharedDatasetVersion?: number;
  aggregationMode?: 'FACT_DISTINCT';
  fields: ReportDatasetField[];
  filters: ReportDatasetFilter[];
  id: string;
  title?: null | string;
  limit?: number;
  remark?: null | string;
  parameterBindings?: Record<string, string>;
  relations: string[];
  leftRelations?: string[];
  root: string;
}

export interface ReportSpacing { padding?: { top: number; right: number; bottom: number; left: number }; radius?: number }

export interface ReportDecoration {
  direction: 'HORIZONTAL' | 'VERTICAL';
  align: 'START' | 'CENTER' | 'END';
  gap: number;
  items: Array<{ type: 'TEXT' | 'IMAGE' | 'ICON'; value: string; color?: string; fontScale?: number; size?: number }>;
}

export interface PivotAxes {
  rowIds: string[];
  columnIds: string[];
  metricIds: string[];
}
export interface PivotOptions {
  interactive: boolean;
  rowTotal: boolean;
  columnTotal: boolean;
  rowSubtotals: boolean;
  columnSubtotals: boolean;
  position: 'START' | 'END';
  subtotalLabel: string;
  totalLabel: string;
  emptyText: string;
  rowSort: 'ASC' | 'DESC';
  columnSort: 'ASC' | 'DESC';
  digits?: number;
}
export interface ReportInteraction {
  fieldId: string;
  key: string;
  mode: 'DRILL' | 'LINK';
  target: string;
}
export type ReportDimensionMode = 'AUTO' | 'REM' | 'PERCENT' | 'FILL';
export interface ReportHeight {
  heightMode?: ReportDimensionMode;
  heightRem?: number;
  heightPercent?: number;
  minHeightRem?: number;
  maxHeightRem?: number;
}
export interface ReportWidth {
  widthMode?: ReportDimensionMode;
  widthRem?: number;
  widthPercent?: number;
  minWidthRem?: number;
  maxWidthRem?: number;
}
export interface ReportArrangement {
  breakpoints?: Array<{ maxRem: number; columns: number }>;
  layoutMode?: 'WEIGHT' | 'AUTO' | 'WRAP';
  minColumnWidthRem?: number;
  maxColumns?: number;
  rowGapRem?: number;
  columnGapRem?: number;
}
export interface ReportPieStyle { type: 'PIE' | 'DONUT' | 'ROSE'; holePercent?: number }

export interface ReportComponent extends ReportHeight {
  visual?: import('../views/report-view/visuals/options').VisualStyle;
  queryOnly?: boolean;
  combine?: import('../views/report-center/report-combinations').ReportCombination;
  printOptions?: import('../views/report-view/printing/print-types').PrintOptions;
  formatRules?: import('../views/report-center/report-formats').FormatRule[];
  interactions?: ReportInteraction[];
  pivot?: PivotAxes & PivotOptions;
  background?: { color?: string; gradient?: ReportGradient };
  bindings: Record<string, string>;
  dataset: string;
  selectedFields?: string[];
  chartSelection?: { displayMode?: 'AUTO' | 'MANUAL'; allowMetricSelection?: boolean; multiDimension: boolean; dimensionCandidates: string[]; metricCandidates: string[]; defaultDimensions: string[]; defaultMetrics: string[] };
  id: string;
  position: { height: number; width: number; x: number; y: number };
  title: string;
  tone?: 'INHERIT' | 'AMBER' | 'LAVENDER' | 'NEUTRAL' | 'ROSE';
  titleFontScale?: number;
  aspectRatio?: number;
  treeFields?:string[];
  sheet?: import('../views/report-center/report-sheet').Sheet;
  referenceLine?: number;
  plotMode?: import('../views/report-center/report-plot-modes').ExtendedPlot|'AREA'|'COMBO'|'DUAL'|'HORIZONTAL'|'PERCENT'|'STACK';
  pieStyle?: ReportPieStyle;
  spacing?: ReportSpacing;
  showTable?: boolean;
  type: 'BAR' | 'LINE' | 'METRIC' | 'PIE' | 'TABLE' | 'DECORATION';
  decoration?: ReportDecoration;
}

export type ReportLayoutNode =
  | (ReportWidth & { type: 'CHART'; componentId: string; weight?: number })
  | (ReportWidth & ReportHeight & ReportArrangement & { id: string; type: 'HORIZONTAL' | 'VERTICAL'; children: ReportLayoutNode[]; weight?: number; radius?: number; padding?: { top: number; right: number; bottom: number; left: number }; background?: ReportPageDesign['background']; width?: number; height?: number; title?: string; horizontalAlign?: 'START' | 'CENTER' | 'END'; verticalAlign?: 'START' | 'CENTER' | 'END'; gap?: number });

export interface ReportDashboard {
  tabsEnabled?: boolean;
  theme: 'DEFAULT' | 'NIGHT' | 'OCEAN';
  refreshSeconds: number;
  rotateSeconds: number;
  tabs: {title:string; componentIds:string[]}[];
  links?: string[];
}
export interface ReportPageDesign {
  metricLinks?:import('../views/report-center/report-metrics').MetricLink[];
  dashboard?: ReportDashboard;
  printTemplate?: import('../views/report-view/printing/print-types').PrintTemplate;
  background: { color?: string; gradient?: ReportGradient; image?: string; imageFit?: 'COVER' | 'CONTAIN' | 'STRETCH' | 'TILE'; padding?: number; mode?: 'GRADIENT' | 'IMAGE' };
  components: ReportComponent[];
  datasets: ReportDataset[];
  filterLayout?: { cascades?:import('../views/report-center/report-cascade').ReportCascade[]; label: 'TITLE' | 'PLACEHOLDER'; direction: 'VERTICAL' | 'HORIZONTAL'; flow?: 'WRAP' | 'SCROLL'; queryMode?: 'AUTO' | 'MANUAL' };
  styleDefaults?: { chartTheme?: import('../views/report-view/visuals/official-themes').ChartTheme; chartColor?: string; layoutBackground?: ReportComponent['background']; chartBackground?: ReportComponent['background']; layout?: ReportSpacing; chart?: ReportSpacing; hideRestrictedCharts?: boolean };
  layout: 'CANVAS' | 'GRID';
  layoutRows?: ReportLayoutNode[];
  parameters: ReportParameter[];
  title: string;
  version: 1;
}

export interface ReportGradient {
  colors?: Array<{ color: string; weight: number; transparency?: number }>;
  angle?: number;
  transparency?: number;
  direction: 'DIAGONAL' | 'HORIZONTAL' | 'VERTICAL';
  from: string;
  to: string;
}

export interface ReportManagementSummary {
  hasDraft?: boolean;
  latestApprovedVersion?: null | number;
  latestApprovedAt?: null | string;
  onlineApprovedAt?: null | string;
  baseApprovedAt?: null | string;
  onlineVersion?: null | number;
  baseVersion?: null | number;
  changeDescription?: null | string;
  rejectionReason?: null | string;
  tenantId?: null | string;
  enable?: boolean;
  editable?: boolean;
  draftReviewStatus?: string;
  supportEventsByCurrentStatus?: string[];
  optimisticLock?: number;
  publishedOnline?: boolean;
  definitionVersion: number;
  menuId?: null | string;
  name: string;
  orgId?: null | string;
  publishedVersion?: null | number;
  reportId: string;
}

export interface ReportManagementInfo extends ReportManagementSummary {
  activationExpressions?:string[];
  draft: null | ReportPageDesign;
  optimisticLock: number;
  publicationLogs?: Array<{ occurTime?: null | string; operator?: null | string; action?: null | string; remark?: null | string }>;
  flowLogs?: Array<{ occurTime?: null | string; operator?: null | string; action?: null | string;
    beforeStatus?: null | string; afterStatus?: null | string; remark?: null | string }>;
}

export interface ReportManagementPage {
  items: ReportManagementSummary[];
  pageIndex: number;
  pageSize: number;
  totals: number;
}

export interface ReportPublicationVersion {
  reviewDescription?: null | string;
  baseApprovedAt?: null | string;
  revision: number;
  baseVersion?: null | number;
  changeDescription?: null | string;
  online?: boolean;
  latest?: boolean;
  draftVersion?: number;
  recordedAt?: null | string;
  operator?: null | string;
  rollbackFrom?: null | number;
  baseline?: boolean;
}

export interface ReportVersion {
  expectedDefinitionVersion: number;
  expectedLock: number;
  reportId: string;
  tenantId?: string;
}

export interface CreateReportInput {
  design: ReportPageDesign;
  name: string;
  orgId?: null | string;
}

export interface SaveReportDraftInput extends ReportVersion {
  tenantId?: string;
  design: ReportPageDesign;
  leaseId: string;
  menuId?: null | string;
  name: string;
}

function reportActionTarget(data: ReportVersion) {
  return { id: data.reportId, expectedLock: data.expectedLock, expectedDefinitionVersion: data.expectedDefinitionVersion,
    ...(data.tenantId ? { targetTenantId: data.tenantId } : {}) };
}

// 权限元数据对应报表定义管理控制器，后端仍独立校验租户、组织和菜单绑定。
@Service({
  basePath: '/ReportDefinition',
  controllerClass:
    'com.levin.oak.base.controller.ReportDefinitionManagementController',
  description: '报表定义、草稿及发布管理。',
  title: '报表定义',
  type: '平台数据-报表定义',
})
export class ReportDefinitionManagementService extends ReportRequestService {
  private readonly leaseViews = new Map<string, boolean>();
  constructor(private readonly silentErrors = false) {
    super(OAK_BASE_API_MODULE);
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-报表定义',
    action: '查询列表',
  })
  async catalog(): Promise<ReportSourceCatalog> {
    return this.get<ReportSourceCatalog>('catalog', this.silentErrors ? { __silentError: true } : {});
  }

  /** @permissionUsage read */
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '更新' })
  designCatalog(tenantId?: string): Promise<ReportSourceCatalog> {
    return this.get('designCatalog', { ...(tenantId ? { params: { tenantId } } : {}), ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  /** @permissionUsage read */
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '更新' })
  designCapabilities(tenantId?: string): ReturnType<ReportDefinitionManagementService['capabilities']> {
    return this.get('designCapabilities', { ...(tenantId ? { params: { tenantId } } : {}), ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '更新' })
  designDataSources(tenantId?: string): Promise<ReportDesignDataSource[]> { return this.get('designDataSources', tenantId ? { params: { tenantId } } : undefined); }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '更新' })
  designDataSourceMetadata(id: string, tenantId?: string): Promise<ReportExternalMetadata> { return this.get('designDataSourceMetadata', { params: { id, ...(tenantId ? { tenantId } : {}) } }); }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-报表定义',
    action: '查询列表',
  })
  async capabilities(): Promise<{ menuGenerationEnabled: boolean; writeEnabled?: boolean; savedPreviewEnabled?: boolean; siteTenantViewAvailable?: boolean; siteLocalReviewEnabled?: boolean; siteLocalLifecycleEnabled?: boolean; siteLocalRestoreEnabled?: boolean; siteMenuGenerationEnabled?: boolean; siteLocalSharedEnabled?: boolean; externalDatasetAvailable?: boolean; externalDatasetTypes?: string[]; selectedTenantExternalAvailable?: boolean; selectedTenantOperations?: SelectedTenantOperations }> {
    return this.get('capabilities', this.silentErrors ? { __silentError: true } : {});
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-报表定义',
    action: '查询列表',
  })
  async list(data: Record<string, unknown> & {
    name?: string;
    pageIndex: number;
    pageSize: number;
  }, headers?: Record<string,string>): Promise<ReportManagementPage> {
    return this.post<ReportManagementPage>('list', { data, ...(headers ? {headers} : {}), ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-报表定义',
    action: '查看详情',
  })
  @CRUD.Op({ label: '核对报表数据' })
  async getDraft(reportId: string, tenantId?: null | string): Promise<ReportManagementInfo> {
    return this.post<ReportManagementInfo>('getDraft', { data: { reportId, ...(tenantId ? { tenantId } : {}) }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  /** @permissionUsage effect */
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '更新' })
  async acquireEditLease(reportId: string, tenantId?: string): Promise<string> {
    const site = reportTenantView.value;
    const leaseId = await this.post<string>('editLease/acquire', { data: { reportId, ...(tenantId ? { tenantId } : {}) }, __reportSiteView: site, ...(this.silentErrors ? { __silentError: true } : {}) });
    this.leaseViews.set(leaseId, site);
    return leaseId;
  }

  /** @permissionUsage effect */
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '更新' })
  async renewEditLease(reportId: string, leaseId: string, tenantId?: string): Promise<boolean> {
    return this.post<boolean>('editLease/renew', { data: { reportId, leaseId, ...(tenantId ? { tenantId } : {}) }, __reportSiteView: this.leaseViews.get(leaseId), timeout: 10_000, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  /** @permissionUsage effect */
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '更新' })
  async releaseEditLease(reportId: string, leaseId: string): Promise<boolean> {
    const result = await this.post<boolean>('editLease/release', { adapter: 'fetch', fetchOptions: { keepalive: true }, data: { reportId, leaseId }, __reportSiteView: this.leaseViews.get(leaseId), ...(this.silentErrors ? { __silentError: true } : {}) });
    if (result) this.leaseViews.delete(leaseId);
    return result;
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-报表定义',
    action: '新增',
  })
  async create(data: CreateReportInput): Promise<string> {
    return this.post<string>('create', { data, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '新增' })
  @CRUD.Op({ label: '新增报表' })
  async createBasic(data: { name: string; orgId?: null | string; tenantId?: null | string }): Promise<string> {
    return this.post<string>('createBasic', { data, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '更新' })
  @CRUD.Op({ label: '修改基本信息' })
  async updateBasic(data: ReportVersion & { name: string; tenantId?: null | string }): Promise<void> {
    await this.post('updateBasic', { data, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-报表定义',
    action: '更新',
  })
  @CRUD.Op({ label: '保存报表草稿' })
  async saveDraft(data: SaveReportDraftInput): Promise<void> {
    await this.post('saveDraft', { data, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-报表定义',
    action: '发布',
  })
  async publish(data: ReportVersion): Promise<void> {
    await this.post('publish', { data, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '提交审核' })
  @CRUD.Op({ label: '提交审核', visibleOn: "(draftReviewStatus == 'Draft' || draftReviewStatus == 'AuditRejected')" })
  async submitReview(data: ReportVersion, changeDescription: string): Promise<void> {
    await this.post('submitReview', { data: { ...reportActionTarget(data), changeDescription }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '提交审核' })
  @CRUD.Op({ label: '保存并提审' })
  async saveAndSubmit(data: SaveReportDraftInput & { changeDescription: string }): Promise<void> {
    await this.post('saveAndSubmit', { data, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '审核通过' })
  @CRUD.Op({ label: '审核并上线', visibleOn: "draftReviewStatus == 'AuditPending'" })
  async approveAndOnline(data: ReportVersion, remark?: string): Promise<void> {
    await this.post('approveAndOnline', { data: { ...reportActionTarget(data), remark }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '审核通过' })
  @CRUD.Op({ label: '审核通过', visibleOn: "draftReviewStatus == 'AuditPending'" })
  async approveReview(data: ReportVersion, remark?: string): Promise<void> {
    await this.post('approveReview', { data: { ...reportActionTarget(data), remark }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '审核拒绝' })
  @CRUD.Op({ label: '打回', visibleOn: "draftReviewStatus == 'AuditPending'" })
  async rejectReview(data: ReportVersion, remark: string): Promise<void> {
    await this.post('rejectReview', { data: { ...reportActionTarget(data), remark }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '删除' })
  @CRUD.Op({ label: '删除报表草稿', visibleOn: "(draftReviewStatus == 'Draft' || draftReviewStatus == 'AuditRejected') && publishedVersion == null" })
  async deleteDraft(data: ReportVersion): Promise<void> {
    await this.post('deleteDraft', { data: reportActionTarget(data), ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  /** @permissionUsage read */
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '更新' })
  async designVersions(reportId: string, tenantId?: string): Promise<ReportPublicationVersion[]> {
    return this.post('designVersions', { data: { reportId, ...(tenantId ? { tenantId } : {}) }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  /** @permissionUsage read */
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '发布' })
  async onlineVersions(reportId: string, tenantId?: string): Promise<ReportPublicationVersion[]> {
    return this.post('onlineVersions', { data: { reportId, ...(tenantId ? { tenantId } : {}) }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '更新' })
  @CRUD.Op({ label: '选择基础版本' })
  async startDraft(data: ReportVersion, historyRevision: number): Promise<void> {
    await this.post('startDraft', { data: { ...reportActionTarget(data), historyRevision }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  /** @permissionUsage read */
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '历史版本' })
  @CRUD.Op({ label: '历史版本' })
  async history(reportId: string, tenantId?: string): Promise<ReportPublicationVersion[]> {
    return this.post('history', { data: { reportId, ...(tenantId ? { tenantId } : {}) }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '发布' })
  @CRUD.Op({ label: '回滚到此版本' })
  async rollbackPublished(data: ReportVersion, historyRevision: number): Promise<void> {
    await this.post('rollbackPublished', { data: { ...reportActionTarget(data), historyRevision }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '下线' })
  @CRUD.Op({ label: '下线', visibleOn: "publishedOnline == true" })
  async offline(data: ReportVersion): Promise<void> {
    await this.post('offline', { data: reportActionTarget(data), ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '发布' })
  @CRUD.Op({ label: '发布上线', visibleOn: "latestApprovedVersion != null" })
  async online(data: ReportVersion, historyRevision: number): Promise<void> {
    await this.post('online', { data: { ...reportActionTarget(data), historyRevision }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }
}

export const reportDefinitionManagementService =
  new ReportDefinitionManagementService();
