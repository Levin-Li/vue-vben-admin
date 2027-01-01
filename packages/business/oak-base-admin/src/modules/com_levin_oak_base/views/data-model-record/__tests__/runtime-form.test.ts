/* eslint-disable @typescript-eslint/no-non-null-assertion -- 固定测试契约明确提供被调用的接口与断言索引，缺失会使测试失败。 */
import type {
  DataModelDefinition,
  DataModelFormContext,
  DataModelOperationCode,
  DataModelOperationParameter,
} from '../../../api/data-model-service';

import {
  assertDataAttrInput,
  fieldAllowed,
  validatePolicy,
} from '@levin/admin-framework/framework-commons/data-attr-policy';
import { evaluateCrudVisibleOn } from '@levin/admin-framework/framework-commons/shared/crud-visible-on';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createDynamicCrudAdapter } from '../standard-crud-adapter';

const notified = vi.hoisted(() => new WeakSet<object>());
vi.mock('@levin/admin-framework/framework-commons/app/api', () => ({
  isApiErrorNotified: (failure: object) => notified.has(failure),
}));
const service = vi.hoisted(() => ({
  queryRecords: vi.fn(),
  formContext: vi.fn(),
  createRecord: vi.fn(),
  editRecord: vi.fn(),
  updateRecord: vi.fn(),
  record: vi.fn(),
  setEnabled: vi.fn(),
  deleteRecord: vi.fn(),
  executeOperation: vi.fn(),
}));
vi.mock('../../../api/data-model-service', () => ({
  dataModelService: service,
}));
vi.mock('../../domain-data-dynamic-model/model-metadata', () => ({
  modelMetadataCache: {
    read: (_context: string, _key: string, loader: () => Promise<unknown>) =>
      loader(),
  },
}));

const field = (
  name: string,
  type = 'STRING',
  source = 'BUSINESS',
): DataModelOperationParameter => ({
  name,
  title: name,
  type,
  source,
  nullable: false,
});
function model(
  codes: DataModelOperationCode[] = [
    'QUERY',
    'CREATE',
    'EDIT',
    'DETAIL',
    'DELETE',
    'SET_ENABLED',
  ],
): DataModelDefinition {
  const business = [
    field('occurredAt', 'DATETIME'),
    field('amount', 'MONEY'),
    field('metadata', 'JSON'),
    field('name'),
  ];
  return {
    key: 'demo',
    name: 'demo',
    title: '示例',
    namingVersion: 2,
    fields: business.map((item) => ({
      ...item,
      key: item.name.toLowerCase(),
      type: item.type as 'STRING',
      nullable: false,
      defaultValue:
        item.name === 'amount'
          ? '123456789012345678901234567890.12'
          : undefined,
    })),
    systemFields: [
      'id',
      'optimisticLock',
      'enable',
      'editable',
      'tenantId',
      'orgId',
      'ownerId',
      'domainId',
    ].map((name) => ({
      key: `RECORD_SYSTEM.${name}`,
      name,
      title: name,
      type: 'STRING',
      nullable: true,
      source: 'RECORD_SYSTEM',
    })),
    operations: codes.map((code) => ({
      code,
      title: code,
      path: code,
      method: 'POST',
      permissionExpr: `permission:${code}`,
      authorized: true,
      available: true,
      enabled: true,
      requestParams: business,
      responseParams: business,
      standardAction: code.startsWith('CUSTOM_') ? undefined : code,
      target: code.startsWith('CUSTOM_') ? 'OBJECT' : 'RECORD',
      executionType: code.startsWith('CUSTOM_') ? 'CREATE_RECORD' : 'STANDARD',
    })),
    operationFields: {
      LIST: ['id', 'optimisticLock', 'editable', 'name', 'amount'],
      DETAIL: ['id', 'name', 'amount'],
      CREATE: business.map((item) => item.name),
      EDIT: business.map((item) => item.name),
    },
    queryInputs: [
      {
        key: '__query_f_name_contains',
        field: 'name',
        title: '名称包含',
        type: 'STRING',
        operator: 'CONTAINS',
        defaultVisible: true,
      },
    ],
  };
}
let context: DataModelFormContext;
beforeEach(() => {
  vi.resetAllMocks();
  context = {
    fields: model().operations![1]!.requestParams,
    scope: {},
    options: {},
  };
  service.formContext.mockImplementation(async () => context);
  service.queryRecords.mockResolvedValue({ items: [], total: 12 });
  service.createRecord.mockResolvedValue({ id: 'new', optimisticLock: 0 });
  service.deleteRecord.mockResolvedValue(undefined);
  service.setEnabled.mockResolvedValue({});
  service.executeOperation.mockResolvedValue({});
});

