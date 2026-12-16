import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ designDataSources: vi.fn(), designDataSourceMetadata: vi.fn() }));
vi.mock('../../../api/report-definition-management-service', () => ({ reportDefinitionManagementService: api }));
import Picker from '../report-external-dataset-picker.vue';

const stubs = {
  AModal: { props: ['open'], emits: ['ok', 'cancel'], template: '<div v-if="open"><slot/><button data-ok @click="$emit(\'ok\')">确定</button></div>' },
  ASelect: { props: ['value', 'options'], emits: ['change', 'update:value'], template: '<select :value="value" @change="$emit(\'change\', $event.target.value); $emit(\'update:value\', $event.target.value)"><option value=""></option><option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option></select>' },
  AButton: { emits: ['click'], template: '<button @click="$emit(\'click\')"><slot/></button>' },
  QuickCreate: { props: ['open'], emits: ['created', 'cancel'], template: '<span/>' },
};
describe('外部数据源选择', () => {
  it('同步打开和回填只加载一次，关闭后不读目录', async () => {
    const provider = { list: vi.fn().mockResolvedValue([{ id: 'db', name: '销售', databaseType: 'PostgreSQL' }]),
      metadata: vi.fn().mockResolvedValue({ dataSourceId: 'db', tables: [{ id: 't', name: '订单', fields: [] }] }) };
    const wrapper = mount(Picker, { props: { open: false, allowCreate: false, supportedTypes: ['PostgreSQL'], contextKey: 'one', provider }, global: { stubs } });
    try {
      await wrapper.setProps({ open: true, currentSourceId: 'db', currentRoot: 't' }); await flushPromises();
      expect(provider.list).toHaveBeenCalledTimes(1);
      expect(provider.metadata).toHaveBeenCalledTimes(1);
      await wrapper.setProps({ currentSourceId: undefined, currentRoot: undefined, open: false }); await flushPromises();
      expect(provider.list).toHaveBeenCalledTimes(1);
    } finally { wrapper.unmount(); }
  });

  it('重新打开时只恢复当前仍获授权的来源和主表，失效时不代选', async () => {
    const provider = {
      list: vi.fn().mockResolvedValue([{ id: 'db', name: '销售', databaseType: 'PostgreSQL' }]),
      metadata: vi.fn().mockResolvedValue({ dataSourceId: 'db', tables: [{ id: 't', name: '订单', fields: [] }] }),
    };
    const wrapper = mount(Picker, { props: { open: true, allowCreate: false, supportedTypes: ['PostgreSQL'],
      contextKey: 'one', provider, currentSourceId: 'db', currentRoot: 't' }, global: { stubs } });
    try {
      await flushPromises();
      expect(provider.metadata).toHaveBeenCalledWith('db');
      await wrapper.get('[data-ok]').trigger('click');
      expect(wrapper.emitted('select')?.[0]?.[1]).toBe('t');
      provider.metadata.mockResolvedValue({ dataSourceId: 'db', tables: [{ id: 'other', name: '其他表', fields: [] }] });
      await wrapper.setProps({ contextKey: 'two' }); await flushPromises();
      expect(wrapper.text()).toContain('原主表已不可用');
      await wrapper.get('[data-ok]').trigger('click');
      expect(wrapper.emitted('select')).toHaveLength(1);
      provider.list.mockResolvedValue([{ id: 'new', name: '财务', databaseType: 'PostgreSQL' }]);
      await wrapper.setProps({ contextKey: 'three' }); await flushPromises();
      expect(wrapper.text()).toContain('原数据源已不可用');
      expect(provider.metadata).toHaveBeenCalledTimes(2);
      expect(wrapper.text()).not.toContain('其他表');
    } finally { wrapper.unmount(); }
  });

  it('空目录允许重新加载，补齐授权后可直接恢复原表', async () => {
    const provider = { list: vi.fn().mockResolvedValueOnce([]).mockResolvedValue([{ id: 'db', name: '销售', databaseType: 'PostgreSQL' }]),
      metadata: vi.fn().mockResolvedValueOnce({ dataSourceId: 'db', tables: [] })
        .mockResolvedValue({ dataSourceId: 'db', tables: [{ id: 't', name: '订单', fields: [] }] }) };
    const wrapper = mount(Picker, { props: { open: true, allowCreate: false, supportedTypes: ['PostgreSQL'],
      contextKey: 'one', provider, currentSourceId: 'db', currentRoot: 't' }, global: { stubs } });
    try {
      await flushPromises();
      expect(wrapper.text()).toContain('暂无可用的外部数据源');
      await wrapper.findAll('button').find((b) => b.text() === '刷新来源列表')!.trigger('click'); await flushPromises();
      expect(wrapper.text()).toContain('暂无可用的表');
      await wrapper.findAll('button').find((b) => b.text() === '重新读取表和字段')!.trigger('click'); await flushPromises();
      await wrapper.get('[data-ok]').trigger('click');
      expect(wrapper.emitted('select')?.[0]?.[1]).toBe('t');
    } finally { wrapper.unmount(); }
  });

  it('列表和表目录失败均可重试，重复点击不重复发起请求', async () => {
    const provider = { list: vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue([{ id: 'db', name: '销售数据', databaseType: 'PostgreSQL' }]),
      metadata: vi.fn().mockRejectedValueOnce(new Error('busy'))
        .mockResolvedValue({ dataSourceId: 'db', tables: [{ id: 't', name: '订单', fields: [] }] }) };
    const wrapper = mount(Picker, { props: { open: true, allowCreate: false, supportedTypes: ['PostgreSQL'], contextKey: 'scope', provider }, global: { stubs } });
    try {
      async function retry(text: string) {
        await flushPromises();
        const button = wrapper.findAll('button').find((item) => item.text() === text)!;
        await Promise.all([button.trigger('click'), button.trigger('click')]);
        await flushPromises();
      }
      await retry('重新读取数据源');
      await wrapper.get('select[aria-label="外部数据源"]').setValue('db');
      await flushPromises();
      expect(wrapper.text()).toContain('等待同步成功');
      await retry('重新读取表和字段');
      expect(provider.list).toHaveBeenCalledTimes(2);
      expect(provider.metadata).toHaveBeenCalledTimes(2);
      expect(wrapper.text()).not.toContain('重新读取');
      await wrapper.get('select[aria-label="外部主表"]').setValue('t');
      await wrapper.get('[data-ok]').trigger('click');
      expect(wrapper.emitted('select')?.[0]?.[1]).toBe('t');
    } finally { wrapper.unmount(); }
  });

  it('已有主表时新建来源，刷新失败或新来源不可见均不允许提交旧表', async () => {
    for (const fail of [true, false]) {
      const list = vi.fn().mockResolvedValueOnce([{ id: 'old', name: '原来源', databaseType: 'PostgreSQL' }]);
      if (fail) list.mockRejectedValueOnce(new Error('offline'));
      else list.mockResolvedValueOnce([]);
      const provider = { list, metadata: vi.fn().mockResolvedValue({ dataSourceId: 'old',
        tables: [{ id: 't', name: '历史订单', fields: [] }] }) };
      const wrapper = mount(Picker, { props: { open: true, allowCreate: true, supportedTypes: ['PostgreSQL'], contextKey: 'scope', provider }, global: { stubs } });
      try {
        await flushPromises();
        await wrapper.get('select[aria-label="外部数据源"]').setValue('old');
        await flushPromises();
        await wrapper.get('select[aria-label="外部主表"]').setValue('t');
        const vm = wrapper.vm as unknown as { openCreate: () => void; created: (id: string) => Promise<void> };
        vm.openCreate(); await vm.created('new'); await flushPromises();
        await wrapper.get('[data-ok]').trigger('click');
        expect(wrapper.emitted('select')).toBeUndefined();
        expect(wrapper.text()).not.toContain('历史订单');
        expect(wrapper.text().includes('重新读取数据源')).toBe(fail);
      } finally { wrapper.unmount(); }
    }
  });

  it('主表选择显示可用描述，无描述时保留表名', async () => {
    const provider = { list: vi.fn().mockResolvedValue([{ id: 'db', name: '来源', databaseType: 'PostgreSQL' }]),
      metadata: vi.fn().mockResolvedValue({ dataSourceId: 'db', tables: [
        { id: 'orders', name: '订单', description: '业务订单', fields: [] },
        { id: 'items', name: '明细', fields: [] },
      ] }) };
    const wrapper = mount(Picker, { props: { open: true, allowCreate: false, supportedTypes: ['PostgreSQL'], contextKey: 'one', provider }, global: { stubs } });
    await flushPromises();
    await wrapper.get('select[aria-label="外部数据源"]').setValue('db'); await flushPromises();
    const labels = wrapper.get('select[aria-label="外部主表"]').findAll('option').map((option) => option.text());
    expect(labels).toContain('订单（业务订单）'); expect(labels).toContain('明细');
    wrapper.unmount();
  });
  it('只有元数据加载并选择主表后才返回选择', async () => {
    api.designDataSources.mockResolvedValue([{ id: 'db', name: '连接', databaseType: 'PostgreSQL' }]);
    api.designDataSourceMetadata.mockResolvedValue({ dataSourceId: 'db', tables: [{ id: 'table', name: '订单', fields: [] }] });
    const wrapper = mount(Picker, { props: { open: true, allowCreate: false, supportedTypes: ['PostgreSQL'], contextKey: 'one' }, global: { stubs } });
    await flushPromises();
    expect(wrapper.text()).not.toContain('新增数据源');
    await wrapper.get('select[aria-label="外部数据源"]').setValue('db'); await flushPromises();
    await wrapper.get('select[aria-label="外部主表"]').setValue('table');
    await wrapper.get('[data-ok]').trigger('click');
    expect(wrapper.emitted('select')?.[0]?.[1]).toBe('table');
    wrapper.unmount();
  });
  it('身份范围切换后丢弃旧目录响应', async () => {
    api.designDataSources.mockResolvedValue([{ id: 'db', name: '连接', databaseType: 'PostgreSQL' }]);
    let finish!: (value: unknown) => void;
    api.designDataSourceMetadata.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const wrapper = mount(Picker, { props: { open: true, allowCreate: false, supportedTypes: ['PostgreSQL'], contextKey: 'one' }, global: { stubs } });
    await flushPromises();
    await wrapper.get('select[aria-label="外部数据源"]').setValue('db');
    await wrapper.setProps({ contextKey: 'two' });
    finish({ dataSourceId: 'db', tables: [{ id: 'secret', name: '旧范围', fields: [] }] });
    await flushPromises();
    expect(wrapper.text()).not.toContain('旧范围');
    expect(wrapper.emitted('select')).toBeUndefined();
    wrapper.unmount();
  });
  it('尚未验收的数据库不会读取元数据或被选中', async () => {
    api.designDataSources.mockReset().mockResolvedValue([{ id: 'mysql', name: '连接', databaseType: 'MySQL' }]);
    api.designDataSourceMetadata.mockReset();
    const wrapper = mount(Picker, { props: { open: true, allowCreate: false, supportedTypes: ['PostgreSQL'], contextKey: 'one' }, global: { stubs } });
    await flushPromises();
    await wrapper.get('select[aria-label="外部数据源"]').setValue('mysql'); await flushPromises();
    expect(api.designDataSourceMetadata).not.toHaveBeenCalled(); expect(wrapper.emitted('select')).toBeUndefined();
    wrapper.unmount();
  });
  it('共享数据集设计入口使用注入的目录服务，不依赖报表管理接口', async () => {
    api.designDataSources.mockReset(); api.designDataSourceMetadata.mockReset();
    const provider = { list: vi.fn().mockResolvedValue([{ id: 'db', name: '共享来源', databaseType: 'PostgreSQL-PostgreSQL' }, { id: 'other', name: '其他来源', databaseType: 'MySQL-MySQL' }]),
      metadata: vi.fn().mockResolvedValue({ dataSourceId: 'db', tables: [{ id: 'table', name: '订单', fields: [] }] }) };
    const wrapper = mount(Picker, { props: { open: true, allowCreate: false, supportedTypes: ['PostgreSQL'], contextKey: 'one', provider }, global: { stubs } });
    await flushPromises(); expect(wrapper.text()).not.toContain('共享来源（暂不支持）'); expect(wrapper.text()).toContain('其他来源（暂不支持）');
    await wrapper.get('select[aria-label="外部数据源"]').setValue('other'); await flushPromises(); expect(provider.metadata).not.toHaveBeenCalled();
    await wrapper.get('select[aria-label="外部数据源"]').setValue('db'); await flushPromises();
    expect(provider.list).toHaveBeenCalled(); expect(provider.metadata).toHaveBeenCalledWith('db');
    expect(api.designDataSources).not.toHaveBeenCalled(); expect(api.designDataSourceMetadata).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('目录服务切换后不从旧创建请求自动选择新上下文来源', async () => {
    let finish!: (value: unknown) => void;
    const providerA = { list: vi.fn().mockResolvedValueOnce([{ id: 'db', name: '旧来源', databaseType: 'PostgreSQL' }])
      .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; })), metadata: vi.fn() };
    const providerB = { list: vi.fn().mockResolvedValue([{ id: 'db', name: '新来源', databaseType: 'PostgreSQL' }]), metadata: vi.fn() };
    const wrapper = mount(Picker, { props: { open: true, allowCreate: true, supportedTypes: ['PostgreSQL'], contextKey: 'same', provider: providerA }, global: { stubs } });
    await flushPromises();
    const vm = wrapper.vm as unknown as { openCreate: () => void; created: (id: string) => Promise<void> };
    vm.openCreate();
    const pending = vm.created('db');
    await wrapper.setProps({ provider: providerB }); await flushPromises();
    finish([{ id: 'db', name: '旧来源', databaseType: 'PostgreSQL' }]); await pending; await flushPromises();
    expect(providerB.metadata).not.toHaveBeenCalled();
    expect((wrapper.get('select[aria-label="外部数据源"]').element as HTMLSelectElement).value).toBe('');
    wrapper.unmount();
  });
  it('创建成功后重新确认可见性并选择新来源，选择主表前不返回结果', async () => {
    const provider = { list: vi.fn().mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'new', name: '新增来源', databaseType: 'PostgreSQL' }]),
    metadata: vi.fn().mockResolvedValue({ dataSourceId: 'new', tables: [{ id: 'table', name: '订单', fields: [] }] }) };
    const wrapper = mount(Picker, { props: { open: true, allowCreate: true, supportedTypes: ['PostgreSQL'], contextKey: 'scope', provider }, global: { stubs } });
    await flushPromises();
    const vm = wrapper.vm as unknown as { openCreate: () => void; created: (id: string) => Promise<void> };
    vm.openCreate(); await vm.created('new'); await flushPromises();
    expect(provider.list).toHaveBeenCalledTimes(2); expect(provider.metadata).toHaveBeenCalledWith('new');
    expect((wrapper.get('select[aria-label="外部数据源"]').element as HTMLSelectElement).value).toBe('new');
    expect(wrapper.emitted('select')).toBeUndefined();
    await wrapper.get('select[aria-label="外部主表"]').setValue('table'); await wrapper.get('[data-ok]').trigger('click');
    expect(wrapper.emitted('select')?.[0]?.[1]).toBe('table');
    wrapper.unmount();
  });
  it('创建后不可见或不支持时不读取目录也不选中', async () => {
    for (const result of [[], [{ id: 'new', name: '其他数据库', databaseType: 'MySQL' }]]) {
      const provider = { list: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce(result), metadata: vi.fn() };
      const wrapper = mount(Picker, { props: { open: true, allowCreate: true, supportedTypes: ['PostgreSQL'], contextKey: 'scope', provider }, global: { stubs } });
      await flushPromises();
      const vm = wrapper.vm as unknown as { openCreate: () => void; created: (id: string) => Promise<void> };
      vm.openCreate(); await vm.created('new');
      expect(provider.metadata).not.toHaveBeenCalled(); expect(wrapper.emitted('select')).toBeUndefined();
      expect((wrapper.get('select[aria-label="外部数据源"]').element as HTMLSelectElement).value).toBe('');
      wrapper.unmount();
    }
  });
  it('弹窗重开或创建权限撤销后丢弃旧创建结果', async () => {
    for (const change of ['reopen', 'revoke'] as const) {
      let finish!: (value: unknown) => void;
      const provider = { list: vi.fn().mockResolvedValueOnce([{ id: 'db', name: '来源', databaseType: 'PostgreSQL' }])
        .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }))
        .mockResolvedValue([{ id: 'db', name: '来源', databaseType: 'PostgreSQL' }]), metadata: vi.fn() };
      const wrapper = mount(Picker, { props: { open: true, allowCreate: true, supportedTypes: ['PostgreSQL'], contextKey: 'scope', provider }, global: { stubs } });
      await flushPromises();
      const vm = wrapper.vm as unknown as { openCreate: () => void; created: (id: string) => Promise<void> };
      vm.openCreate(); const pending = vm.created('db');
      if (change === 'reopen') { await wrapper.setProps({ open: false }); await wrapper.setProps({ open: true }); }
      else await wrapper.setProps({ allowCreate: false });
      await flushPromises(); finish([{ id: 'db', name: '来源', databaseType: 'PostgreSQL' }]); await pending; await flushPromises();
      expect(provider.metadata).not.toHaveBeenCalled();
      wrapper.unmount();
    }
  });
  it('新建弹窗开启后范围变化时拒绝旧创建事件', async () => {
    const provider = { list: vi.fn().mockResolvedValue([{ id: 'db', name: '来源', databaseType: 'PostgreSQL' }]), metadata: vi.fn() };
    const wrapper = mount(Picker, { props: { open: true, allowCreate: true, supportedTypes: ['PostgreSQL'], contextKey: 'old', provider }, global: { stubs } });
    await flushPromises();
    const vm = wrapper.vm as unknown as { openCreate: () => void; created: (id: string) => Promise<void> };
    vm.openCreate(); await wrapper.setProps({ contextKey: 'new' }); await flushPromises();
    const calls = provider.list.mock.calls.length;
    await vm.created('db'); await flushPromises();
    expect(provider.list).toHaveBeenCalledTimes(calls); expect(provider.metadata).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
