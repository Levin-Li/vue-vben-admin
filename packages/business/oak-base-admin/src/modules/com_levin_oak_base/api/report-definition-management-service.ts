import { RequestService, ResAuthorize, Service } from '@levin/admin-framework';

import { OAK_BASE_API_MODULE } from './_module';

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
  choices?: Array<{ label: string; value: string }>;
  id: string;
  title: string;
  type: ReportFieldType;
}

export interface ReportSource {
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

export interface ReportSourceCatalog {
  relations: ReportRelation[];
  sources: ReportSource[];
}

export interface ReportParameter {
  choices?: Array<{ label: string; value: string }>;
  key: string;
  required: boolean;
  requiredForAll: boolean;
  title?: string;
  owner?: string;
  type: ReportParameterType;
}

export interface ReportDatasetField {
  fieldId?: string;
  aggregation: 'AVG' | 'COUNT' | 'MAX' | 'MIN' | 'NONE' | 'SUM';
  display?: 'MONEY' | 'PLAIN' | 'QUANTITY';
  grain?: 'DAY' | 'MONTH';
  grainParameter?: string;
  name: string;
  sort?: 'ASC' | 'DESC';
  source: string;
  title?: null | string;
  unit?: string;
}

export interface ReportDatasetFilter {
  boundary?: 'START' | 'END';
  context?: 'AUTHORIZED_ORG_IDS' | 'CURRENT_ORG_ID' | 'CURRENT_TENANT_ID' | 'CURRENT_USER_ID';
  literal?: string;
  name: string;
  operator: 'EQ' | 'GE' | 'IN' | 'LE';
  parameter?: string;
  source: string;
}

export interface ReportDataset {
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
  items: Array<{ type: 'TEXT' | 'IMAGE' | 'ICON'; value: string; color?: string; size?: number }>;
}

export interface ReportComponent {
  background?: { color?: string; gradient?: ReportGradient };
  bindings: Record<string, string>;
  dataset: string;
  selectedFields?: string[];
  id: string;
  position: { height: number; width: number; x: number; y: number };
  title: string;
  tone?: 'AMBER' | 'LAVENDER' | 'NEUTRAL' | 'ROSE';
  titleSize?: number;
  heightMode?: 'AUTO' | 'FIXED';
  spacing?: ReportSpacing;
  showTable?: boolean;
  type: 'BAR' | 'LINE' | 'METRIC' | 'PIE' | 'TABLE' | 'DECORATION';
  decoration?: ReportDecoration;
}

export type ReportLayoutNode =
  | { type: 'CHART'; componentId: string; weight?: number }
  | { id: string; type: 'HORIZONTAL' | 'VERTICAL'; children: ReportLayoutNode[]; weight?: number; radius?: number; padding?: { top: number; right: number; bottom: number; left: number }; background?: ReportPageDesign['background']; width?: number; height?: number; title?: string; horizontalAlign?: 'START' | 'CENTER' | 'END'; verticalAlign?: 'START' | 'CENTER' | 'END'; gap?: number };

export interface ReportPageDesign {
  background: { color?: string; gradient?: ReportGradient; image?: string; imageFit?: 'COVER' | 'CONTAIN' | 'STRETCH' | 'TILE'; padding?: number; mode?: 'GRADIENT' | 'IMAGE' };
  components: ReportComponent[];
  datasets: ReportDataset[];
  filterLayout?: { label: 'TITLE' | 'PLACEHOLDER'; direction: 'VERTICAL' | 'HORIZONTAL'; flow?: 'WRAP' | 'SCROLL' };
  styleDefaults?: { layout?: ReportSpacing; chart?: ReportSpacing };
  layout: 'CANVAS' | 'GRID';
  layoutRows?: ReportLayoutNode[];
  parameters: ReportParameter[];
  title: string;
  version: 1;
}

export interface ReportGradient {
  direction: 'DIAGONAL' | 'HORIZONTAL' | 'VERTICAL';
  from: string;
  to: string;
}

export interface ReportManagementSummary {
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
  revision: number;
  draftVersion: number;
  recordedAt?: null | string;
  operator?: null | string;
  rollbackFrom?: null | number;
  baseline: boolean;
}

export interface ReportVersion {
  expectedDefinitionVersion: number;
  expectedLock: number;
  reportId: string;
}

export interface CreateReportInput {
  design: ReportPageDesign;
  name: string;
  orgId?: null | string;
}

export interface SaveReportDraftInput extends ReportVersion {
  design: ReportPageDesign;
  leaseId: string;
  menuId?: null | string;
  name: string;
}

// 权限元数据对应报表定义管理控制器，后端仍独立校验租户、组织和菜单绑定。
@Service({
  basePath: '/ReportDefinitionManagement',
  controllerClass:
    'com.levin.oak.base.controller.ReportDefinitionManagementController',
  description: '报表定义、草稿及发布管理。',
  title: '报表定义',
  type: '平台数据-报表定义',
})
export class ReportDefinitionManagementService extends RequestService {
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

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-报表定义',
    action: '查询列表',
  })
  async capabilities(): Promise<{ menuGenerationEnabled: boolean; writeEnabled?: boolean; savedPreviewEnabled?: boolean }> {
    return this.get('capabilities', this.silentErrors ? { __silentError: true } : {});
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-报表定义',
    action: '查询列表',
  })
  async list(data: {
    name?: string;
    pageIndex: number;
    pageSize: number;
  }): Promise<ReportManagementPage> {
    return this.post<ReportManagementPage>('list', { data, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-报表定义',
    action: '查看详情',
  })
  async getDraft(reportId: string): Promise<ReportManagementInfo> {
    return this.post<ReportManagementInfo>('getDraft', { data: { reportId }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '更新' })
  async acquireEditLease(reportId: string): Promise<string> {
    return this.post<string>('editLease/acquire', { data: { reportId }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '更新' })
  async renewEditLease(reportId: string, leaseId: string): Promise<boolean> {
    return this.post<boolean>('editLease/renew', { data: { reportId, leaseId }, timeout: 10_000, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '更新' })
  async releaseEditLease(reportId: string, leaseId: string): Promise<boolean> {
    return this.post<boolean>('editLease/release', { data: { reportId, leaseId }, ...(this.silentErrors ? { __silentError: true } : {}) });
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
  async createBasic(data: { name: string; orgId?: null | string }): Promise<string> {
    return this.post<string>('createBasic', { data, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '更新' })
  async updateBasic(data: ReportVersion & { name: string }): Promise<void> {
    await this.post('updateBasic', { data, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-报表定义',
    action: '更新',
  })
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
  async submitReview(data: ReportVersion): Promise<void> {
    await this.post('submitReview', { data: { id: data.reportId, expectedLock: data.expectedLock, expectedDefinitionVersion: data.expectedDefinitionVersion }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '审核通过' })
  async approveReview(data: ReportVersion, remark?: string): Promise<void> {
    await this.post('approveReview', { data: { id: data.reportId, expectedLock: data.expectedLock, expectedDefinitionVersion: data.expectedDefinitionVersion, remark }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '审核拒绝' })
  async rejectReview(data: ReportVersion, remark?: string): Promise<void> {
    await this.post('rejectReview', { data: { id: data.reportId, expectedLock: data.expectedLock, expectedDefinitionVersion: data.expectedDefinitionVersion, remark }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '删除' })
  async deleteDraft(data: ReportVersion): Promise<void> {
    await this.post('deleteDraft', { data: { id: data.reportId, expectedLock: data.expectedLock, expectedDefinitionVersion: data.expectedDefinitionVersion }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '查看详情' })
  async history(reportId: string): Promise<ReportPublicationVersion[]> {
    return this.post('history', { data: { reportId }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '发布' })
  async rollbackPublished(data: ReportVersion, historyRevision: number): Promise<void> {
    await this.post('rollbackPublished', { data: { id: data.reportId, expectedLock: data.expectedLock, expectedDefinitionVersion: data.expectedDefinitionVersion, historyRevision }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '下线' })
  async offline(data: ReportVersion): Promise<void> {
    await this.post('offline', { data: { id: data.reportId, expectedLock: data.expectedLock, expectedDefinitionVersion: data.expectedDefinitionVersion }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '发布' })
  async online(data: ReportVersion): Promise<void> {
    await this.post('online', { data: { id: data.reportId, expectedLock: data.expectedLock, expectedDefinitionVersion: data.expectedDefinitionVersion }, ...(this.silentErrors ? { __silentError: true } : {}) });
  }
}

export const reportDefinitionManagementService =
  new ReportDefinitionManagementService();