describe('后端元数据适配公共CRUD', () => {
  it('按模型平台的租户系统字段契约声明租户对象', () => {
    expect(
      createDynamicCrudAdapter(model(), () => 'actor').config.tenantObject,
    ).toBe(true);
  });
  it('记录保留版本提交能力，详情隐藏内部版本，启停名称与当前状态相符', () => {
    const definition = model();
    definition.operationFields!.DETAIL!.push('optimisticLock');
    const { config } = createDynamicCrudAdapter(definition, () => 'actor');
    expect(config.autoQuickFill).toBe(false);
    expect(config.detailFields!.map((field) => field.key)).not.toContain('optimisticLock');
    const toggle = config.rowActions!.find((item) => item.displayKey === 'SET_ENABLED')!;
    expect(toggle.rowLabel?.({ enable: true })).toBe('停用');
    expect(toggle.rowLabel?.({ enable: false })).toBe('启用');
  });
  it('只为受控系统组织和所有者声明摘要类型', () => {
    const definition = model();
    definition.systemFields!.push({
      key: 'RECORD_SYSTEM.creator',
      name: 'creator',
      title: '创建人',
      type: 'STRING',
      nullable: true,
      source: 'RECORD_SYSTEM',
    });
    const fields = createDynamicCrudAdapter(definition, () => 'actor').config
      .fields;
    expect(fields.find((item) => item.key === 'orgId')?.userOrgSummary).toBe(
      'org',
    );
    expect(fields.find((item) => item.key === 'ownerId')?.userOrgSummary).toBe(
      'user',
    );
    expect(
      fields.find((item) => item.key === 'creator')?.userOrgSummary,
    ).toBeUndefined();
    expect(
      fields.find((item) => item.key === 'name')?.userOrgSummary,
    ).toBeUndefined();
  });
  it('混合类型按接口顺序，金融数字始终text/string，默认金额完整保存', async () => {
    const adapter = createDynamicCrudAdapter(model(), () => 'actor');
    const amount = adapter.config.fields.find((item) => item.key === 'amount')!;
    expect([amount.type, amount.valueType]).toEqual(['text', 'string']);
    expect(
      adapter.config.fields
        .filter((item) => item.formCreate)
        .map((item) => item.key),
    ).toEqual(['occurredAt', 'amount', 'metadata', 'name']);
    const defaults = await adapter.config.prepareCreate!();
    await adapter.config.apiService!.create!(defaults);
    expect(service.createRecord.mock.calls[0]![1].amount).toBe(
      '123456789012345678901234567890.12',
    );
    expect(adapter.config.pageDisplaySettingCode).toBe(
      '/clob/V1/DataModelRecord/demo',
    );
  });

  it('仅QUERY授权不会放开标准写操作，每个配置属性均有明确策略', async () => {
    const adapter = createDynamicCrudAdapter(model(['QUERY']), () => 'actor');
    expect([
      adapter.config.allowCreate,
      adapter.config.allowEdit,
      adapter.config.allowDelete,
    ]).toEqual([false, false, false]);
    const policy = await adapter.config.dataAttrPolicyProvider!('list');
    validatePolicy(policy);
    expect(fieldAllowed(policy, 'output', 'name')).toBe(true);
    expect(fieldAllowed(policy, 'output', 'metadata')).toBe(false);
    expect(fieldAllowed(policy, 'input', '__query_f_name_contains')).toBe(true);
    expect(fieldAllowed(policy, 'input', 'tenantId')).toBe(false);
    await expect(adapter.config.prepareCreate!()).rejects.toThrow('未授权');
  });

  it('查询只发送固定参数值且把total适配标准分页totals', async () => {
    const adapter = createDynamicCrudAdapter(model(), () => 'actor');
    const result = await adapter.config.apiService!.list!({
      __query_f_name_contains: 'a%_',
      op: 'GT',
      name: 'injected',
      pageIndex: 2,
      pageSize: 20,
    });
    expect(service.queryRecords).toHaveBeenCalledWith('demo', {
      pageIndex: 2,
      pageSize: 20,
      queryValues: { __query_f_name_contains: 'a%_' },
    });
    expect(result.totals).toBe(12);
  });

  it('新增及编辑保留已提示的错误对象，通知当前表单刷新候选',async()=>{
    const adapter=createDynamicCrudAdapter(model(),()=> 'actor');
    const failure={msg:'所选“供应伙伴”已不可用，请重新选择。'};
    notified.add(failure);
    await adapter.config.prepareCreate!();
    service.createRecord.mockRejectedValueOnce(failure);
    await expect(adapter.config.apiService!.create!({name:'会议'})).rejects.toBe(failure);
    expect(adapter.relationRevision.value).toBe(1);
    const original={id:'row',optimisticLock:1,name:'原值'};
    service.editRecord.mockResolvedValueOnce(original);
    await adapter.config.loadEditRecord!(original);
    service.updateRecord.mockRejectedValueOnce(failure);
    await expect(adapter.config.apiService!.update!({...original,name:'改名'})).rejects.toBe(failure);
    expect(adapter.relationRevision.value).toBe(2);
  });

  it('更新接收原租户定位，不赋值租户或重送未变的状态字段', async () => {
    const adapter = createDynamicCrudAdapter(model(), () => 'actor');
    const original = {
      id: 'row',
      tenantId: 't1',
      optimisticLock: 4,
      name: 'Rejected',
      amount: '50',
    };
    service.editRecord.mockResolvedValue(original);
    await adapter.config.loadEditRecord!(original);
    const policy = await adapter.config.dataAttrPolicyProvider!('update');
    expect(fieldAllowed(policy, 'input', 'tenantId')).toBe(true);
    const input = { name: 'Rejected', amount: null };
    const changed = await adapter.config.transformSubmit?.(input,original) ?? input;
    // 通过公共表单的最终必填校验后，才在更新边界移除未变化的值。
    expect(changed).toEqual({ name: 'Rejected', amount: null });
    service.updateRecord.mockResolvedValue({});
    await adapter.config.apiService!.update!({
      ...changed,
      id: 'row',
      tenantId: 't1',
      optimisticLock: 4,
    });
    expect(service.updateRecord).toHaveBeenCalledWith(
      'demo',
      'row',
      { amount: null },
      4,
      {},
    );
    expect(() =>
      adapter.config.apiService!.update!({ ...original, tenantId: 'other' }),
    ).toThrow('租户');
  });

  it('编辑先读完整EDIT对象，未改日期微秒原样提交，冲突不重试', async () => {
    const adapter = createDynamicCrudAdapter(model(), () => 'actor');
    const original = {
      id: 'row',
      optimisticLock: 4,
      tenantId: 'source-tenant',
      occurredAt: '2026-10-22T02:20:30.123456Z',
      amount: '88888888888888888888888.99',
      metadata: { a: 1 },
      name: 'before',
    };
    service.editRecord.mockResolvedValue(original);
    expect(await adapter.config.loadEditRecord!({ id: 'row' })).toMatchObject(
      original,
    );
    expect(fieldAllowed(await adapter.config.dataAttrPolicyProvider!('retrieve'),'input','orgId')).toBe(true);
    expect(fieldAllowed(await adapter.config.dataAttrPolicyProvider!('update'),'input','tenantId')).toBe(true);
    service.updateRecord.mockRejectedValue(new Error('版本冲突'));
    await expect(
      adapter.config.apiService!.update!({
        ...original,
        occurredAt: '2026-10-22T02:20:30Z',
        name: 'after',
      }),
    ).rejects.toThrow('重新加载');
    expect(service.updateRecord).toHaveBeenCalledTimes(1);
    expect(service.updateRecord).toHaveBeenCalledWith(
      'demo',
      'row',
      {
        occurredAt: original.occurredAt,
        amount: original.amount,
        metadata: original.metadata,
        name: 'after',
      },
      4,
      {},
    );
  });

  it('内置编辑删除遵守公共visibleOn的__record上下文，正常记录不被误隐藏', () => {
    const adapter = createDynamicCrudAdapter(model(), () => 'actor');
    for (const expression of [
      adapter.config.editVisibleOn,
      adapter.config.deleteVisibleOn,
    ]) {
      expect(
        evaluateCrudVisibleOn(expression, { id: 'row', editable: true }, {}),
      ).toBe(true);
      expect(
        evaluateCrudVisibleOn(expression, { id: 'row', editable: false }, {}),
      ).toBe(false);
    }
  });
  it('不可编辑记录禁止编辑启停删除，详情读取仍可用', async () => {
    const adapter = createDynamicCrudAdapter(model(), () => 'actor');
    await expect(
      adapter.config.loadEditRecord!({ id: 'row', editable: false }),
    ).rejects.toThrow('不可编辑');
    expect(
      adapter.config.rowActions!.every(
        (action) => action.visible!({ editable: false }) === false,
      ),
    ).toBe(true);
    expect(() =>
      adapter.config.apiService!.delete!({ id: 'row' }, undefined, {
        id: 'row',
        editable: false,
        optimisticLock: 1,
      }),
    ).toThrow('不可编辑');
    await adapter.config.apiService!.retrieve!({ id: 'row' });
    expect(service.record).toHaveBeenCalledWith('demo', 'row');
  });

  it('删除必须使用完整行的乐观锁，缺失版本拒绝', async () => {
    const adapter = createDynamicCrudAdapter(model(), () => 'actor');
    await adapter.config.apiService!.delete!({ id: 'row' }, undefined, {
      id: 'row',
      optimisticLock: 9,
    });
    expect(service.deleteRecord).toHaveBeenCalledWith('demo', 'row', 9);
    expect(() => adapter.config.apiService!.delete!({ id: 'row' })).toThrow(
      '缺少有效版本',
    );
  });

  it('custom对象独立授权复用同一新增表单并携带固定去重键', async () => {
    const adapter = createDynamicCrudAdapter(
      model(['CUSTOM_create']),
      () => 'actor',
    );
    expect(adapter.allowed('QUERY')).toBe(false);
    adapter.chooseCreate('CUSTOM_create');
    await adapter.config.prepareCreate!();
    expect(adapter.config.createPermission).toBe('permission:CUSTOM_create');
    expect(service.formContext).toHaveBeenCalledWith(
      'demo',
      'CUSTOM_create',
      undefined,
      undefined,
    );
    await adapter.config.apiService!.create!({ name: 'custom' });
    await adapter.config.apiService!.create!({ name: 'custom' });
    expect(service.executeOperation.mock.calls[0]![6]).toBe(
      service.executeOperation.mock.calls[1]![6],
    );
    expect(service.createRecord).not.toHaveBeenCalled();
  });

  it('scope联动仅携带接口允许项，隐藏可信默认保留但不夹带tenant/domain', async () => {
    const adapter = createDynamicCrudAdapter(model(), () => 'actor');
    context = {
      fields: [
        field('orgId', 'STRING', 'SCOPE'),
        field('ownerId', 'STRING', 'SCOPE'),
      ],
      scope: {
        tenantId: 'tenant',
        domainId: 'domain',
        orgId: 'org-a',
        ownerId: 'owner',
      },
      options: {},
    };
    await adapter.config.prepareCreate!();
    const state: Record<string, unknown> = {};
    await adapter.changeScope('orgId', 'org-b', state);
    expect(service.formContext.mock.calls[1]![3]).toEqual({
      orgId: 'org-b',
      ownerId: null,
    });
    await adapter.config.apiService!.create!({ orgId: 'org-b' });
    expect(service.createRecord.mock.calls[0]![3]).toEqual({
      orgId: 'org-b',
      ownerId: 'owner',
    });
  });

  it('旧命名模型禁止进入公共CRUD', () => {
    expect(() =>
      createDynamicCrudAdapter(
        { ...model(), requiresNamingMigration: true },
        () => 'actor',
      ),
    ).toThrow('升级字段命名');
  });
  it('租户归属仅平台用户默认展提，平台领域仍默认隐藏', () => {
    const definition = model();
    const create = definition.operations!.find(
      (item) => item.code === 'CREATE',
    )!;
    create.requestParams.push(
      { ...field('tenantId', 'STRING', 'SCOPE'), referenceType: 'TENANT' },
      { ...field('domainId', 'STRING', 'SCOPE'), referenceType: 'DOMAIN' },
      { ...field('orgId', 'STRING', 'SCOPE'), referenceType: 'ORG' },
    );
    definition.queryInputs![0]!.defaultVisible = false;
    definition.queryInputs!.push({
      ...definition.queryInputs![0]!, field: 'tenantId', source: 'RECORD_SYSTEM',
      key:'__query_s_tenantId_eq', referenceType:'TENANT', operator:'EQ',
    });
    const adapter = createDynamicCrudAdapter(definition, () => 'actor');
    expect(
      adapter.config.fields.find((item) => item.key === 'tenantId'),
    ).toMatchObject({
      formCreate: true,
      visibleForPlatformUser:true,
      defaultVisibleRoleCodes: [],
    });
    expect(adapter.config.fields.find(item=>item.key==='tenantId')?.defaultHidden?.create).not.toBe(true);
    expect(adapter.config.fields.find(item=>item.key==='__query_s_tenantId_eq')).toMatchObject({
      visibleForPlatformUser:true,defaultHidden:{query:false},
    });
    expect(
      adapter.config.fields.find((item) => item.key === 'domainId'),
    ).toMatchObject({
      formCreate: true,
      defaultHidden: { create: true, edit: true },
      defaultVisibleRoleCodes: [],
    });
    expect(
      adapter.config.fields.find(
        (item) => item.key === '__query_f_name_contains',
      )?.defaultHidden?.query,
    ).toBe(true);
  });
  it('查询权限撤销后旧排序能力不能再用于列表请求', async () => {
    const definition = model(['QUERY']);
    definition.operations![0]!.authorized = false;
    const { config } = createDynamicCrudAdapter(
      { ...definition, sortFields: ['amount'] },
      () => 'actor',
    );
    const policy = await config.dataAttrPolicyProvider!('list');
    expect(fieldAllowed(policy, 'input', 'orderBy')).toBe(false);
    expect(fieldAllowed(policy, 'output', 'amount')).toBe(false);
    await expect(config.apiService!.list!({ orderBy: 'amount', orderDir: 'Desc' }))
      .rejects.toThrow('未授权');
    expect(service.queryRecords).not.toHaveBeenCalled();
  });

  it('公共表头排序只映射已授权LIST标量字段，JSON与未返回字段拒绝', async () => {
    const adapter = createDynamicCrudAdapter({ ...model(), sortFields: ['amount'] }, () => 'actor');
    expect(adapter.config.sortFields).toEqual({ amount: { inputMode: 'sortParams' } });
    const policy = await adapter.config.dataAttrPolicyProvider!('list');
    validatePolicy(policy);
    expect(() => assertDataAttrInput(policy, { orderBy: 'amount', orderDir: 'Asc' })).not.toThrow();
    expect(() => assertDataAttrInput(policy, { orderBy: 'name' })).toThrow('未授予');
    expect(() => assertDataAttrInput(policy, { amount: '100' })).toThrow('未授予');
    expect(fieldAllowed(policy, 'input', 'amount')).toBe(false);
    expect(fieldAllowed(policy, 'output', 'amount', true)).toBe(true);
    expect(fieldAllowed(policy, 'input', 'orderBy', true)).toBe(true);
    expect(fieldAllowed(policy, 'input', 'orderDir', true)).toBe(true);
    expect(adapter.config.fields.find(f=>f.key==='name')!.tableOrder)
      .toBeLessThan(adapter.config.fields.find(f=>f.key==='amount')!.tableOrder!);
    expect(
      adapter.config.fields.find((item) => item.key === 'amount')?.sortable,
    ).toBe(true);
    await adapter.config.apiService!.list!({
      orderBy: 'amount',
      orderDir: 'Desc',
    });
    expect(service.queryRecords).toHaveBeenCalledWith('demo', {
      pageIndex: 1,
      pageSize: 20,
      queryValues: {},
      sortBy: 'amount',
      sortDirection: 'DESC',
    });
    expect(
      adapter.config.fields.find((item) => item.key === 'metadata')?.sortable,
    ).toBe(false);
    await expect(
      adapter.config.apiService!.list!({
        orderBy: 'metadata',
        orderDir: 'Asc',
      }),
    ).rejects.toThrow('不支持排序');
    await expect(
      adapter.config.apiService!.list!({
        orderBy: 'occurredAt',
        orderDir: 'Asc',
      }),
    ).rejects.toThrow('不支持排序');
  });
  it('归属候选迟到响应不能覆盖更晚的选择或隐藏默认值', async () => {
    const adapter = createDynamicCrudAdapter(model(), () => 'actor');
    const scoped = {
      fields: [
        field('orgId', 'STRING', 'SCOPE'),
        field('ownerId', 'STRING', 'SCOPE'),
      ],
      scope: { orgId: 'initial', ownerId: null },
      options: {},
    };
    context = scoped;
    await adapter.config.prepareCreate!();
    let first!: (value: DataModelFormContext) => void;
    let second!: (value: DataModelFormContext) => void;
    service.formContext
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            first = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            second = resolve;
          }),
      );
    const state: Record<string, unknown> = {};
    const older = adapter.changeScope('orgId', 'older', state);
    const newer = adapter.changeScope('orgId', 'newer', state);
    second({ ...scoped, scope: { orgId: 'newer', ownerId: null } });
    await newer;
    first({ ...scoped, scope: { orgId: 'older', ownerId: 'old-owner' } });
    await older;
    expect(state).toEqual({ orgId: 'newer', ownerId: null });
    expect(adapter.config.defaultFormValues).toMatchObject({
      orgId: 'newer',
      ownerId: null,
    });
  });
  it('仅服务端实际返回的只读scope可展示，篡改值不会进入默认或提交', async () => {
    const definition = model();
    const parameter = {
      ...field('tenantId', 'STRING', 'SCOPE'),
      referenceType: 'TENANT' as const,
      readOnly: true,
      serverManaged: true,
    };
    definition
      .operations!.find((item) => item.code === 'CREATE')!
      .requestParams.push(parameter);
    const adapter = createDynamicCrudAdapter(definition, () => 'actor');
    expect(
      fieldAllowed(
        await adapter.config.dataAttrPolicyProvider!('create'),
        'input',
        'tenantId',
      ),
    ).toBe(false);
    context = {
      fields: [parameter, field('name')],
      scope: { tenantId: 'trusted' },
      options: {},
    };
    await adapter.config.prepareCreate!();
    expect(
      fieldAllowed(
        await adapter.config.dataAttrPolicyProvider!('create'),
        'input',
        'tenantId',
      ),
    ).toBe(true);
    expect(
      adapter.config.fields.find((item) => item.key === 'tenantId')?.readOnly,
    ).toBe(true);
    expect(adapter.config.createSubmitKeys).not.toContain('tenantId');
    expect(adapter.config.defaultFormValues).not.toHaveProperty('tenantId');
    await adapter.config.apiService!.create!({
      tenantId: 'tampered',
      name: 'new',
    });
    expect(service.createRecord).toHaveBeenCalledWith(
      'demo',
      { name: 'new' },
      expect.any(String),
      {},
    );
  });
});


describe('动态模型公共导入', () => {
  it('未授权时隐藏入口，不允许把系统标识带入批量创建', async () => {
    expect(createDynamicCrudAdapter(model(['QUERY']), () => 'user').config.apiService?.batchCreate).toBeUndefined();
    const { config } = createDynamicCrudAdapter(model(), () => 'user');
    await expect(config.apiService!.batchCreate!([{id:'fake'}])).rejects.toThrow('不可导入');
    expect(service.createRecord).not.toHaveBeenCalled();
  });
  it('记录分配不同的请求键，提交当前表单允许的字段', async () => {
    context.fields = [field('name')];
    const {config} = createDynamicCrudAdapter(model(), () => 'user');
    await config.apiService!.batchCreate!([{name:'甲'},{name:'乙'}]);
    expect(service.createRecord).toHaveBeenCalledTimes(2);
    const [a,b] = service.createRecord.mock.calls;
    expect(a![2]).not.toEqual(b![2]);
    expect(b![1]).toEqual({name:'乙'});
  });
});
