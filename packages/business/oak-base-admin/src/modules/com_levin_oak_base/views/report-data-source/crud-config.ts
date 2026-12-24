import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import type { CrudApiService, CrudFieldConfig, CrudPageConfig, CrudRowAction } from '@levin/admin-framework/framework-commons/shared/types';
import { fixedCrudDataAttrTargets } from '../../api/standard-crud-data-attr-targets';
import { OAK_BASE_API_MODULE } from '../../api/_module';
import { tenantOptionsLoader } from '../api-module';
import { reportDataSourceService as service } from '../../api/report-data-source-service';
import type { ReportDatabaseType, ReportDataSourceItem, ReportDataSourceSave } from '../../api/report-data-source-service';

// 本期仅支持 PostgreSQL；其他类型保留在响应模型中用于展示已有记录。
const databaseTypes: ReportDatabaseType[] = ['PostgreSQL'];
const labels: Record<ReportDatabaseType, string> = { PostgreSQL: 'PostgreSQL', MySQL: 'MySQL', MariaDB: 'MariaDB', Oracle: 'Oracle', SQLServer: 'SQL Server', Dameng: '达梦', Kingbase: '人大金仓', ClickHouse: 'ClickHouse', H2: 'H2' };
// 搜索也要覆盖历史类型；这里只影响筛选，不开放其创建或连接。
const searchableDatabaseTypes = Object.keys(labels) as ReportDatabaseType[];
function requestData(data: Record<string, any>): ReportDataSourceSave {
  const result: Record<string, unknown> = {};
  // 公共表单已完成权限与展示裁剪；适配器不得重新补回被排除的字段。
  for (const key of ['id', 'optimisticLock', 'name', 'databaseType', 'host', 'port', 'maxPoolSize', 'databaseName',
    'schemaName', 'username', 'password', 'connectionProperties', 'tenantId', 'orgId', 'enable', 'remark']) {
    if (Object.hasOwn(data, key) && data[key] !== undefined) result[key] = key === 'orgId' && data[key] === '' ? null : data[key];
  }
  return result as unknown as ReportDataSourceSave;
}

/** 字段组撤销后必填连接字段可能被裁剪，不能将不完整表单误报为成功。 */
function requireConnection(value: Pick<ReportDataSourceSave, 'databaseType' | 'host' | 'port' | 'databaseName'>) {
  if (value.databaseType && !databaseTypes.includes(value.databaseType)) throw new Error('当前仅支持 PostgreSQL 数据源');
  if (!value.databaseType || typeof value.host !== 'string' || !value.host.trim()
      || !Number.isInteger(value.port) || value.port! < 1 || value.port! > 65535
      || typeof value.databaseName !== 'string' || !value.databaseName.trim())
    throw new Error('连接配置不完整或无权访问，请检查字段权限和必填项');
}

