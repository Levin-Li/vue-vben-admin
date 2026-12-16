import type { DetailDisplayEntry } from '@levin/admin-framework/framework-commons/shared/detail-display';
import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';

import type { SettlementRecord } from '../../api/settlement-order-service';
import type { SettlementActionMethod } from './actions';

import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';

import { settlementOrderService } from '../../api/settlement-order-service';
import {
  buildEnumOptionsLoader,
  buildModuleOptionsLoader,
  legalSubjectOptionsLoader,
  tenantOptionsLoader,
  withModuleCrudConfig,
} from '../api-module';
import { loadReferenceCandidates } from '../reference-candidate-options';
import {
  canRunSettlementAction,
  positiveMoney,
  settlementActions,
} from './actions';

export const pageMeta = {
  name: 'SettlementOrder',
  title: '结算单',
  description: '维护合作关系结算、分笔打款及授权财务资料。',
} as const;
// 财务资料权限与其它动作同样从 API 方法注解读取。
export const settlementFinancialPermission = buildApiMethodPermissions(
  settlementOrderService,
  'readFinancialDetails',
);
// 各子类型独立授权；没有某类列表权限时仍保留其他已授权候选。
const targetLoaders = (
  [
    ['/Customer/list', '客户'],
    ['/SupplierPartner/list', '供应商'],
    ['/ChannelPartner/list', '渠道'],
  ] as const
).map(([path, label]) => ({
  label,
  load: buildModuleOptionsLoader(
    path,
    'name',
    'id',
    { pageIndex: 1, pageSize: 50 },
    'containsName',
  ),
}));

async function partnerOptions(keyword?: string) {
  const results = await Promise.allSettled(
    targetLoaders.map(({ load }) => load(keyword)),
  );
  const options = results.flatMap((result, index) => {
    const loader = targetLoaders[index];
    return result.status === 'fulfilled' && loader
      ? result.value.map((option) => ({
          ...option,
          label: `${loader.label} · ${option.label}`,
        }))
      : [];
  });
  if (results.every((result) => result.status === 'rejected'))
    throw new Error('结算目标加载失败');
  return options;
}

// 平台跨租户候选由受控接口按已授权组织和目标租户限定。
async function loadTenantEntityOptions(
  tenantId: string,
  keyword: string | undefined,
  path: string,
  _label: string,
  _search: string,
) {
  const result = await loadReferenceCandidates(
    path === '/Partner/list' ? 'partners' : 'legalSubjects',
    tenantId,
    keyword,
  );
  return result.items.map((item) => ({ label: item.name, value: item.id }));
}

const financialContentFields = [
  { key: 'payeeBankAccount', label: '收款账户' },
  { key: 'payerInvoiceInfo', label: '付款方开票资料' },
  { key: 'invoiceDocuments', label: '发票单据' },
  { key: 'paymentDocuments', label: '付款单据' },
  { key: 'settlementContent', label: '结算业务内容' },
] as const;

// 财务详情只承载专用接口实际返回的字段组，未知或未授权组不生成展示项。
export function buildSettlementFinancialEntries(
  record?: SettlementRecord,
): DetailDisplayEntry[] {
  return financialContentFields
    .filter((group) => {
      const value = record?.[group.key];
      return value !== null && value !== undefined;
    })
    .map((group) => ({
      key: group.key,
      kind: 'json',
      label: group.label,
      value: record?.[group.key],
      field: { key: group.key, label: group.label, type: 'json' },
    }));
}

