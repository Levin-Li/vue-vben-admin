import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), list: vi.fn(), retrieve: vi.fn(), buildRequestPath: (path: string) => `/data/${path}` }));
vi.mock('../../../api/report-data-source-service', () => ({ reportDataSourceService: api }));
import QuickCreate from '../quick-create.vue';
import { dataSourceCrudConfig } from '../crud-config';
import DynamicCrudPage from '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue';

const crudStub = defineComponent({
  props: ['config'],
  setup(_props, { expose }) {
    const open = ref(false);
    expose({ openCreate: async () => { open.value = true; }, isFormOpen: () => open.value, close: () => { open.value = false; } });
    return () => h('div');
  },
});
const mountQuick = (contextKey = 'old') => mount(QuickCreate, {
  props: { open: true, contextKey, allowedTypes: ['PostgreSQL'] }, global: { stubs: { DynamicCrudPage: crudStub } },
});

describe('数据源快捷添加', () => {
  it('大页普通列表仍更新租户和当前行', async () => {
    const onListLoaded = vi.fn();
    const config = dataSourceCrudConfig({ onListLoaded });
    api.list.mockReset().mockResolvedValue({ items: [{ id: 'visible', tenantId: 'tenant-a' }], totals: 1 });
    api.retrieve.mockReset().mockResolvedValue({ id: 'visible' });
    await config.apiService!.list!({ pageIndex: 1, pageSize: 500 });
    await config.apiService!.retrieve!({ id: 'visible' });
    expect(api.retrieve).toHaveBeenLastCalledWith('visible', 'tenant-a');
    expect(onListLoaded).toHaveBeenCalledTimes(1);
  });
  it('导出不改变当前列表的租户和删除候选缓存', async () => {
    const onListStart = vi.fn(() => 1), onListLoaded = vi.fn();
    const config = dataSourceCrudConfig({ onListStart, onListLoaded });
    api.list.mockReset().mockResolvedValueOnce({ items: [{ id: 'visible', tenantId: 'tenant-a' }], totals: 1 })
      .mockResolvedValueOnce({ items: [{ id: 'exported', tenantId: 'tenant-b' }], totals: 1 })
      .mockRejectedValueOnce(new Error('导出失败'));
    api.retrieve.mockReset().mockResolvedValue({ id: 'visible' });
    await config.apiService!.list!({ pageIndex: 1, pageSize: 10 });
    await config.apiService!.listForExport!({ pageIndex: 1, pageSize: 2000 });
    await config.apiService!.retrieve!({ id: 'visible' });
    expect(api.retrieve).toHaveBeenLastCalledWith('visible', 'tenant-a');
    await expect(config.apiService!.listForExport!({ pageIndex: 1, pageSize: 2000 })).rejects.toThrow('导出失败');
    await config.apiService!.retrieve!({ id: 'visible' });
    expect(api.retrieve).toHaveBeenLastCalledWith('visible', 'tenant-a');
    expect(onListStart).toHaveBeenCalledTimes(1);
    expect(onListLoaded).toHaveBeenCalledTimes(1);
  });
  it('迟到的导出不会覆盖刷新后的列表范围', async () => {
    const onListStart = vi.fn(() => 1), onListLoaded = vi.fn();
    const config = dataSourceCrudConfig({ onListStart, onListLoaded });
    let finish!: (value: unknown) => void;
    api.list.mockReset().mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValueOnce({ items: [{ id: 'visible', tenantId: 'tenant-new' }], totals: 1 });
    api.retrieve.mockReset().mockResolvedValue({ id: 'visible' });
    const exporting = config.apiService!.listForExport!({ pageIndex: 1, pageSize: 2000 });
    await config.apiService!.list!({ pageIndex: 1, pageSize: 10 });
    finish({ items: [{ id: 'visible', tenantId: 'tenant-old' }], totals: 1 });
    await exporting;
    await config.apiService!.retrieve!({ id: 'visible' });
    expect(api.retrieve).toHaveBeenLastCalledWith('visible', 'tenant-new');
    expect(onListStart).toHaveBeenCalledTimes(1);
    expect(onListLoaded).toHaveBeenCalledTimes(1);
  });
  it('管理详情独立请求服务端并使用详情字段权限目标', async () => {
    api.retrieve.mockReset().mockResolvedValue({ id: 'source', name: '最新名称' });
    api.list.mockReset().mockResolvedValue({ items: [{ id: 'source', name: '旧名称', tenantId: 'tenant' }], totals: 1 });
    const config = dataSourceCrudConfig();
    expect(config.allowRetrieve).toBe(true);
    expect(config.dataAttrTargets?.retrieve).toMatchObject({ method: 'GET', path: '/data/retrieve' });
    await config.apiService!.list!({ tenantId: 'tenant' });
    expect(api.list).toHaveBeenCalledWith({ tenantId: 'tenant', pageIndex: 1, pageSize: 10 });
    expect(await config.apiService!.retrieve!({ id: 'source' })).toEqual({ id: 'source', name: '最新名称' });
    expect(api.retrieve).toHaveBeenCalledWith('source', 'tenant');
  });
  it('新增和修改提交表单实际选择的租户上下文', async () => {
    api.create.mockReset().mockResolvedValue('source'); api.update.mockReset().mockResolvedValue('source');
    const config = dataSourceCrudConfig();
    expect(config.briefFields?.create).toEqual(['tenantId', 'orgId', 'username', 'password']);
    const fields = { name: '来源', databaseType: 'PostgreSQL', host: 'localhost', port: 5432,
      databaseName: 'sample', tenantId: 'tenant', orgId: 'org' };
    await config.apiService!.create!(fields);
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tenant', orgId: 'org' }));
    await config.apiService!.update!({ ...fields, id: 'source', optimisticLock: 1 });
    expect(api.update).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tenant', id: 'source' }));
  });
  it('导出超过单次上限时按服务端分页读取，并保留排序条件', async () => {
    const rows = Array.from({ length: 401 }, (_, index) => ({ id: `id-${index}` }));
    api.list.mockReset().mockImplementation(async (query) => ({
      items: rows.slice((query.pageIndex - 1) * query.pageSize, query.pageIndex * query.pageSize), totals: rows.length,
    }));
    const result = await dataSourceCrudConfig().apiService!.listForExport!({ pageIndex: 1, pageSize: 2000, orderBy: 'name', orderDir: 'Asc' });
    expect(result.items).toHaveLength(401); expect(result.totals).toBe(401);
    expect(api.list).toHaveBeenCalledTimes(3);
    expect(api.list).toHaveBeenLastCalledWith({ pageIndex: 3, pageSize: 200, orderBy: 'name', orderDir: 'Asc' });
  });
  it('跨页结果总数改变或出现重复记录时拒绝导出', async () => {
    const rows = Array.from({ length: 200 }, (_, index) => ({ id: `id-${index}` }));
    api.list.mockReset().mockResolvedValueOnce({ items: rows, totals: 201 }).mockResolvedValueOnce({ items: [{ id: 'id-0' }], totals: 201 });
    await expect(dataSourceCrudConfig().apiService!.listForExport!({ pageIndex: 1, pageSize: 2000 })).rejects.toThrow('数据源分页结果无效');
    api.list.mockReset().mockResolvedValueOnce({ items: rows, totals: 201 }).mockResolvedValueOnce({ items: [{ id: 'last' }], totals: 202 });
    await expect(dataSourceCrudConfig().apiService!.listForExport!({ pageIndex: 1, pageSize: 2000 })).rejects.toThrow('数据源分页结果无效');
  });
  it('按规范声明查询和固定归属列，并将组合条件交给服务端', async () => {
    api.list.mockReset().mockResolvedValueOnce({ items: [{ id: 'a' }], totals: 1 })
      .mockResolvedValueOnce({ items: [{ id: 'b' }], totals: 1 }).mockResolvedValueOnce({ items: [{ id: 'c' }], totals: 1 });
    const config = dataSourceCrudConfig();
    expect(config.fields.find((field: { key: string }) => field.key === 'orgIdList'))
      .toMatchObject({ type: 'org-tree-select', multiple: true, orgCheckStrictly: true });
    for (const key of ['name', 'host', 'inDatabaseType', 'databaseName', 'tenantId', 'orgIdList', 'enable'])
      expect(config.fields.find((field) => field.key === key)?.search, key).toBe(true);
    for (const key of ['id', 'idList', 'maxPoolSize', 'creator', 'orderCode', 'editable', 'remark'])
      expect(config.fields.find((field) => field.key === key)?.search, key).not.toBe(true);
    expect(config.fields.find((field) => field.key === 'databaseType')?.search).not.toBe(true);
    expect(config.fields.find((field) => field.key === 'notInDatabaseType')?.search).not.toBe(true);
    expect(config.fields.find((field) => field.key === 'gteCreateTime')?.rangeQueryKey).toBe('betweenCreateTime');
    expect(config.fields.find((field) => field.key === 'tenantId')).toMatchObject({ visibleForPlatformUser: true, type: 'select' });
    expect(config.fields.find((field) => field.key === 'tenantId')!.searchOrder!).toBeLessThan(config.fields.find((field) => field.key === 'orgIdList')!.searchOrder!);
    expect(config.fields.find((field) => field.key === 'orgIdList')!.searchOrder!).toBeLessThan(config.fields.find((field) => field.key === 'name')!.searchOrder!);
    expect(config.fields.find((field) => field.key === '__tenant')).toMatchObject({ fixed: 'left', visibleForPlatformUser: true, detail: false });
    expect(config.fields.find((field) => field.key === 'orgId')).toMatchObject({ fixed: 'left' });
    expect(config.fields.find((field) => field.key === 'orgIdList')).toMatchObject({ type: 'org-tree-select', multiple: true });
    const result = await config.apiService!.list!({ name: '生产库', host: 'db-a', databaseType: 'PostgreSQL',
      databaseName: 'orders', tenantId: 't1', orgIdList: ['o1'], pageIndex: 1, pageSize: 1 });
    expect(api.list).toHaveBeenCalledWith({ name: '生产库', host: 'db-a', databaseType: 'PostgreSQL',
      databaseName: 'orders', tenantId: 't1', orgIdList: ['o1'], pageIndex: 1, pageSize: 1 });
    expect(result.items.map((item: { id: string }) => item.id)).toEqual(['a']); expect(result.totals).toBe(1);
    expect((await config.apiService!.listForExport!({ orgIdList: ['o2'], pageIndex: 1, pageSize: 2000 })).items.map((item: { id: string }) => item.id)).toEqual(['b']);
    expect((await config.apiService!.list!({ tenantId: 't2' })).items.map((item: { id: string }) => item.id)).toEqual(['c']);
  });
  it('管理列表使用原始字段和标准导出，不额外生成展示列', async () => {
    const records = [
      { id: 'a', name: '来源甲', port: 5432, databaseName: 'zdb', enable: true },
      { id: 'b', name: '来源乙', enable: false },
      { id: 'c', name: '来源丙', port: 1000, databaseName: 'adb', enable: true },
    ];
    api.list.mockReset().mockImplementation(async (query) => {
      const values = query.name ? records.filter((item) => item.name === query.name)
        : query.orderBy === 'port' ? [records[0], records[2], records[1]]
          : query.orderBy === 'databaseName' ? [records[2], records[0], records[1]] : records;
      const offset = (query.pageIndex - 1) * query.pageSize;
      return { items: values.slice(offset, offset + query.pageSize), totals: values.length };
    });
    const config = dataSourceCrudConfig();
    expect(config.fields.find((field) => field.key === 'port')?.table).toBe(true);
    expect(config.fields.find((field) => field.key === 'enable')).toMatchObject({ type: 'switch', table: true });
    expect(config.fields.some((field) => ['portDisplay', 'enabledLabel'].includes(field.key))).toBe(false);
    expect(config.allowExport).not.toBe(false);
    const result = await config.apiService!.list!({ name: '来源乙', pageIndex: 1, pageSize: 1 });
    expect(result.items).toEqual([{ id: 'b', name: '来源乙', enable: false }]);
    expect(result.totals).toBe(1);
    const sorted = await config.apiService!.list!({ orderBy: 'port', orderDir: 'Desc', pageIndex: 2, pageSize: 1 });
    expect(sorted.items.map((item: { id: string }) => item.id)).toEqual(['c']);
    const exportPage = await config.apiService!.listForExport!({ orderBy: 'port', orderDir: 'Desc', pageIndex: 1, pageSize: 2000 });
    expect(exportPage.items.map((item: { id: string }) => item.id)).toEqual(['a', 'c', 'b']);
    const byDatabase = await config.apiService!.listForExport!({ orderBy: 'databaseName', orderDir: 'Asc', pageIndex: 1, pageSize: 2000 });
    expect(byDatabase.items.map((item: { id: string }) => item.id)).toEqual(['c', 'a', 'b']);
  });
  it('使用与管理页相同的字段、实际创建接口和属性权限目标', async () => {
    api.create.mockReset().mockResolvedValue('source-id'); api.list.mockReset();
    const wrapper = mountQuick(); await flushPromises();
    const config = wrapper.getComponent(DynamicCrudPage).props('config') as ReturnType<typeof dataSourceCrudConfig>;
    const standard = dataSourceCrudConfig();
    expect(config.fields.map((field) => field.key)).toEqual(standard.fields.map((field) => field.key));
    expect(config.dataAttrTargets?.create?.path).toBe(standard.dataAttrTargets?.create?.path);
    expect(config.dataAttrTargets?.create?.method).toBe('POST');
    expect((await config.apiService!.list!({})).items).toEqual([]); expect(api.list).not.toHaveBeenCalled();
    await config.apiService!.create!({ name: '连接', databaseType: 'PostgreSQL', host: 'localhost', port: 5432, databaseName: 'sample' });
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ name: '连接', databaseType: 'PostgreSQL' }));
    const form = { password: 'secret' };
    await config.afterSave!({ created: true, id: 'source-id', editingRecord: null, formState: form });
    expect(wrapper.emitted('created')?.[0]).toEqual(['source-id']); expect(form.password).toBe('');
    wrapper.unmount();
  });
  it('适配器不重新补入被权限裁剪的字段或隐式启用状态', async () => {
    api.create.mockReset().mockResolvedValue('source-id'); api.update.mockReset().mockResolvedValue('source-id');
    const config = dataSourceCrudConfig();
    await config.apiService!.create!({ name: '连接', databaseType: 'PostgreSQL', host: 'localhost', port: 5432, databaseName: 'sample' });
    const create = api.create.mock.calls[0]![0];
    expect(create).not.toHaveProperty('enable'); expect(create).not.toHaveProperty('orgId');
    expect(create).not.toHaveProperty('maxPoolSize'); expect(create).not.toHaveProperty('connectionProperties');
    await config.apiService!.update!({ id: 'source-id', optimisticLock: 4, name: '改名', databaseType: 'PostgreSQL', host: 'localhost', port: 5432, databaseName: 'sample' });
    const update = api.update.mock.calls[0]![0];
    expect(update).toMatchObject({ id: 'source-id', optimisticLock: 4, name: '改名' });
    expect(update).not.toHaveProperty('enable'); expect(update).not.toHaveProperty('orgId');
    expect(update).not.toHaveProperty('maxPoolSize'); expect(update).not.toHaveProperty('connectionProperties');
  });
  it('不支持的数据库和服务失败不触发创建成功', async () => {
    api.create.mockReset().mockRejectedValue(new Error('denied'));
    const wrapper = mountQuick(); await flushPromises();
    const config = wrapper.getComponent(DynamicCrudPage).props('config') as ReturnType<typeof dataSourceCrudConfig>;
    await expect(config.apiService!.create!({ databaseType: 'MySQL' })).rejects.toThrow('当前数据库类型不可用于数据集');
    expect(api.create).not.toHaveBeenCalled();
    await expect(config.apiService!.create!({ name: '连接', databaseType: 'PostgreSQL', host: 'localhost', port: 5432, databaseName: 'sample' })).rejects.toThrow('denied');
    expect(wrapper.emitted('created')).toBeUndefined(); wrapper.unmount();
  });
  it('普通管理仅提供 PostgreSQL，适配器拒绝其他类型的新增和修改', async () => {
    api.create.mockReset(); api.update.mockReset();
    const config = dataSourceCrudConfig();
    expect(config.fields.find((field) => field.key === 'databaseType')?.options).toEqual([{ label: 'PostgreSQL', value: 'PostgreSQL' }]);
    const quick = dataSourceCrudConfig({ quick: true, allowedTypes: ['MySQL', 'PostgreSQL'] });
    expect(quick.fields.find((field) => field.key === 'databaseType')?.defaultValue).toBe('PostgreSQL');
    const input = { name: '连接', databaseType: 'MySQL', host: 'localhost', port: 3306, databaseName: 'sample' };
    await expect(config.apiService!.create!(input)).rejects.toThrow('当前仅支持 PostgreSQL');
    await expect(config.apiService!.update!({ ...input, id: 'source', optimisticLock: 1 })).rejects.toThrow('当前仅支持 PostgreSQL');
    expect(api.create).not.toHaveBeenCalled(); expect(api.update).not.toHaveBeenCalled();
  });
  it('管理和快捷新增只预填允许的数据库类型和可改端口，编辑与查询不补默认值', async () => {
    for (const config of [dataSourceCrudConfig(), dataSourceCrudConfig({ quick: true, allowedTypes: ['PostgreSQL'] })]) {
      const field = (key: string) => config.fields.find((item) => item.key === key)!;
      expect(field('databaseType').defaultValue).toBe('PostgreSQL');
      expect(field('port').defaultValue).toBe(5432);
      expect(config.defaultQuery).not.toHaveProperty('port');
      expect(field('password').placeholder).toContain('编辑时留空保留原值');
      expect(config.briefFields?.create).toContain('username');
      expect(config.briefFields?.create).toContain('password');
    }
    const disabled = dataSourceCrudConfig({ quick: true, allowedTypes: ['MySQL'] });
    expect(disabled.fields.find((item) => item.key === 'databaseType')?.defaultValue).toBeUndefined();
    expect(disabled.fields.find((item) => item.key === 'port')?.defaultValue).toBeUndefined();
  });

  it('允许按历史数据库类型查询，但不改变新增类型', async () => {
    api.list.mockReset().mockResolvedValue({ items: [], totals: 0 });
    const config = dataSourceCrudConfig();
    expect(config.fields.find((field) => field.key === 'inDatabaseType')?.options)
      .toContainEqual({ label: 'MySQL', value: 'MySQL' });
    expect(config.fields.find((field) => field.key === 'databaseType')?.options)
      .toEqual([{ label: 'PostgreSQL', value: 'PostgreSQL' }]);
    await config.apiService!.list!({ inDatabaseType: ['MySQL'] });
    expect(api.list).toHaveBeenCalledWith({ inDatabaseType: ['MySQL'], pageIndex: 1, pageSize: 10 });
  });
  it('连接必填字段被裁剪时不调用创建或更新接口', async () => {
    api.create.mockReset(); api.update.mockReset();
    const config = dataSourceCrudConfig();
    const valid = { id: 'source-id', optimisticLock: 1, name: '连接', databaseType: 'PostgreSQL', host: 'localhost', port: 5432, databaseName: 'sample' };
    for (const missing of ['databaseType', 'host', 'port', 'databaseName']) {
      const data = { ...valid } as Record<string, unknown>; delete data[missing];
      await expect(config.apiService!.create!(data)).rejects.toThrow('连接配置不完整或无权访问');
      await expect(config.apiService!.update!(data)).rejects.toThrow('连接配置不完整或无权访问');
    }
    expect(api.create).not.toHaveBeenCalled(); expect(api.update).not.toHaveBeenCalled();
  });
  it('标准启用开关只提交标识、版本和状态', async () => {
    api.update.mockReset().mockResolvedValue('source-id');
    const config = dataSourceCrudConfig();
    await config.apiService!.update!({ id: 'source-id', optimisticLock: 3, enable: false, autoForceUpdateField: false });
    expect(api.update).toHaveBeenCalledWith({ id: 'source-id', optimisticLock: 3, enable: false });
    await expect(config.apiService!.update!({ id: 'source-id', enable: true })).rejects.toThrow('缺少标识或版本');
    expect(api.update).toHaveBeenCalledOnce();
  });
  it('范围变化或关闭后旧创建回调不选择来源且清除密码', async () => {
    for (const change of ['context', 'close'] as const) {
      const wrapper = mountQuick(); await flushPromises();
      const old = wrapper.getComponent(DynamicCrudPage).props('config') as ReturnType<typeof dataSourceCrudConfig>;
      if (change === 'context') await wrapper.setProps({ contextKey: 'new' });
      else await wrapper.setProps({ open: false });
      const form = { password: 'secret' };
      await old.afterSave!({ created: true, id: 'old-id', editingRecord: null, formState: form });
      expect(wrapper.emitted('created')).toBeUndefined(); expect(form.password).toBe('');
      wrapper.unmount();
    }
  });
  it('通用表单取消后通知选择器关闭快捷入口', async () => {
    const wrapper = mountQuick(); await flushPromises();
    const child = wrapper.getComponent(DynamicCrudPage);
    expect((child.vm.$.exposed as { isFormOpen: () => boolean }).isFormOpen()).toBe(true);
    (child.vm.$.exposed as { close: () => void }).close(); await flushPromises();
    expect(wrapper.emitted('cancel')).toHaveLength(1); wrapper.unmount();
  });
});