/** 管理页及数据集快捷入口共用字段、校验、创建接口和属性权限目标。 */
export function dataSourceCrudConfig(options: {
  allowedTypes?: ReportDatabaseType[];
  quick?: boolean;
  afterCreate?: (id: string, form: Record<string, any>) => void;
  onListStart?: () => number;
  onListLoaded?: (records: ReportDataSourceItem[], revision: number) => void;
  deleteAction?: CrudRowAction;
  connectionAction?: CrudRowAction;
  modelActions?: CrudRowAction[];
} = {}): CrudPageConfig {
  const postgresAllowed = !options.allowedTypes || options.allowedTypes.includes('PostgreSQL');
  let listSequence = 0;
  let tenantById = new Map<string, string>();
  const tenantNames = new Map<string, string>();
  const loadTenantOptions: typeof tenantOptionsLoader = async (keyword) => {
    const options = await tenantOptionsLoader(keyword);
    for (const option of options) {
      if (option.value != null && option.label != null)
        tenantNames.set(String(option.value), String(option.label));
    }
    return options;
  };
  const adapter: CrudApiService = {
    async list(params, optionsForList) {
      if (options.quick) return { items: [], pageIndex: 1, pageSize: 10, totals: 0 };
      const pageIndex = Number(params?.pageIndex || 1), pageSize = Number(params?.pageSize || 10);
      if (!Number.isInteger(pageIndex) || pageIndex < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 2000)
        throw new Error('数据源分页参数无效');
      const normalList = optionsForList?.purpose !== 'export';
      const revision = normalList ? (options.onListStart?.() ?? 0) : 0;
      const sequence = normalList ? ++listSequence : listSequence;
      if (normalList) tenantById = new Map();
      const query: Record<string, unknown> = {};
      for (const key of ['tenantId', 'orgIdList', 'id', 'idList', 'name', 'databaseType', 'inDatabaseType',
        'notInDatabaseType', 'host', 'port', 'maxPoolSize', 'databaseName', 'schemaName', 'username', 'creator',
        'betweenCreateTime', 'gteCreateTime', 'lteCreateTime', 'betweenLastUpdateTime', 'gteLastUpdateTime',
        'lteLastUpdateTime', 'orderCode', 'enable', 'editable', 'remark', 'optimisticLock']) {
        const value = params?.[key];
        if (value !== undefined && value !== null && value !== '' && (!Array.isArray(value) || value.length)) query[key] = value;
      }
      if (params?.orderBy) query.orderBy = params.orderBy;
      if (params?.orderDir) query.orderDir = params.orderDir;
      const offset = (pageIndex - 1) * pageSize;
      const chunkSize = pageSize <= 200 ? pageSize : 200;
      let cursor = pageSize <= 200 ? pageIndex : Math.floor(offset / chunkSize) + 1;
      let skip = pageSize <= 200 ? 0 : offset % chunkSize;
      let totals: number | undefined;
      const collected: ReportDataSourceItem[] = [];
      const seen = new Set<string>();
      while (collected.length < pageSize) {
        const result = await (optionsForList?.headers ? service.list({ ...query, pageIndex: cursor, pageSize: chunkSize }, optionsForList.headers) : service.list({ ...query, pageIndex: cursor, pageSize: chunkSize }));
        if (!Array.isArray(result?.items) || !Number.isSafeInteger(result.totals) || result.totals < 0
            || (totals !== undefined && totals !== result.totals)) throw new Error('数据源分页结果无效');
        totals = result.totals;
        const selected = result.items.slice(skip, skip + pageSize - collected.length);
        for (const item of selected) {
          if (!item.id || seen.has(item.id)) throw new Error('数据源分页结果无效');
          seen.add(item.id);
        }
        collected.push(...selected);
        if (result.items.length < chunkSize && (cursor - 1) * chunkSize + result.items.length < totals)
          throw new Error('数据源分页结果无效');
        if (result.items.length < chunkSize || cursor * chunkSize >= totals) break;
        cursor += 1; skip = 0;
      }
      const records = collected.map((item) => ({
        ...item, ...(item.tenantId && tenantNames.has(item.tenantId) ? { tenantName: tenantNames.get(item.tenantId) } : {}),
      }));
      if (normalList && sequence === listSequence) {
        tenantById = new Map(records.filter((item) => item.tenantId).map((item) => [item.id, item.tenantId!]));
        options.onListLoaded?.(records, revision);
      }
      return { items: records, pageIndex, pageSize, totals: totals ?? 0 };
    },
    listForExport(params, options) { return adapter.list!(params, { ...options, purpose: 'export' }); },
    async retrieve(params) {
      const id = String(params?.id ?? '');
      return service.retrieve(id, tenantById.get(id));
    },
    async create(data) {
      const { id: _id, ...value } = requestData(data || {});
      if (options.allowedTypes && value.databaseType && !options.allowedTypes.includes(value.databaseType)) throw new Error('当前数据库类型不可用于数据集');
      requireConnection(value);
      return service.create(value);
    },
    async update(data) {
      const value = requestData(data || {});
      // 公共 CRUD 启用开关只提交状态、标识和版本，不读取或补回连接配置。
      if (typeof value.enable === 'boolean' && Object.keys(value).every((key) => ['id', 'optimisticLock', 'tenantId', 'enable'].includes(key))) {
        if (!value.id || !Number.isInteger(value.optimisticLock) || value.optimisticLock! < 0)
          throw new Error('数据源状态更新缺少标识或版本');
        return service.update(value);
      }
      requireConnection(value);
      return service.update(value);
    },
  };
  return {
    apiModuleBase: OAK_BASE_API_MODULE, apiBase: '/ReportDataSource', apiService: adapter, tenantObject: true,
    dataAttrTargets: fixedCrudDataAttrTargets(service, { list: { method: 'GET', path: 'list' }, retrieve: { method: 'GET', path: 'retrieve' }, create: { method: 'POST', path: 'create' }, update: { method: 'POST', path: 'update' } }),
    queryPermission: buildApiMethodPermissions(service, 'list'), createPermission: buildApiMethodPermissions(service, 'create'), editPermission: buildApiMethodPermissions(service, 'update'),
    detailPermission: buildApiMethodPermissions(service, 'retrieve'),
    allowCreate: true, allowEdit: true, allowDelete: false, allowRetrieve: true,
    // 所属租户和默认组织可为空，但新增时需要与必填连接字段一起优先展示。
    briefFields: { create: ['tenantId', 'orgId', 'username', 'password'] },
    ...(!options.quick ? { defaultVisibleActionCount: 4, followCreatedTenant: true, rowActions: [options.deleteAction, options.connectionAction, ...(options.modelActions ?? [])]
      .filter((action): action is CrudRowAction => !!action) } : {}),
    editVisibleOn: 'systemDefault != true', recordKey: 'id', title: '数据源管理',
    description: '管理本系统数据源和外部数据库连接。', defaultQuery: { pageIndex: 1, pageSize: 10 },
    ...(options.afterCreate ? { afterSave: async ({ created, id, formState }) => { if (created && id) options.afterCreate?.(id, formState); return undefined; } } : {}),
    fields: [
      // 生成标识（含集合）用于内部定位，连接池容量用于运行配置，均不作为普通查询条件。
      // 创建者、排序代码、可编辑和备注为继承基础字段，不作为来源检索条件；启用状态的业务例外见字段配置。
      { key: 'id', label: '数据源标识', form: false, table: false },
      { key: 'tenantId', label: '所属租户', type: 'select', disabledOnEdit: true, table: false, search: true,
        searchOrder: -200, loadOptions: loadTenantOptions, remoteSearch: true, visibleForPlatformUser: true },
      { key: '__tenant', label: '所属租户', type: 'tenant', form: false, detail: false, table: true, fixed: 'left', width: 180,
        tableValue: (record) => record.tenantId, visibleForPlatformUser: true },
      { key: 'orgId', label: '所属组织', type: 'org-tree-select', disabledOnEdit: true, table: true, fixed: 'left', width: 150, tenantDependent: true },
      { key: 'orgIdList', label: '所属组织', type: 'org-tree-select', form: false, table: false, detail: false,
        search: true, searchOrder: -190, multiple: true, tenantDependent: true, orgCheckStrictly: true } as CrudFieldConfig & { orgCheckStrictly: boolean },
      { key: 'name', label: '数据源名称', required: true, maxLength: 128, search: true, searchOrder: -100, table: true },
      { key: 'databaseType', label: '数据库类型', type: 'select', required: true, table: true,
        ...(postgresAllowed ? { defaultValue: 'PostgreSQL' as const } : {}),
        options: databaseTypes.filter((value) => !options.allowedTypes || options.allowedTypes.includes(value)).map((value) => ({ label: labels[value], value })) },
      { key: 'inDatabaseType', label: '数据库类型', type: 'select', multiple: true, form: false, table: false, detail: false, search: true,
        options: searchableDatabaseTypes.map((value) => ({ label: labels[value], value })) },
      { key: 'notInDatabaseType', label: '数据库类型（排除）', type: 'select', multiple: true, form: false, table: false, detail: false,
        options: databaseTypes.map((value) => ({ label: labels[value], value })) },
      { key: 'host', label: '主机', required: true, maxLength: 253, search: true, table: true,
        validator: (value) => typeof value === 'string' && /^[A-Za-z0-9.-]{1,253}$/.test(value) ? undefined : '请输入有效的主机名或 IPv4 地址' },
      { key: 'port', label: '端口', type: 'number', required: true, table: true, search: true, numberGrouping: false,
        ...(postgresAllowed ? { defaultValue: 5432 } : {}),
        validator: (value) => Number.isInteger(value) && value >= 1 && value <= 65535 ? undefined : '请输入 1 至 65535 的整数' },
      { key: 'maxPoolSize', label: '连接池最大连接数', type: 'number', required: true, defaultValue: 10, table: false,
        validator: (value) => Number.isInteger(value) && value >= 1 && value <= 100 ? undefined : '请输入 1 至 100 的整数' },
      { key: 'databaseName', label: '数据库名称', required: true, maxLength: 128, search: true, table: true },
      { key: 'schemaName', label: '默认模式', maxLength: 128, table: false, search: true },
      { key: 'username', label: '用户名', maxLength: 255, table: false, search: true },
      // 连接状态标识不作详情展示，也不能作为密码写回。
      { key: 'passwordConfigured', label: '已配置密码', form: false, table: false, detail: false },
      { key: 'password', label: '密码', type: 'password', table: false, detail: false,
        placeholder: '数据库密码，编辑时留空保留原值' },
      { key: 'connectionProperties', label: '扩展连接参数', type: 'json', table: false },
      // 启用状态决定来源能否使用，是数据源管理的业务筛选条件。
      { key: 'lastSyncStatus', label: '同步状态', form: false, table: true, width: 110, type: 'select',
        options: [{ label:'待同步', value:'PENDING' }, { label:'同步中', value:'RUNNING' },
          { label:'已同步', value:'SUCCESS' }, { label:'同步失败', value:'FAILED' }],
        tableValue: (row) => row.systemDefault ? null : row.lastSyncStatus ?? 'PENDING' },
      { key: 'lastSyncTime', label: '最后同步时间', type: 'datetime', form: false, table: true, width: 178 },
      { key: 'lastSyncError', label: '同步失败原因', form: false, table: true, width: 208 },
      { key: 'enable', label: '启用', type: 'switch', defaultValue: true, table: true, search: true, placeholder: '请选择启用状态' },
      { key: 'remark', label: '备注', maxLength: 1024, table: false },
      { key: 'creator', label: '创建者', type: 'user-tree-select', form: false, table: false, detail: false },
      { key: 'gteCreateTime', label: '创建时间起', type: 'datetime', form: false, table: false, detail: false, search: true, rangeQueryKey: 'betweenCreateTime' },
      { key: 'lteCreateTime', label: '创建时间止', type: 'datetime', form: false, table: false, detail: false, search: true, rangeQueryKey: 'betweenCreateTime' },
      { key: 'gteLastUpdateTime', label: '更新时间起', type: 'datetime', form: false, table: false, detail: false, search: true, rangeQueryKey: 'betweenLastUpdateTime' },
      { key: 'lteLastUpdateTime', label: '更新时间止', type: 'datetime', form: false, table: false, detail: false, search: true, rangeQueryKey: 'betweenLastUpdateTime' },
      { key: 'orderCode', label: '排序代码', type: 'number', form: false, table: false, detail: false },
      // 该字段只用于展示和操作判断，当前受控保存接口不允许修改它。
      { key: 'editable', label: '是否可编辑', type: 'switch', formVisibleWhen: () => false, detail: false },
      { key: 'optimisticLock', label: '版本', type: 'number', form: false, table: false, detail: false },
      { key: 'systemDefault', label: '系统默认', form: false, table: false, detail: false },
      { key: 'deleteCandidate', label: '可删除', form: false, table: false, detail: false },
    ],
  };
}