// 只提交保存 DTO 的字段；金额、时间及内容按有效参与字段校验，不恢复被排除项。
export function validateSettlementSave(
  values: Record<string, any>,
  editing: null | Record<string, any>,
) {
  // 旧管理组织字段不属于多方结算契约；编辑时交易身份与参与归属由原记录保持。
  const { orgId: _orgId, ...submitted } = values;
  values = submitted;
  if (editing) {
    const {
      partnerId: _partnerId,
      payerLegalSubjectId: _payerLegalSubjectId,
      payeeLegalSubjectId: _payeeLegalSubjectId,
      payeeOrgId: _payeeOrgId,
      payeeUserId: _payeeUserId,
      businessOrgId: _businessOrgId,
      businessUserId: _businessUserId,
      financeOrgId: _financeOrgId,
      financeUserId: _financeUserId,
      ...editable
    } = values;
    values = editable;
  } else if (
    values.payerLegalSubjectId &&
    values.payeeLegalSubjectId &&
    values.payerLegalSubjectId === values.payeeLegalSubjectId
  ) {
    throw new Error('付款主体与收款主体不能相同');
  }
  if ('settlementAmount' in values) {
    const error = positiveMoney(values.settlementAmount);
    if (error) throw new Error(error);
    if (
      editing &&
      String(values.settlementAmount) !== String(editing.settlementAmount)
    )
      throw new Error('金额调整请使用协商调整金额操作');
  }
  if (
    values.startTime &&
    values.endTime &&
    new Date(values.endTime).getTime() <= new Date(values.startTime).getTime()
  )
    throw new Error('结算结束时间必须晚于开始时间');
  if ('settlementContent' in values) {
    const content =
      typeof values.settlementContent === 'string'
        ? JSON.parse(values.settlementContent)
        : values.settlementContent;
    if (
      !content ||
      Array.isArray(content) ||
      typeof content !== 'object' ||
      Object.keys(content).length === 0
    )
      throw new Error('结算内容必须为非空 JSON 对象');
    values = { ...values, settlementContent: content };
  }
  return values;
}

