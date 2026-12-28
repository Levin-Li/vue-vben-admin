import { createApp, h, ref } from 'vue';
import type { Pinia } from 'pinia';
import type { Router } from 'vue-router';
import { ConfigProvider } from 'ant-design-vue';
import CrudPage from '../../../../../packages/business/admin-framework/src/framework-commons/shared/dynamic-crud-page.vue';
import ReportView from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-view/report-runtime-view.vue';
import { createDynamicCrudAdapter } from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/data-model-record/standard-crud-adapter';
import { setAdminFrameworkRuntime } from '../../../../../packages/business/admin-framework/src/framework-commons/runtime';

/** 隔离浏览器夹具只使用虚构记录，排序由本地测试服务对完整集合执行。 */
export function mountListSort(pinia: Pinia, router: Router) {
  const mode = ref('普通列表');
  const revoked = ref(false);
  const request = async (params: any) => {
    const response = await fetch('/__fixture__/sorting', { method: 'POST', body: JSON.stringify(params) });
    if (!response.ok) throw new Error('隔离排序请求失败');
    return response.json();
  };
  const fields = [
    { key: 'name', label: '名称', table: true },
    { key: 'amount', label: '金额', type: 'number', table: true },
    { key: 'secretAmount', label: '受限指标', type: 'number', table: true },
  ];
  const policy = () => {
    const rowFields = fields.map((field) => ({ name: field.key, wireName: field.key, nodeId: 'value', groupIds: field.key === 'secretAmount' ? ['protected'] : [] }));
    return { id: 'sorting-fixture', operation: 'fixture:list', restricted: true,
      groups: [{ id: 'protected', name: '受限指标', allowed: !revoked.value }], methods: ['GET'], pathPatterns: ['/sorting'],
      sortFields: { name: {}, amount: {}, secretAmount: {} }, requestRoots: [{ location: 'parameters', nodeId: 'input', parameterIndex: 0 }],
      responseRoot: 'row', viewRoots: { request: ['input'], response: ['row'] }, nodes: {
        value: { kind: 'value', fields: [] }, row: { kind: 'object', fields: rowFields },
        input: { kind: 'object', selectorNodeId: 'row', fields: [...rowFields, ...['orderBy', 'orderDir', 'pageIndex', 'pageSize', 'requireResultList', 'requireTotals'].map(name => ({ name, wireName: name, nodeId: 'value', groupIds: [] }))] },
      } } as any;
  };
  const ordinary = () => ({ title: mode.value, apiBase: '/sorting', dataAttrPolicyProvider: policy,
    allowCreate: false, allowEdit: false, allowDelete: false, allowRetrieve: false, allowExport: true,
    fields, defaultQuery: { pageIndex: 1, pageSize: 2 }, apiService: { list: request } });
  const modelRequest = async (path: string, options: any) => {
    if (!path.endsWith('/queryRecords')) return null;
    const result = await request(options?.data ?? options);
    return { items: result.items, total: result.totals, page: Number(options.data?.page ?? 0), size: Number(options.data?.size ?? 2) };
  };
  setAdminFrameworkRuntime({ requestClient: { get: async () => [], post: modelRequest, request: modelRequest,
    put: async () => null, delete: async () => null } as any });
  const model: any = {
    key: 'sort_fixture', name: 'sort_fixture', title: '动态模型', namingVersion: 2, sortFields: ['name', 'amount'],
    fields: [{ name: 'name', key: 'name', title: '名称', type: 'STRING', nullable: true }, { name: 'amount', key: 'amount', title: '金额', type: 'MONEY', nullable: true }],
    systemFields: [], queryInputs: [], permissionGroups: [], operationFields: { LIST: ['name', 'amount'] },
    operations: [{ code: 'QUERY', title: '查询', path: 'QUERY', method: 'POST', authorized: true, available: true, enabled: true,
      requestParams: [], responseParams: [], standardAction: 'QUERY', target: 'OBJECT', executionType: 'STANDARD' }],
  };
  const dynamic = createDynamicCrudAdapter(model, () => 'sorting-fixture').config;
  dynamic.dataAttrPolicyProvider = () => ({ ...policy(), restricted: false });
  dynamic.defaultQuery = { pageIndex: 1, pageSize: 2 };
  const report: any = { title: '统计指标', layout: 'GRID', background: {}, snapshotId: '1', parameters: [], components: [{
    id: 'table', title: '统计金额', type: 'TABLE', columns: ['名称', '合计金额'], outputFieldIds: ['field-0', 'field-1'], sortableFields: ['field-0', 'field-1'],
    position: { x: 0, y: 0, width: 12, height: 8 },
  }] };
  const reader: any = { cancel: async () => {}, read: async (input: any) => {
    const result = await request({ ...input, orderBy: input.selection?.sortBy === 'field-1' ? 'amount' : input.selection?.sortBy === 'field-0' ? 'name' : undefined,
      orderDir: input.selection?.sortDirection });
    return { result: { rows: result.items.map((row: any) => [row.name, row.amount]), hasMore: input.pageIndex * input.pageSize < result.totals,
      outputFieldIds: ['field-0', 'field-1'], snapshotId: '1' }, total: result.totals, pageIndex: input.pageIndex, pageSize: input.pageSize,
      elapsedMs: 1, reused: false, diagnostics: [] };
  } };
  createApp({ setup: () => () => h(ConfigProvider, {}, { default: () => h('main', { style: 'padding:1rem;height:100vh' }, [
    h('nav', { style: 'display:flex;gap:1rem;margin-bottom:1rem' }, ['普通列表', '自定义查询', '动态模型', '统计指标'].map(label => h('button', { onClick: async () => { mode.value = label; await router.push('/sort-' + label); } }, label))),
    h('button', { onClick: () => { revoked.value = !revoked.value; } }, revoked.value ? '恢复字段权限' : '撤销受限指标权限'),
    mode.value === '统计指标' ? h(ReportView, { contextKey: 'sorting-fixture', page: report, reader, query: async () => ({ rows: [], hasMore: false }) })
      : h(CrudPage, { key: mode.value + revoked.value, config: mode.value === '动态模型' ? dynamic : ordinary() }),
  ]) }) }).use(pinia).use(router).mount('#app');
}
