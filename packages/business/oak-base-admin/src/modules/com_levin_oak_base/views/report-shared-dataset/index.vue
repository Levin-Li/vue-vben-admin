<script setup lang="ts">
import {checkBeforeSave} from '../report-center/report-save-simulation';
import { designModalWidth } from '@levin/admin-framework/framework-commons/shared/design-scale';
import { isPlatformUser } from '@levin/admin-framework/framework-commons/shared/user-identity';
import { computed, nextTick, onActivated, onDeactivated, onMounted, ref, watch } from 'vue';
import { Button, Input, Modal, Space, message } from 'ant-design-vue';
import { usePermission } from '@levin/admin-framework/framework-commons/permission';
import { getApiErrorMessage, notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { useUserStore } from '@vben/runtime/stores';
import { watchReportAccessContext } from '../../report-access-context';
import { reportSharedDatasetService as service } from '../../api/report-shared-dataset-service';
import { registerReportTenantViewBlocker, reportTenantView, resetReportTenantView } from '../../api/report-request-service';
import { onBeforeUnmount } from 'vue';
import type { SharedDatasetDraft, SharedDatasetPage, SharedDatasetSummary } from '../../api/report-shared-dataset-service';
import type { ReportPublicationVersion } from '../../api/report-definition-management-service';
import type { ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import ReportDesignEditor from '../report-center/report-design-editor.vue';
import { addDataset, newReportDesign } from '../report-center/report-design';
import { isExternalReportDataSource } from '../report-center/report-source-kind';
import { ensureFieldIds } from '../report-center/report-projection';
import { cloneReportDatasetDefinition, renewSharedDatasetFields, sharedDatasetParameters } from '../report-designer/shared-dataset-copy';
import { isReportDatabaseType } from '../report-center/report-source-kind';
import { reportDataSourceService } from '../../api/report-data-source-service';
import type { ReportExternalSourceProvider } from '../report-center/report-external-provider';
import { moduleFetchEnumOptions, buildEnumOptionsLoader, tenantOptionsLoader } from '../api-module';
import ReportDatabaseIcon from '../report-center/report-database-icon.vue';
import DynamicCrudPage from '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue';
import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';
import { fixedCrudDataAttrTargets } from '../../api/standard-crud-data-attr-targets';
import { OAK_BASE_API_MODULE } from '../../api/_module';

const permission = usePermission();
const user = useUserStore();
const siteTenantViewAvailable = ref(false);
const scopeUnavailable = ref(false);
const rows = ref<SharedDatasetSummary[]>([]);
const crud = ref<{ reload: () => Promise<void> }>();
const crudRevision = ref(0);
const statusOptions = ref<Array<{ label: string; value: boolean | number | string }>>([]);
function statusLabel(value: unknown) {
  const original = String(value ?? '');
  return statusOptions.value.find((option) => String(option.value) === original)?.label || original || '-';
}
function statusCode(value: unknown) {
  const text = String(value ?? '');
  const code = text.split('-')[0] || '';
  return ['Draft', 'AuditPending', 'AuditRejected', 'Approved', 'Published', 'Offline', 'Archived', 'Deleted'].includes(code) ? code : text;
}
const loading = ref(false);
const selected = ref<SharedDatasetDraft>();
const actionRemark = ref('');
const history = ref<ReportPublicationVersion[]>([]);
const historyOpen = ref(false);
const page = ref(1);
const totals = ref(0);
const editing = ref(false);
const externalMetadataLoading = ref(false);
let inactive = false;
const unregisterViewBlocker = registerReportTenantViewBlocker(() => !inactive && (editing.value || !!selected.value || historyOpen.value));
onBeforeUnmount(unregisterViewBlocker);
const deleting = ref(false);
const editName = ref('');
const editDesign = ref<ReportPageDesign>();
const editCatalog = ref<ReportSourceCatalog>({ sources: [], conditionSources: [], relations: [] });
const checkingSave=ref(false);
const editor = ref<{ catalogFor?: (dataset:ReportPageDesign['datasets'][number])=>ReportSourceCatalog; openDataset: (index: number) => void; isDatasetEditing: () => boolean }>();
let generation = 0;
let editRequest = 0;
let historyRequest = 0;
let deleteSequence = 0;
let selectionRevision = 0;
let listSequence = 0;
let createdDatasetId: string | undefined;
let datasetTenants = new Map<string, string>();
const tenantNames = new Map<string, string>();
const loadTenantOptions: typeof tenantOptionsLoader = async (keyword) => {
  const options = await tenantOptionsLoader(keyword);
  for (const option of options) if (option.value != null && option.label != null) tenantNames.set(String(option.value), String(option.label));
  return options;
};
let deleteDialog: ReturnType<typeof Modal.confirm> | undefined;
function closeDeleteDialog() {
  const dialog = deleteDialog;
  deleteDialog = undefined;
  dialog?.destroy();
}
watch(selected, () => { selectionRevision += 1; closeDeleteDialog(); }, { flush: 'sync' });
onBeforeUnmount(() => { generation += 1; editRequest += 1; deleteSequence += 1; closeDeleteDialog(); });
const externalContextKey = ref('scope-0');
// 捕获当前草稿的租户，旧请求不得借用切换后的目标范围。
const updateExternalProvider = computed<ReportExternalSourceProvider>(() => {
  const tenant = selected.value?.tenantId;
  return {
    list: () => service.updateDesignSources(tenant),
    metadata: (id) => service.updateDesignMetadata(id, tenant),
  };
});

// 编辑动作必须有明确权限；外部入口还要检查对应目录接口。
function hasSharedOperationPermission() {
  if (scopeUnavailable.value) return false;
  return permission.canCall(service, 'save');
}
function hasSharedDesignPermission() {
  const methods = ['save', 'updateDesignSources', 'updateDesignMetadata'];
  return methods.every((method) => permission.canCall(service, method));
}
// 打开编辑器前也要判断外部能力，避免仅有外部目录时被空本地列表阻断。
const externalCatalogAvailable = computed(() => !reportTenantView.value
  && editCatalog.value.sharedExternalAvailable === true
  && Array.isArray(editCatalog.value.sharedExternalTypes)
  && editCatalog.value.sharedExternalTypes.some(isReportDatabaseType)
  && hasSharedDesignPermission());
const canUseExternal = computed(() => editing.value && externalCatalogAvailable.value);
const externalDatabaseTypes = computed(() => canUseExternal.value ? editCatalog.value.sharedExternalTypes!.filter(isReportDatabaseType) : []);

const aggregationLabels: Record<string, string> = { NONE: '直接显示', COUNT: '计数', SUM: '求和', AVG: '平均值', MIN: '最小值', MAX: '最大值' };
const crudConfig = computed<CrudPageConfig>(() => ({
  apiModuleBase: OAK_BASE_API_MODULE, apiBase: '/ReportDataset', tenantObject: true,
  apiService: {
    async list(params, optionsForList) {
      const serial = generation;
      const size = Number(params?.pageSize || 20), requestedPage = Number(params?.pageIndex || 1);
      if (!Number.isInteger(size) || size < 1 || size > 2000 || !Number.isInteger(requestedPage) || requestedPage < 1) throw new Error('分页参数无效');
      const normalList = optionsForList?.purpose !== 'export';
      const sequence = normalList ? ++listSequence : listSequence;
      if (normalList) datasetTenants = new Map();
      const chunkSize = Math.min(size, 100);
      const start = (requestedPage - 1) * size;
      const first = Math.floor(start / chunkSize) + 1;
      const end = start + size;
      const collected: SharedDatasetSummary[] = [];
      const seen = new Set<string>();
      const query: Record<string, unknown> = {};
      for (const key of ['tenantId', 'id', 'idList', 'name', 'definitionVersion', 'publishedVersion', 'draftReviewStatus',
        'inDraftReviewStatus', 'notInDraftReviewStatus', 'submittedDefinitionVersion', 'publishedOnline', 'creator',
        'betweenCreateTime', 'gteCreateTime', 'lteCreateTime', 'betweenLastUpdateTime', 'gteLastUpdateTime',
        'lteLastUpdateTime', 'orderCode', 'enable', 'editable', 'remark', 'orgIdList']) {
        const value = params?.[key];
        if (value !== undefined && value !== null && value !== '' && (!Array.isArray(value) || value.length)) query[key] = value;
      }
      let total: number | undefined;
      for (let page = first; (page - 1) * chunkSize < end; page++) {
        const result = await (optionsForList?.headers ? service.list({ ...query, pageIndex: page, pageSize: chunkSize, publishedOnly: false }, true, optionsForList.headers) : service.list({ ...query, pageIndex: page, pageSize: chunkSize, publishedOnly: false }, true));
        if (serial !== generation || sequence !== listSequence || !Array.isArray(result.items) || !Number.isSafeInteger(result.totals) || result.totals < 0
            || (total !== undefined && total !== result.totals)) throw new Error('数据集列表已变化，请刷新');
        const expected = Math.max(0, Math.min(chunkSize, result.totals - (page - 1) * chunkSize));
        if (result.items.length !== expected) throw new Error('数据集列表已变化，请刷新');
        for (const item of result.items) {
          if (!item.id || seen.has(item.id)) throw new Error('数据集列表已变化，请刷新');
          seen.add(item.id);
        }
        total = result.totals; collected.push(...result.items);
        if (page * chunkSize >= total) break;
      }
      scopeUnavailable.value = false;
      const offset = start - (first - 1) * chunkSize;
      const items = collected.slice(offset, offset + size).map((item) => ({ ...item, draftReviewStatus: statusCode(item.draftReviewStatus),
        ...(item.tenantId && tenantNames.has(item.tenantId) ? { tenantName: tenantNames.get(item.tenantId) } : {}) }));
      if (normalList) {
        datasetTenants = new Map(items.filter((item) => item.tenantId).map((item) => [item.id, item.tenantId!]));
        if (createdDatasetId && !items.some((item) => item.id === createdDatasetId)) {
          message.warning('数据集已创建，当前页未显示。请核对所属租户、组织和筛选条件，按名称查询。');
        }
        createdDatasetId = undefined;
        rows.value = items; totals.value = total ?? 0; page.value = requestedPage;
      }
      return { items, totals: total ?? 0, pageIndex: requestedPage, pageSize: size };
    },
    listForExport(params, options): Promise<SharedDatasetPage> { return crudConfig.value.apiService!.list!(params, { ...options, purpose: 'export' }); },
    async retrieve(params) {
      const id = String(params?.id ?? '');
      return service.draft(id, datasetTenants.get(id));
    },
    async create(data) {
      const serial = generation;
      const id = await service.createBasic({ name: String(data?.name ?? ''), orgId: data?.orgId || null, tenantId: data?.tenantId || null });
      if (typeof id !== 'string' || !id.trim()) throw new Error('未能确认数据集已创建，请先刷新查询，避免重复新增');
      if (serial === generation) createdDatasetId = id;
      return id;
    },
    async update(data) {
      const id = String(data?.id ?? ''), expectedLock = data?.optimisticLock, tenantId = data?.tenantId || null;
      if (!id || !Number.isInteger(expectedLock)) throw new Error('数据集版本不可用，请重新打开');
      const current = await service.draft(id, tenantId);
      if (current.optimisticLock !== expectedLock || !Number.isSafeInteger(current.definitionVersion)) throw new Error('数据集已被修改，请重新打开');
      return service.updateBasic({ id, expectedLock, expectedDefinitionVersion: current.definitionVersion, name: String(data?.name ?? ''), tenantId });
    },
  },
  dataAttrTargets: fixedCrudDataAttrTargets(service, { list: { method: 'POST', path: 'list' }, retrieve: { method: 'POST', path: 'draft' },
    create: { method: 'POST', path: 'createBasic' }, update: { method: 'POST', path: 'updateBasic' } }),
  dataAttrConditionKeys: ['id', 'tenantId', 'optimisticLock', 'definitionVersion', 'draftReviewStatus'],
  queryPermission: buildApiMethodPermissions(service, 'list'),
  detailPermission: buildApiMethodPermissions(service, 'draft'), createPermission: buildApiMethodPermissions(service, 'createBasic'),
  editPermission: [...buildApiMethodPermissions(service, 'draft'), ...buildApiMethodPermissions(service, 'updateBasic')],
  allowCreate: !scopeUnavailable.value, allowEdit: !scopeUnavailable.value, allowDelete: false, allowRetrieve: true,
  editVisibleOn: "draftReviewStatus == 'Draft' || draftReviewStatus == 'AuditRejected' || draftReviewStatus == 'Published' || draftReviewStatus == 'Offline'",
  loadEditRecord: async (record) => service.draft(String(record.id), record.tenantId),
  followCreatedTenant: true,
  briefFields: { create: ['tenantId', 'orgId'] },
  recordKey: 'id', title: '数据集管理', defaultQuery: { pageIndex: 1, pageSize: 20 },
  fields: [
    // 生成标识（含集合）用于内部定位，流程版本用于发布与并发控制，均不作为普通查询条件。
    // 创建者、排序代码、启用、可编辑和备注是继承基础字段，本页按审核及上线状态管理，不单独查询。
    { key: 'id', label: '数据集标识', form: false, table: false, detail: false },
    { key: 'tenantId', label: '所属租户', type: 'select', disabledOnEdit: true, table: false, search: true, searchOrder: -200,
      emptyQueryLabel: reportTenantView.value ? '当前站点租户' : '平台公共', loadOptions: loadTenantOptions, remoteSearch: true, visibleForPlatformUser: true },
    { key: '__tenant', label: '所属租户', type: 'tenant', form: false, detail: false, table: true, fixed: 'left', width: 180,
      tableValue: (record) => record.tenantId, visibleForPlatformUser: true, sortable: false },
    { key: 'orgId', label: '所属组织', type: 'org-tree-select', disabledOnEdit: true, table: true, fixed: 'left', width: 150, sortable: false, tenantDependent: true },
    { key: 'orgIdList', label: '所属组织', type: 'org-tree-select', multiple: true, form: false, table: false, detail: false,
      search: true, searchOrder: -190, orgCheckStrictly: true } as import('@levin/admin-framework/framework-commons/shared/types').CrudFieldConfig & { orgCheckStrictly: boolean },
    { key: 'name', label: '数据集名称', required: true, maxLength: 128, table: true, search: true, searchOrder: -100, sortable: false },
    { key: 'draftReviewStatus', label: '审核状态', type: 'select', form: false, table: true, sortable: false,
      loadOptions: buildEnumOptionsLoader('com.levin.oak.base.entities.enums.SimpleFlowStatus') },
    { key: 'inDraftReviewStatus', label: '审核状态', type: 'select', multiple: true, form: false, table: false, detail: false, search: true,
      loadOptions: buildEnumOptionsLoader('com.levin.oak.base.entities.enums.SimpleFlowStatus') },
    { key: 'notInDraftReviewStatus', label: '审核状态（排除）', type: 'select', multiple: true, form: false, table: false, detail: false,
      loadOptions: buildEnumOptionsLoader('com.levin.oak.base.entities.enums.SimpleFlowStatus') },
    { key: 'publishedOnline', label: '上线状态', type: 'select', form: false, table: true, search: true,
      options: [{ label: '已上线', value: true }, { label: '未上线', value: false }],
      tableValue: (record) => record.publishedOnline === true ? '已上线' : record.publishedOnline === false ? '未上线' : '-' },
    // 流程动作和完整定义由专用设计页使用，标准详情不展示内部结构。
    { key: 'supportEvents', label: '支持的流程动作', form: false, table: false, detail: false },
    { key: 'definition', label: '数据集定义', form: false, table: false, detail: false },
    { key: 'definitionVersion', label: '定义版本', type: 'number', form: false, table: false, detail: true },
    { key: 'optimisticLock', label: '版本', type: 'number', form: false, table: false, detail: false },
    { key: 'publishedVersion', label: '发布版本', type: 'number', form: false, table: false, detail: true },
    { key: 'submittedDefinitionVersion', label: '提交审核版本', type: 'number', form: false, table: false, detail: false },
    { key: 'creator', label: '创建者', type: 'user-tree-select', form: false, table: false, detail: false },
    { key: 'gteCreateTime', label: '创建时间起', type: 'datetime', form: false, table: false, detail: false, search: true, rangeQueryKey: 'betweenCreateTime' },
    { key: 'lteCreateTime', label: '创建时间止', type: 'datetime', form: false, table: false, detail: false, search: true, rangeQueryKey: 'betweenCreateTime' },
    { key: 'gteLastUpdateTime', label: '更新时间起', type: 'datetime', form: false, table: false, detail: false, search: true, rangeQueryKey: 'betweenLastUpdateTime' },
    { key: 'lteLastUpdateTime', label: '更新时间止', type: 'datetime', form: false, table: false, detail: false, search: true, rangeQueryKey: 'betweenLastUpdateTime' },
    { key: 'orderCode', label: '排序代码', type: 'number', form: false, table: false, detail: false },
    { key: 'enable', label: '启用', type: 'switch', form: false, table: false, detail: false },
    { key: 'editable', label: '是否可编辑', type: 'switch', formVisibleWhen: () => false, detail: false },
    { key: 'remark', label: '备注', form: false, table: false, detail: false },
  ],
  rowActions: [
    { displayKey: 'dataset:design', label: '设计', permission: [...buildApiMethodPermissions(service, 'draft'),
      ...buildApiMethodPermissions(service, 'updateLocalCatalog'), ...buildApiMethodPermissions(service, 'save')],
      reloadAfterAction: false, successMessage: false, handler: async (record) => openDesign(record as SharedDatasetSummary) },
    { displayKey: 'dataset:view', label: '流程操作', permission: buildApiMethodPermissions(service, 'draft'),
      reloadAfterAction: false, successMessage: false, handler: async (record) => detail(record as SharedDatasetSummary) },
    { displayKey: 'dataset:history', label: '历史版本', permission: buildApiMethodPermissions(service, 'history'),
      reloadAfterAction: false, successMessage: false, handler: async (record) => showHistory(record as SharedDatasetSummary) },
  ],
}));
async function load() {
  await crud.value?.reload();
}
// 流程、设计和历史共用选择序号。点击新行时立即废弃旧请求及旧确认。
function beginSelection() {
  closeDeleteDialog();
  const serial = generation;
  const revision = ++selectionRevision;
  return () => serial === generation && revision === selectionRevision;
}
function matchesRow(row: SharedDatasetSummary, draft: SharedDatasetDraft) {
  return row.id === draft.id && (row.tenantId === undefined || (row.tenantId || null) === (draft.tenantId || null));
}
async function openRow(row: SharedDatasetSummary, design: boolean) {
  const current = beginSelection();
  try {
    const draft = await service.draft(row.id, row.tenantId);
    if (!current()) return;
    if (!matchesRow(row, draft)) throw new Error('数据集归属已变化');
    closeEditor();
    historyOpen.value = false;
    history.value = [];
    selected.value = draft;
    actionRemark.value = '';
    if (design) await editDraft(draft);
  } catch { if (current()) message.error('读取数据集失败'); }
}
function detail(row: SharedDatasetSummary) { return openRow(row, false); }
function openDesign(row: SharedDatasetSummary) { return openRow(row, true); }
async function editDraft(draft: SharedDatasetDraft) {
  if (reportTenantView.value && !draft.supportEvents?.includes('编辑')) return;
  if (!hasSharedOperationPermission()) return;
  const serial = generation;
  const request = ++editRequest;
  const revision = selectionRevision;
  try {
    const catalog = await service.updateLocalCatalog(draft.tenantId);
    if (serial !== generation || request !== editRequest || revision !== selectionRevision || selected.value?.id !== draft.id || !hasSharedOperationPermission()) return;
    // 条件目录缺失时不能以输出目录代替，否则已有筛选可能被错误裁剪。
    if (!catalog || !Array.isArray(catalog.sources) || !Array.isArray(catalog.conditionSources)
      || !Array.isArray(catalog.relations)) throw new Error('数据集目录不可用');
    editCatalog.value = catalog;
    const design = newReportDesign(draft.name);
    // 同时处理 Vue Proxy 和实体序列化产生的可选 null。
    if (draft.definition) design.datasets = [cloneReportDatasetDefinition(draft.definition)];
    else {
      const root = catalog.sources[0]?.id;
      if (!root && !externalCatalogAvailable.value) {
        message.warning('没有可用的数据源');
        return;
      }
      addDataset(design, root ?? '');
    }
    if(design.datasets[0])design.parameters.push(...sharedDatasetParameters(design.datasets[0],design.parameters));
    editDesign.value = design; editName.value = draft.name; editing.value = true;
    await nextTick();
    if (serial === generation && request === editRequest && revision === selectionRevision && editing.value && hasSharedOperationPermission()) editor.value?.openDataset(0);
  } catch { if (serial === generation && request === editRequest && revision === selectionRevision) message.error('无法打开数据集编辑器'); }
}
async function saveDraft() {
  if(checkingSave.value)return;
  if (externalMetadataLoading.value) return;
  if (reportTenantView.value && !selected.value?.supportEvents?.includes('编辑')) return;
  if (!hasSharedOperationPermission()) return;
  const serial = generation;
  const draft = selected.value; const definition = editDesign.value?.datasets[0];
  if (!editing.value || !definition || !draft) return;
  let revision = selectionRevision;
  const request = editRequest;
  const current = () => serial === generation && revision === selectionRevision && request === editRequest
    && selected.value?.id === draft.id && hasSharedOperationPermission();
  if (isExternalReportDataSource(definition.dataSourceId) && !canUseExternal.value) { message.warning('外部数据源当前不可用，请重新核对权限'); return; }
  if (editor.value?.isDatasetEditing()) { message.warning('请先完成数据集配置'); return; }
  if (!definition.fields.length) { message.warning('请先完成数据集配置并选择展示字段'); return; }
  const name = editName.value.trim();
  if (!name) { message.warning('请填写数据集名称'); return; }
  renewSharedDatasetFields(draft.definition??undefined,definition);
  if (editDesign.value) ensureFieldIds(editDesign.value, definition);
  try {
    // 公共数据集独立检查，引用方不重复试算。
    const snapshot=JSON.stringify(editDesign.value);
    const valid=()=>current()&&editing.value&&editName.value.trim()===name&&JSON.stringify(editDesign.value)===snapshot;
    checkingSave.value=true;
    if(!await checkBeforeSave(JSON.parse(snapshot),undefined,
      item=>editor.value?.catalogFor?.(item)??editCatalog.value,valid)||!valid())return;
    await service.save({ id: draft.id, expectedLock: draft.optimisticLock, expectedDefinitionVersion: draft.definitionVersion, name, definition, tenantId: draft.tenantId });
    if (!current()) return;
    const latest = await service.draft(draft.id, draft.tenantId); if (!current()) return;
    selected.value = latest; revision = selectionRevision;
    editing.value = false; await load(); if (current()) message.success('草稿已保存');
  } catch { if (current()) message.error('保存失败，请检查配置并刷新后重试'); } finally {checkingSave.value=false}
}
async function run(action: 'submit' | 'approve' | 'reject' | 'offline' | 'online', draft: SharedDatasetDraft) {
  const event = { submit: '提交审核', approve: '审核通过', reject: '审核拒绝', offline: '下线', online: '发布' }[action];
  const serial = generation;
  let revision = selectionRevision;
  const current = () => serial === generation && revision === selectionRevision && selected.value?.id === draft.id
    && selected.value.optimisticLock === draft.optimisticLock && selected.value.definitionVersion === draft.definitionVersion
    && permission.canCall(service, action)
    && (!reportTenantView.value || selected.value.supportEvents?.includes(event));
  if (!current()) return;
  try {
    await service[action]({ id: draft.id, expectedLock: draft.optimisticLock, expectedDefinitionVersion: draft.definitionVersion, remark: actionRemark.value.trim() || undefined, tenantId: draft.tenantId });
    if (!current()) return;
    const latest = await service.draft(draft.id, draft.tenantId); if (!current()) return;
    selected.value = latest; actionRemark.value = ''; revision = selectionRevision;
    await load(); if (serial === generation && revision === selectionRevision) message.success('操作成功');
  } catch { if (current()) message.error('操作失败，请刷新后重试'); }
}
function confirmAction(action: 'approve' | 'reject' | 'offline' | 'online', draft: SharedDatasetDraft, title: string) {
  const event = { approve: '审核通过', reject: '审核拒绝', offline: '下线', online: '发布' }[action];
  if (reportTenantView.value && !draft.supportEvents?.includes(event)) return;
  const serial = generation; const revision = selectionRevision;
  Modal.confirm({ width: '26rem', title, onOk: () => { if (generation === serial && revision === selectionRevision && selected.value?.id === draft.id) return run(action, draft); } });
}
async function showHistory(row: SharedDatasetSummary) {
  if (reportTenantView.value && (selected.value?.id !== row.id || !selected.value?.supportEvents?.includes('查看历史'))) return;
  if (!permission.canCall(service, 'history')) return;
  const active = beginSelection();
  const request = ++historyRequest;
  const current = () => active() && request === historyRequest && permission.canCall(service, 'history');
  try {
    const draft = await service.draft(row.id, row.tenantId); if (!current()) return;
    if (!matchesRow(row, draft)) throw new Error('数据集归属已变化');
    const records = await service.history(row.id, row.tenantId); if (!current()) return;
    closeEditor();
    actionRemark.value = '';
    selected.value = draft; history.value = records; historyOpen.value = true;
  } catch { if (current()) message.error('获取历史版本失败'); }
}
async function restore(revision: number) {
  const target = selected.value; if (!target) return;
  const serial = generation; const selection = selectionRevision; const request = historyRequest;
  const current = () => serial === generation && selection === selectionRevision && request === historyRequest && historyOpen.value
    && selected.value?.id === target.id && selected.value.optimisticLock === target.optimisticLock
    && selected.value.definitionVersion === target.definitionVersion && permission.canCall(service, 'restore')
    && (!reportTenantView.value || selected.value.supportEvents?.includes('恢复历史'));
  if (!current()) return;
  try {
    await service.restore({ id: target.id, expectedLock: target.optimisticLock, expectedDefinitionVersion: target.definitionVersion, historyRevision: revision, tenantId: target.tenantId });
    if (!current()) return;
    historyOpen.value = false; selected.value = undefined; message.success('恢复成功'); await load();
  } catch { if (current()) message.error('恢复失败，请刷新后重试'); }
}
function confirmRestore(revision: number) {
  if (reportTenantView.value && !selected.value?.supportEvents?.includes('恢复历史')) return;
  const serial = generation; const selection = selectionRevision; const request = historyRequest; const id = selected.value?.id;
  Modal.confirm({ width: '26rem', title: '恢复并发布此版本？', content: '恢复后会生成新的发布版本，当前草稿保留。',
    onOk: () => { if (generation === serial && selection === selectionRevision && request === historyRequest && historyOpen.value && selected.value?.id === id) return restore(revision); } });
}
type DeleteTarget = { id: string; expectedLock: number; expectedDefinitionVersion: number; selectionRevision: number; tenantId?: null | string };
function hasDeletePermission() {
  return permission.canCall(service, 'delete');
}
function isDeleteTargetCurrent(target: DeleteTarget) {
  return target.selectionRevision === selectionRevision && selected.value?.id === target.id
    && (selected.value.tenantId || null) === (target.tenantId || null)
    && selected.value.optimisticLock === target.expectedLock && selected.value.definitionVersion === target.expectedDefinitionVersion
    && selected.value.supportEvents?.includes('删除') && hasDeletePermission();
}
async function deleteSelected(target: DeleteTarget, serial: number) {
  if (serial !== generation || deleting.value || !isDeleteTargetCurrent(target)) return;
  const operation = ++deleteSequence;
  deleting.value = true;
  try {
    await service.delete({ id: target.id, expectedLock: target.expectedLock, expectedDefinitionVersion: target.expectedDefinitionVersion,
      ...(target.tenantId ? { tenantId: target.tenantId } : {}) });
    if (serial !== generation || operation !== deleteSequence || !isDeleteTargetCurrent(target)) return;
    selected.value = undefined;
    await load();
    if (serial === generation && operation === deleteSequence) message.success('数据集已删除');
  } catch (error) {
    if (serial === generation && operation === deleteSequence && isDeleteTargetCurrent(target)) {
      if (getApiErrorMessage(error) === '共享数据集已被报表使用，不能删除')
        message.error('数据集已被报表使用，不能删除');
      else notifyApiErrorOnce(error);
    }
  } finally { if (operation === deleteSequence) deleting.value = false; }
}
function confirmDelete(draft: SharedDatasetDraft) {
  const target = { id: draft.id, expectedLock: draft.optimisticLock, expectedDefinitionVersion: draft.definitionVersion, tenantId: draft.tenantId, selectionRevision };
  if (deleting.value || !isDeleteTargetCurrent(target)) return;
  const serial = generation;
  const tenantName = target.tenantId && tenantNames.get(target.tenantId);
  const owner = target.tenantId ? (tenantName ? `${tenantName}（${target.tenantId}）` : target.tenantId) : '平台公共';
  closeDeleteDialog();
  const dialog = Modal.confirm({ width: '26rem', title: `删除数据集“${draft.name}”？`, cancelText: '取消',
    content: `${isPlatformUser(user.userInfo) ? `所属租户：${owner}。` : ''}定义版本：${target.expectedDefinitionVersion}。如果报表草稿、发布版本或历史仍引用此数据集，将无法删除。`,
    okText: '删除', okType: 'danger', onOk: () => deleteSelected(target, serial),
    afterClose: () => { if (deleteDialog === dialog) deleteDialog = undefined; } });
  deleteDialog = dialog;
}
// 关闭编辑器时废弃未完成的目录请求，避免旧能力污染下次打开。
function closeEditor() {
  editRequest += 1; editing.value = false; editDesign.value = undefined;
  editCatalog.value = { sources: [], conditionSources: [], relations: [] };
}
async function refreshViewCapability() {
  const serial = generation;
  siteTenantViewAvailable.value = false;
  try {
    const result = await service.siteTenantViewAvailable();
    if (serial !== generation) return;
    siteTenantViewAvailable.value = result === true;
    if (!siteTenantViewAvailable.value && reportTenantView.value) { scopeUnavailable.value = true; resetReportTenantView(); }
  } catch {
    if (serial === generation && reportTenantView.value) { scopeUnavailable.value = true; resetReportTenantView(); }
  }
}
onMounted(() => {
  void refreshViewCapability();
  void moduleFetchEnumOptions('com.levin.oak.base.entities.enums.SimpleFlowStatus')
    .then((options) => { statusOptions.value = options; }).catch(() => { statusOptions.value = []; });
});
function clearStaleState() {
  createdDatasetId = undefined;
  generation += 1; rows.value = []; totals.value = 0; selected.value = undefined; history.value = []; actionRemark.value = '';
  listSequence += 1; datasetTenants.clear(); tenantNames.clear();
  crudRevision.value += 1;
  editRequest += 1; deleteSequence += 1; deleting.value = false; loading.value = false;
  externalContextKey.value = `scope-${generation}`;
  editing.value = false; historyOpen.value = false; editDesign.value = undefined; page.value = 1;
  siteTenantViewAvailable.value = false;
}
onDeactivated(() => { inactive = true; if (reportTenantView.value) scopeUnavailable.value = true; clearStaleState(); });
onActivated(() => {
  if (!inactive) return;
  inactive = false; void load(); void refreshViewCapability();
});
watch(reportTenantView, (site) => { if (inactive && !site) scopeUnavailable.value = false; }, { flush: 'sync' });
watchReportAccessContext(() => {
  clearStaleState();
  if (!inactive) { void load(); void refreshViewCapability(); }
}, () => { scopeUnavailable.value = false; });
</script>

<template>
  <div>
  <section>
    <DynamicCrudPage :key="crudRevision" ref="crud" :config="crudConfig">
      <template #table-cell-name="cell">
        <span class="inline-flex items-center gap-2"><ReportDatabaseIcon :type="(cell as any).record.databaseType"/>{{(cell as any).value}}</span>
      </template>
    </DynamicCrudPage>
    <Modal width="32.5rem" :open="!!selected && !historyOpen && !editing" title="数据集流程" :footer="null" @cancel="selected = undefined">
      <template v-if="selected"><p>名称：{{ selected.name }}</p><p>审核状态：{{ statusLabel(selected.draftReviewStatus) }}</p><p>发布版本：{{ selected.publishedVersion ?? '暂无' }}</p>
        <div v-if="reportTenantView" aria-label="数据集配置摘要">
          <p>展示字段</p>
          <ul v-if="selected.definition?.fields?.length"><li v-for="(field, index) in selected.definition.fields" :key="field.fieldId || index">{{ field.title || field.name }} · {{ aggregationLabels[field.aggregation] || field.aggregation }}</li></ul>
          <p v-else>暂无展示字段</p>
          <p>筛选条件：{{ selected.definition?.filters?.length || 0 }} 条</p>
        </div>
        <Input.TextArea v-if="!reportTenantView" v-model:value="actionRemark" :maxlength="512" placeholder="操作说明（可选）" aria-label="操作说明" :rows="2" />
        <Button v-if="reportTenantView && selected.supportEvents?.includes('编辑') && permission.canCall(service, 'save')" @click="editDraft(selected)">编辑草稿</Button>
        <Space v-if="reportTenantView" wrap>
          <Button v-if="selected.supportEvents?.includes('提交审核') && permission.canCall(service, 'submit')" @click="run('submit', selected)">提交审核</Button>
          <Button v-if="selected.supportEvents?.includes('审核通过') && permission.canCall(service, 'approve')" type="primary" @click="confirmAction('approve', selected, '审核通过并发布？')">审核通过并发布</Button>
          <Button v-if="selected.supportEvents?.includes('审核拒绝') && permission.canCall(service, 'reject')" @click="confirmAction('reject', selected, '确认拒绝审核？')">审核拒绝</Button>
          <Button v-if="selected.supportEvents?.includes('下线') && permission.canCall(service, 'offline')" danger @click="confirmAction('offline', selected, '确认下线数据集？')">下线</Button>
          <Button v-if="selected.supportEvents?.includes('发布') && permission.canCall(service, 'online')" @click="confirmAction('online', selected, '确认重新上线数据集？')">重新上线</Button>
          <Button v-if="selected.supportEvents?.includes('查看历史') && permission.canCall(service, 'history')" @click="showHistory(selected)">历史版本</Button>
        </Space>
        <Button v-if="selected.supportEvents?.includes('删除') && hasDeletePermission()" danger :loading="deleting" @click="confirmDelete(selected)">删除数据集</Button>
        <Space v-if="!reportTenantView" wrap>
          <Button v-if="selected.supportEvents?.includes('编辑') && permission.canCall(service, 'save')" @click="editDraft(selected)">编辑草稿</Button>
          <Button v-if="selected.supportEvents?.includes('提交审核') && permission.canCall(service, 'submit')" @click="run('submit', selected)">提交审核</Button>
          <Button v-if="selected.supportEvents?.includes('审核通过') && permission.canCall(service, 'approve')" type="primary" @click="confirmAction('approve', selected, '审核通过并发布？')">审核通过并发布</Button>
          <Button v-if="selected.supportEvents?.includes('审核拒绝') && permission.canCall(service, 'reject')" @click="confirmAction('reject', selected, '确认拒绝审核？')">审核拒绝</Button>
          <Button v-if="selected.publishedOnline && permission.canCall(service, 'offline')" danger @click="confirmAction('offline', selected, '确认下线数据集？')">下线</Button>
          <Button v-if="selected.publishedOnline === false && selected.publishedVersion && permission.canCall(service, 'online')" @click="confirmAction('online', selected, '确认重新上线数据集？')">重新上线</Button>
        </Space>
      </template>
    </Modal>
    <Modal :open="editing" title="设计数据集" :width="designModalWidth('68.75rem')" :ok-button-props="{ disabled: externalMetadataLoading }" :ok-text="externalMetadataLoading ? '正在读取外部目录' : '保存草稿'" cancel-text="取消" @ok="saveDraft" @cancel="closeEditor">
      <p class="pb-3">数据集：{{ editName }}</p>
      <ReportDesignEditor v-if="editing && editDesign" ref="editor" v-model="editDesign" :catalog="editCatalog" dataset-only @external-loading="externalMetadataLoading = $event"
        :external-context-key="externalContextKey" :external-source-provider="reportTenantView ? undefined : updateExternalProvider"
        :allow-external-data-sources="canUseExternal" :external-database-types="externalDatabaseTypes"
        :allow-create-data-source="!reportTenantView && permission.canCall(reportDataSourceService, 'create')" />
    </Modal>
    <Modal width="32.5rem" :open="historyOpen" title="发布历史" :footer="null" @cancel="historyOpen = false; selected = undefined">
      <div v-for="item in history" :key="item.revision" class="flex items-center justify-between py-2"><span>版本 {{ item.revision }} · {{ item.recordedAt || '历史基线' }}</span><Button v-if="(!reportTenantView || selected?.supportEvents?.includes('恢复历史')) && permission.canCall(service, 'restore')" size="small" @click="confirmRestore(item.revision)">恢复并发布</Button></div>
      <p v-if="!history.length">暂无历史版本</p>
    </Modal>
  </section>
  </div>
</template>