export function buildSettlementPageConfig(
  openAction: (
    method: SettlementActionMethod,
    record: SettlementRecord,
  ) => Promise<unknown>,
  openFinancial: (record: SettlementRecord) => Promise<unknown>,
): CrudPageConfig {
  return withModuleCrudConfig({
    apiBase: '/SettlementOrder',
    apiService: settlementOrderService,
    listPath: '/SettlementOrder/listByRoles',
    detailPath: '/SettlementOrder/retrieve',
    domainObject: true,
    title: '结算单',
    allowDelete: false,
    editVisibleOn: "status == 'PendingConfirmation'",
    createPath: '/SettlementOrder/saveSettlementOrder',
    updatePath: '/SettlementOrder/updateSettlementOrder',
    defaultFormValues: { currencyCode: 'CNY' },
    modalWidth: '67.5rem',
    // 财务资料由专用财务详情操作展示。
    detailExtraFields: [
      { visibleForPlatformUser: true, key: 'tenantName', label: '租户名称', detail: false },
      {
        key: 'confidentialLevel',
        label: '机密等级',
        layoutGroup: 'identity',
        layoutOrder: 50,
        layoutGroupTitle: '合作关系与结算主体',
      },
      { key: 'partner', label: '结算目标', detail: false },
      { key: 'payerLegalSubject', label: '付款方法律主体', detail: false },
      { key: 'payeeLegalSubject', label: '收款方法律主体', detail: false },
      { key: 'payeeOrg', label: '收款方组织', detail: false },
      { key: 'payeeUser', label: '收款方对接人', detail: false },
      { key: 'businessOrg', label: '商务组织', detail: false },
      { key: 'businessUser', label: '商务人员', detail: false },
      { key: 'financeOrg', label: '财务组织', detail: false },
      { key: 'financeUser', label: '财务人员', detail: false },
      { key: 'actionLog', label: '流程日志', detail: false },
      {
        key: 'supportEventsByCurrentStatus',
        label: '当前状态可执行动作',
        detail: false,
      },
      { key: 'domainId', label: '领域标识' },
      { key: 'creator', label: '创建者' },
      {
        key: 'createTime',
        label: '创建时间',
        type: 'datetime',
        layoutOrder: 1000,
      },
      {
        key: 'lastUpdateTime',
        label: '更新时间',
        type: 'datetime',
        layoutOrder: 1010,
      },
      { key: 'orderCode', label: '排序代码' },
      { key: 'enable', label: '是否启用' },
      { key: 'editable', label: '是否可编辑' },
      { key: 'remark', label: '备注' },
      { key: 'optimisticLock', label: '乐观锁版本号', detail: false },
      { key: 'payeeBankAccount', label: '收款账户快照', detail: false },
      { key: 'payerInvoiceInfo', label: '付款方开票资料快照', detail: false },
      { key: 'invoiceDocuments', label: '发票单据', detail: false },
      { key: 'paymentDocuments', label: '付款单据', detail: false },
    ],
    fields: [
      {
        key: 'id',
        label: '结算单ID',
        form: false,
        search: true,
        table: true,
        width: 180,
      },
      {
        key: 'tenantId',
        label: '归属租户',
        disabledOnEdit: true,
        type: 'select',
        loadOptions: tenantOptionsLoader,
        visibleForPlatformUser: true,
        search: true,
        layoutGroup: 'identity',
        layoutGroupTitle: '合作关系与结算主体',
        layoutOrder: 5,
      },
      // 租户列沿用公共租户名称回显。
      {
        key: '__tenant',
        detail: false,
        label: '归属租户',
        form: false,
        table: true,
        type: 'tenant',
        visibleForPlatformUser: true,
        width: 180,
      },
      {
        key: 'partnerId',
        tenantDependent: true,
        tenantLoadOptions: (tenantId, keyword) =>
          loadTenantEntityOptions(
            tenantId,
            keyword,
            '/Partner/list',
            'name',
            'containsName',
          ),
        label: '结算目标',
        type: 'select',
        loadOptions: partnerOptions,
        remoteSearch: true,
        required: true,
        disabledOnEdit: true,
        omitOnEdit: true,
        search: true,
        table: true,
        layoutGroup: 'identity',
        layoutOrder: 10,
      },
      {
        key: 'payerLegalSubjectId',
        tenantDependent: true,
        tenantLoadOptions: (tenantId, keyword) =>
          loadTenantEntityOptions(
            tenantId,
            keyword,
            '/LegalSubject/list',
            'subjectName',
            'containsSubjectName',
          ),
        label: '付款主体',
        type: 'select',
        loadOptions: legalSubjectOptionsLoader,
        remoteSearch: true,
        required: true,
        disabledOnEdit: true,
        omitOnEdit: true,
        search: true,
        table: true,
        width: 200,
        layoutGroup: 'identity',
        layoutOrder: 20,
      },
      {
        key: 'payeeLegalSubjectId',
        tenantDependent: true,
        tenantLoadOptions: (tenantId, keyword) =>
          loadTenantEntityOptions(
            tenantId,
            keyword,
            '/LegalSubject/list',
            'subjectName',
            'containsSubjectName',
          ),
        label: '收款主体',
        type: 'select',
        loadOptions: legalSubjectOptionsLoader,
        remoteSearch: true,
        required: true,
        disabledOnEdit: true,
        omitOnEdit: true,
        search: true,
        table: true,
        width: 200,
        layoutGroup: 'identity',
        layoutOrder: 30,
      },
      // 商务和财务属于我方；负责人候选不按同方组织过滤。
      {
        key: 'businessOrgId',
        label: '商务组织',
        type: 'org-tree-select',
        required: true,
        disabledOnEdit: true,
        omitOnEdit: true,
        search: true,
        table: true,
        tableValue: (record) =>
          record.businessOrg?.name || record.businessOrgId,
        width: 180,
        layoutGroup: 'participants',
        layoutGroupTitle: '我方商务与财务',
        layoutOrder: 10,
      },
      {
        key: 'businessUserId',
        label: '商务人员',
        tableValue: (record: Record<string, any>) =>
          record.businessUser?.name || '',
        type: 'user-tree-select',
        disabledOnEdit: true,
        omitOnEdit: true,
        search: true,
        table: true,
        width: 160,
        layoutGroup: 'participants',
        layoutOrder: 20,
      },
      {
        key: 'financeOrgId',
        label: '财务组织',
        type: 'org-tree-select',
        required: true,
        disabledOnEdit: true,
        omitOnEdit: true,
        search: true,
        table: true,
        tableValue: (record) => record.financeOrg?.name || record.financeOrgId,
        width: 180,
        layoutGroup: 'participants',
        layoutOrder: 30,
      },
      {
        key: 'financeUserId',
        label: '财务人员',
        tableValue: (record: Record<string, any>) =>
          record.financeUser?.name || '',
        type: 'user-tree-select',
        disabledOnEdit: true,
        omitOnEdit: true,
        search: true,
        table: true,
        width: 160,
        layoutGroup: 'participants',
        layoutOrder: 40,
      },
      // 收款方组织及对接人独立于我方商务、财务归属。
      {
        key: 'payeeOrgId',
        label: '收款方组织',
        type: 'org-tree-select',
        required: true,
        disabledOnEdit: true,
        omitOnEdit: true,
        search: true,
        table: true,
        tableValue: (record) => record.payeeOrg?.name || record.payeeOrgId,
        width: 180,
        layoutGroup: 'payee',
        layoutGroupTitle: '收款方对接',
        layoutOrder: 10,
      },
      {
        key: 'payeeUserId',
        label: '收款方对接人',
        tableValue: (record: Record<string, any>) =>
          record.payeeUser?.name || '',
        type: 'user-tree-select',
        disabledOnEdit: true,
        omitOnEdit: true,
        search: true,
        table: true,
        width: 160,
        layoutGroup: 'payee',
        layoutOrder: 20,
      },
      {
        key: 'startTime',
        label: '结算开始时间',
        type: 'datetime',
        required: true,
        table: true,
        layoutGroup: 'settlement',
        layoutGroupTitle: '结算信息',
        layoutOrder: 10,
      },
      {
        key: 'endTime',
        label: '结算结束时间',
        type: 'datetime',
        required: true,
        table: true,
        help: '结算范围包含开始时刻，不包含结束时刻。',
        layoutGroup: 'settlement',
        layoutOrder: 20,
      },
      {
        key: 'gteStartTime',
        label: '结算开始时间开始',
        type: 'datetime',
        form: false,
        search: true,
      },
      {
        key: 'lteStartTime',
        label: '结算开始时间结束',
        type: 'datetime',
        form: false,
        search: true,
      },
      {
        key: 'gteEndTime',
        label: '结算结束时间开始',
        type: 'datetime',
        form: false,
        search: true,
      },
      {
        key: 'lteEndTime',
        label: '结算结束时间结束',
        type: 'datetime',
        form: false,
        search: true,
      },
      {
        key: 'settlementAmount',
        label: '当前结算金额',
        required: true,
        disabledOnEdit: true,
        table: true,
        validator: positiveMoney,
        layoutGroup: 'settlement',
        layoutOrder: 30,
      },
      {
        key: 'currencyCode',
        label: '币种',
        maxLength: 3,
        table: true,
        search: true,
        disabledOnEdit: true,
        validator: (value) =>
          value && !/^[A-Z]{3}$/.test(value)
            ? '请输入三个大写字母的币种代码'
            : undefined,
        layoutGroup: 'settlement',
        layoutOrder: 40,
      },
      // 动态结算业务内容没有固定 Schema，按完整 JSON 对象编辑，禁止当作查询或列表字段。
      {
        key: 'settlementContent',
        label: '结算内容',
        type: 'json',
        jsonSchemaEditor: true,
        jsonSchemaMode: 'popup',
        required: true,
        complexValue: true,
        fullRow: true,
        table: false,
        export: false,
        detail: false,
        layoutGroup: 'content',
        layoutGroupTitle: '结算业务内容',
        layoutOrder: 10,
      },
      {
        key: 'initialSettlementAmount',
        label: '原始结算金额',
        form: false,
        table: true,
      },
      { key: 'paidAmount', label: '已打款金额', form: false, table: true },
      {
        key: 'status',
        label: '结算状态',
        form: false,
        table: true,
        type: 'select',
        loadOptions: buildEnumOptionsLoader(
          'com.levin.oak.base.entities.enums.SettlementStatus',
        ),
        layoutGroup: 'identity',
        layoutOrder: 45,
        layoutGroupTitle: '合作关系与结算主体',
      },
      {
        key: 'inStatus',
        label: '结算状态',
        form: false,
        search: true,
        type: 'select',
        multiple: true,
        loadOptions: buildEnumOptionsLoader(
          'com.levin.oak.base.entities.enums.SettlementStatus',
        ),
      },
    ],
    transformSubmit: validateSettlementSave,
    rowActions: [
      ...settlementActions.map((action) => ({
        label: action.label,
        displayKey: action.method,
        confirmText: 'None',
        flowFormFields:
          action.method === 'adjustAmount' ? undefined : ['remark'],
        successMessage: false as const,
        permission: buildApiMethodPermissions(
          settlementOrderService,
          action.method,
        ),
        visible: (record: Record<string, any>) =>
          canRunSettlementAction(action.method, record as SettlementRecord),
        handler: (record: SettlementRecord) =>
          openAction(action.method, record),
      })),
      {
        label: '查看结算资料',
        displayKey: 'readFinancialDetails',
        confirmText: 'None',
        permission: settlementFinancialPermission,
        successMessage: false,
        reloadAfterAction: false,
        handler: openFinancial,
      },
    ],
  });
}

// 路由查询设置可以读取静态字段定义，不在模块初始化时发起业务请求。
export const settlementOrderPageCrudConfig = buildSettlementPageConfig(
  async () => undefined,
  async () => undefined,
);
