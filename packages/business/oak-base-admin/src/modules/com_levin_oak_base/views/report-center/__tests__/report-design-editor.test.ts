import type { ReportSourceCatalog } from '../../../api/report-definition-management-service';

import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { reactive } from 'vue';
import { ColorPicker, GradientPicker } from '@vben/common-ui/color-picker';
import { Badge, message, Modal } from 'ant-design-vue';

import { describe, expect, it, vi } from 'vitest';

import { addComponent, addDataset, addParameter, newReportDesign, validateReportDesign } from '../report-design';
import { projectionError, syncSingleProjection, visualProjection } from '../report-projection';
import { bindDatasetParameter, datasetParameterChoices } from '../report-filter-bindings';
import ReportExternalRelationEditor from '../report-external-relation-editor.vue';
import ReportDesignEditor from '../report-design-editor.vue';
import { reportDefinitionManagementService } from '../../../api/report-definition-management-service';

vi.mock('@vben/runtime/stores', () => ({ useUserStore: () => ({ userInfo: null }) }));

const catalog: ReportSourceCatalog = {
  sources: [
    {
      id: 'users',
      title: '用户',
      fields: [{ id: 'name', title: '姓名', type: 'STRING' }],
    },
  ],
  relations: [],
};

// 保留按钮交互，其他控件只验证设计器状态变化。
const button = {
  props: ['disabled'],
  emits: ['click'],
  template:
    '<button :disabled="disabled" @click="$emit(\'click\', $event)"><slot /></button>',
};
const stubs = {
  AAlert: { props: ['message'], template: '<div>{{ message }}</div>' },
  AButton: button,
  AInput: { inheritAttrs: false, props: ["value", "disabled"], emits: ["update:value"], template: '<input v-bind="$attrs" :value="value" :disabled="disabled" @input="$emit(&quot;update:value&quot;, $event.target.value)" />' },
  AInputNumber: { props: ['value'], emits: ['change'], template: '<input type="number" :value="value" @change="$emit(\'change\', Number($event.target.value))" />' },
  ASelect: {
    props: ['value', 'options', 'filterOption'],
    emits: ['change', 'update:value'],
    template:
      '<select :value="value" @change="$emit(\'update:value\', $event.target.value); $emit(\'change\', $event.target.value)"><option v-for="item in options" :key="item.value" :value="item.value">{{ item.label }}</option></select>',
  },
  ASwitch: { inheritAttrs: false, template: '<span />' },
  ATag: { template: '<span><slot /></span>' },
  APopconfirm: { template: '<span><slot /></span>' },
};

describe('报表可视化设计器', () => {
  it('新入口选择数据源后直接编辑，标注来源且取消恢复原报表', async()=>{
    const design=reactive(newReportDesign('多来源'));
    const before=JSON.stringify(design);
    const metadata={dataSourceId:'external',tables:[{id:'orders',name:'订单',fields:[{id:'id',name:'id',type:'STRING'}]}]};
    const provider={list:vi.fn().mockResolvedValue([{id:'external',name:'测试外部库',databaseType:'PostgreSQL'}]),metadata:vi.fn().mockResolvedValue(metadata)};
    const wrapper=mount(ReportDesignEditor,{props:{modelValue:design,catalog,allowExternalDataSources:true,externalContextKey:'actor',externalDatabaseTypes:['PostgreSQL'],externalSourceProvider:provider},global:{stubs:{...stubs,
      APopover:{template:'<div><slot/><slot name="content"/></div>'},
      AModal:{props:['open','title'],emits:['cancel'],template:'<section v-if="open"><h2><slot name="title">{{title}}</slot></h2><slot/><slot name="footer"/></section>'}}}});
    try{
      await wrapper.get('[aria-label="添加数据集"]').trigger('click');await flushPromises();
      expect(wrapper.get('.source-menu').element.firstElementChild?.textContent).toBe('请选择数据源');
      expect(provider.list).toHaveBeenCalledOnce();
      await wrapper.findAll('button').find(button=>button.text()==='测试外部库')!.trigger('click');await flushPromises();
      expect(design.datasets[0]?.dataSourceId).toBe('external');
      expect(design.datasets[0]?.root).toBe('orders');
      expect(wrapper.text()).toContain('目标数据源：测试外部库');
      expect(wrapper.text()).not.toContain('更多设置');
      await wrapper.findAll('button').find(button=>button.text()==='取消')!.trigger('click');
      expect(JSON.stringify(design)).toBe(before);
    }finally{wrapper.unmount();}
  });

  it('关联修改弹窗不接受过期上下文，取消或只读时不更改字段', async () => {
    const design = reactive(newReportDesign('修改关联'));
    const dataset = addDataset(design, 'a');
    dataset.dataSourceId = 'db';
    dataset.relations = ['r'];
    dataset.externalRelations = [{ id: 'r', leftSource: 'a', rightSource: 'b', leftField: 'old', rightField: 'id' }];
    const metadata = { dataSourceId: 'db', tables: ['a', 'b'].map((id) =>
      ({ id, name: id, fields: [{ id: 'id', name: '编号', type: 'STRING' as const }] })) };
    const dialog = { props: ['open'], emits: ['ok', 'cancel'],
      template: '<div v-if="open" class="edit-keys"><slot/><button class="apply" @click="$emit(\'ok\')"/><button class="cancel" @click="$emit(\'cancel\')"/></div>' };
    const wrapper = mount(ReportExternalRelationEditor, { props: { dataset, metadata },
      global: { stubs: { ...stubs, AModal: dialog } } });
    async function edit() {
      await wrapper.findAll('button').find((b) => b.text() === '修改关联字段')!.trigger('click');
      await wrapper.get('.edit-keys select').setValue('id');
    }
    await edit();
    await wrapper.get('.cancel').trigger('click');
    expect(dataset.externalRelations[0]?.leftField).toBe('old');
    await edit();
    await wrapper.setProps({ metadata: structuredClone(metadata) });
    expect(wrapper.find('.edit-keys').exists()).toBe(false);
    await edit();
    await wrapper.setProps({ disabled: true });
    expect(wrapper.text()).not.toContain('修改关联字段');
    expect(wrapper.find('.edit-keys').exists()).toBe(false);
    expect(dataset.externalRelations[0]?.leftField).toBe('old');
    await wrapper.setProps({ disabled: false });
    await edit();
    await wrapper.get('.apply').trigger('click');
    expect(dataset.externalRelations[0]?.leftField).toBe('id');
    wrapper.unmount();
  });

  it('无权输出字段仍可选择为筛选条件', async () => {
    const name = { id: 'name', title: '姓名', type: 'STRING' as const };
    const org = { id: 'orgId', title: '组织', type: 'ORGANIZATION' as const };
    const scoped: ReportSourceCatalog = { sources: [{ id: 'users', title: '用户', fields: [name] }],
      conditionSources: [{ id: 'users', title: '用户', fields: [name, org] }], relations: [] };
    const design = reactive(newReportDesign('字段权限'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
    dataset.filters.push({ source: 'users', name: 'orgId', operator: 'EQ', context: 'CURRENT_ORG_ID' });
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: scoped }, global: { stubs } });
    (wrapper.vm as unknown as { openDataset: (index: number) => void }).openDataset(0);
    await flushPromises();
    expect(wrapper.get('select[aria-label="展示字段"]').text()).not.toContain('组织');
    expect(wrapper.get('select[aria-label="筛选字段"]').text()).toContain('组织');
    expect(dataset.filters[0]?.name).toBe('orgId');
    dataset.filters[0] = { source: 'users', name: 'orgId', operator: 'EQ', parameter: 'organization' };
    expect(datasetParameterChoices(dataset, scoped)).toEqual(expect.arrayContaining([
      expect.objectContaining({ localKey: 'organization', type: 'ORGANIZATION' }),
    ]));
    wrapper.unmount();
  });
  it('示例预览隐藏无权输出字段但不改写草稿', () => {
    const name = { id: 'name', title: '姓名', type: 'STRING' as const };
    const org = { id: 'orgId', title: '组织', type: 'ORGANIZATION' as const };
    const scoped: ReportSourceCatalog = { sources: [{ id: 'users', title: '用户', fields: [name] }],
      conditionSources: [{ id: 'users', title: '用户', fields: [name, org] }], relations: [] };
    const design = reactive(newReportDesign('示例权限'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' },
      { source: 'users', name: 'orgId', aggregation: 'NONE' });
    addComponent(design, dataset.id);
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: scoped }, global: { stubs } });
    expect(wrapper.get('table').text()).toContain('姓名');
    expect(wrapper.get('table').text()).not.toContain('orgId');
    expect(dataset.fields).toHaveLength(2);
    wrapper.unmount();
  });
  it('示例图表保留可见维度及指标时不因另一隐藏指标而禁用', () => {
    const name = { id: 'name', title: '姓名', type: 'STRING' as const };
    const id = { id: 'id', title: '标识', type: 'STRING' as const };
    const org = { id: 'orgId', title: '组织', type: 'ORGANIZATION' as const };
    const scoped: ReportSourceCatalog = { sources: [{ id: 'users', title: '用户', fields: [name, id] }],
      conditionSources: [{ id: 'users', title: '用户', fields: [name, id, org] }], relations: [] };
    const design = reactive(newReportDesign('图表权限'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' },
      { source: 'users', name: 'id', aggregation: 'COUNT' },
      { source: 'users', name: 'orgId', aggregation: 'COUNT' });
    const chart = addComponent(design, dataset.id);
    chart.type = 'BAR';
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: scoped }, global: { stubs } });
    expect(wrapper.text()).not.toContain('无权查看此图表所需的字段');
    expect(dataset.fields).toHaveLength(3);
    wrapper.unmount();
  });
  it('图表下拉展开时 Escape 保留弹窗及输入，再按 Escape 交给弹窗处理', async () => {
    const design = reactive(newReportDesign('键盘操作')); const dataset = addDataset(design, 'users');
    const chart = addComponent(design, dataset.id); chart.title = '原图表';
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    (wrapper.vm as unknown as { openChart: (id: string) => void }).openChart(chart.id);
    await flushPromises(); chart.title = '未保存图表';
    const panel = wrapper.get(`[data-report-component-editor="${chart.id}"]`).element;
    const select = document.createElement('div'); select.className = 'ant-select ant-select-open';
    const input = document.createElement('input'); select.append(input); panel.append(select);
    input.addEventListener('keydown', () => select.classList.remove('ant-select-open'), { once: true });
    const modalKeydown = vi.fn(); panel.parentElement!.addEventListener('keydown', modalKeydown);
    const openEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    input.dispatchEvent(openEvent);
    expect(openEvent.defaultPrevented).toBe(false);
    expect(modalKeydown).not.toHaveBeenCalled();
    expect(chart.title).toBe('未保存图表');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(modalKeydown).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
  it('展开字段下拉时 Escape 不冒泡到数据集弹窗，关闭后仍允许弹窗处理', async () => {
    const design = reactive(newReportDesign('键盘操作')); const dataset = addDataset(design, 'users');
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    (wrapper.vm as unknown as { openDataset: (index: number) => void }).openDataset(0);
    await flushPromises();
    const panel = wrapper.get(`[data-report-dataset="${dataset.id}"]`).element;
    const select = document.createElement('div'); select.className = 'ant-select ant-select-open';
    const input = document.createElement('input'); select.append(input); panel.append(select);
    // 选择控件可能在事件继续冒泡前同步移除展开状态。
    input.addEventListener('keydown', () => select.classList.remove('ant-select-open'), { once: true });
    const modalKeydown = vi.fn(); panel.parentElement!.addEventListener('keydown', modalKeydown);
    const openEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    input.dispatchEvent(openEvent);
    expect(openEvent.defaultPrevented).toBe(false);
    expect(modalKeydown).not.toHaveBeenCalled();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(modalKeydown).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
  it('共享外部草稿首次打开只读取一次目录并保留已有字段', async () => {
    let finish!: (value: any) => void;
    const metadata = vi.fn().mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const design = reactive(newReportDesign('共享草稿'));
    design.datasets.push({ id: 'd', dataSourceId: 'db', root: 'table', relations: [],
      fields: [{ source: 'table', name: 'id', aggregation: 'NONE' }], filters: [] });
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, datasetOnly: true,
      allowExternalDataSources: true, externalContextKey: 'scope', externalDatabaseTypes: ['PostgreSQL'],
      externalSourceProvider: { list: vi.fn(), metadata } }, global: { stubs } });
    const editor = wrapper.vm as unknown as { openDataset: (index: number) => void; catalogFor: (value: typeof design.datasets[number]) => ReportSourceCatalog };
    editor.openDataset(0);
    await Promise.resolve();
    expect(metadata).toHaveBeenCalledTimes(1);
    finish({ dataSourceId: 'db', tables: [{ id: 'table', name: '用户表', fields: [{ id: 'id', name: '标识', type: 'STRING' }] }] });
    await flushPromises();
    expect(editor.catalogFor(design.datasets[0]!).sources[0]?.title).toBe('用户表');
    expect(design.datasets[0]!.fields[0]?.name).toBe('id');
    wrapper.unmount();
  });
  it('选择器与已有目录共用队列，切换或取消后跳过旧来源，失败后仍能重选', async () => {
    let release!: () => void;
    const hold = new Promise<void>((resolve) => { release = resolve; });
    const metadata = vi.fn(async (id: string) => {
      if (id === 'existing') await hold;
      if (id === 'broken') throw new Error('目录不可用');
      return { dataSourceId: id, tables: [{ id: 'table', name: id + '表', fields: [] }] };
    });
    const list = vi.fn(async () => ['first', 'broken', 'latest'].map((id) => ({ id, name: id, databaseType: 'PostgreSQL' as const })));
    const design = reactive(newReportDesign('选择来源'));
    addDataset(design, 'users');
    design.datasets.push({ id: 'd2', dataSourceId: 'existing', root: 'table', relations: [], fields: [], filters: [] });
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, allowExternalDataSources: true,
      externalContextKey: 'one', externalDatabaseTypes: ['PostgreSQL'], externalSourceProvider: { list, metadata } },
      global: { stubs: { ...stubs, QuickCreate: true, AModal: { props: ['open'], emits: ['cancel'],
        template: '<div><slot/><button v-if="open" data-picker-cancel @click="$emit(&quot;cancel&quot;)">取消</button></div>' } } } });
    const editor = wrapper.vm as unknown as { openDataset: (index: number) => void };
    editor.openDataset(0); await flushPromises();
    const open = async () => {
      await wrapper.findAll('button').find((item) => item.text() === '选择外部数据源')!.trigger('click');
      await flushPromises();
    };
    await open();
    const choose = (id: string) => wrapper.get('select[aria-label="外部数据源"]').setValue(id);
    await choose('first');
    await wrapper.findAll('[data-picker-cancel]').at(-1)!.trigger('click');
    await open();
    await choose('first'); await choose('broken'); await flushPromises();
    expect(metadata.mock.calls).toEqual([['existing']]);
    release(); await flushPromises();
    expect(metadata.mock.calls).toEqual([['existing'], ['broken']]);
    await choose('latest'); await flushPromises();
    expect(wrapper.get('select[aria-label="外部主表"]').text()).toContain('latest表');
    expect(design.datasets[0]!.root).toBe('users');
    expect(wrapper.emitted('external-loading')?.map((event) => event[0])).toEqual([true, false, true, false]);
    wrapper.unmount();
  });
  it('外部目录加载及排队刷新期间阻止已保存预览', async () => {
    let finishOld!: (value: any) => void; let finishNew!: (value: any) => void;
    const metadata = vi.fn().mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }))
      .mockReturnValueOnce(new Promise((resolve) => { finishNew = resolve; }));
    const design = reactive(newReportDesign('目录加载'));
    design.datasets.push({ id: 'd', dataSourceId: 'db', root: 'table', relations: [], fields: [], filters: [] });
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, allowSavedDataPreview: true,
      allowExternalDataSources: true, externalContextKey: 'scope', externalDatabaseTypes: ['PostgreSQL'],
      externalSourceProvider: { list: vi.fn(), metadata } }, global: { stubs } });
    (wrapper.vm as unknown as { openDataset: (index: number) => void }).openDataset(0);
    await Promise.resolve(); await wrapper.vm.$nextTick();
    const preview = wrapper.get('[aria-label="预览数据集 1 的已保存数据"]');
    expect(metadata).toHaveBeenCalledTimes(1);
    expect(preview.attributes('disabled')).toBeDefined();
    await preview.trigger('click'); expect(wrapper.emitted('preview-saved-dataset')).toBeUndefined();
    finishOld({ dataSourceId: 'db', tables: [] }); await flushPromises();
    expect(metadata).toHaveBeenCalledTimes(2); expect(preview.attributes('disabled')).toBeDefined();
    finishNew({ dataSourceId: 'db', tables: [] }); await flushPromises();
    expect(preview.attributes('disabled')).toBeUndefined();
    await preview.trigger('click'); expect(wrapper.emitted('preview-saved-dataset')?.[0]).toEqual(['d']);
    expect(wrapper.emitted('external-loading')?.map((event) => event[0])).toEqual([true, false]);
    wrapper.unmount();
  });
  it('显式系统来源显示本地名称与字段，不请求外部目录', async () => {
    const metadata = vi.fn();
    const design = reactive(newReportDesign('旧本地报表')); const dataset = addDataset(design, 'users');
    dataset.dataSourceId = '__system__';
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, allowExternalDataSources: true,
      externalContextKey: 'scope', externalDatabaseTypes: ['PostgreSQL'], externalSourceProvider: { list: vi.fn(), metadata } }, global: { stubs } });
    (wrapper.vm as unknown as { openDataset: (index: number) => void }).openDataset(0); await flushPromises();
    expect(wrapper.text()).toContain('用户'); expect(wrapper.text()).not.toContain('外部数据源目录不可用');
    expect(wrapper.text()).not.toContain('切换到本项目'); expect(metadata).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('显式系统来源混入外部关联时提示错误并阻止保存', async () => {
    const design = reactive(newReportDesign('错误来源')); const dataset = addDataset(design, 'users');
    dataset.dataSourceId = '__system__'; dataset.externalRelations = [{ id: 'bad' } as any];
    dataset.fields = [{ source: 'users', name: 'name', aggregation: 'NONE' }];
    const warning = vi.spyOn(message, 'warning').mockImplementation(() => ({}) as any);
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const vm = wrapper.vm as unknown as { openDataset: (index: number) => void; closeDataset: (save: boolean) => void };
    vm.openDataset(0); await flushPromises(); expect(wrapper.text()).toContain('本地数据集不能包含外部关联');
    vm.closeDataset(true); expect(warning).toHaveBeenCalledWith('本地数据集不能包含外部关联');
    warning.mockRestore(); wrapper.unmount();
  });
  it('外部能力未验收时不展示外部数据源入口', async () => {
    const design = reactive(newReportDesign('默认关闭')); addDataset(design, 'users');
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    (wrapper.vm as unknown as { openDataset: (index: number) => void }).openDataset(0); await flushPromises();
    expect(wrapper.text()).not.toContain('选择外部数据源');
    wrapper.unmount();
  });
  it('缺少身份上下文键时即使开关打开也不提供外部入口', async () => {
    const design = reactive(newReportDesign('缺少上下文')); addDataset(design, 'users');
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, allowExternalDataSources: true }, global: { stubs } });
    (wrapper.vm as unknown as { openDataset: (index: number) => void }).openDataset(0); await flushPromises();
    expect(wrapper.text()).not.toContain('选择外部数据源');
    wrapper.unmount();
  });
  it('后端未给出已验收数据库类型时不提供外部入口', async () => {
    const design = reactive(newReportDesign('缺少类型')); addDataset(design, 'users');
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, allowExternalDataSources: true, externalContextKey: 'scope' }, global: { stubs } });
    (wrapper.vm as unknown as { openDataset: (index: number) => void }).openDataset(0); await flushPromises();
    expect(wrapper.text()).not.toContain('选择外部数据源');
    wrapper.unmount();
  });
  it('正式门禁关闭时已有外部定义也不会读取外部目录', async () => {
    const spy = vi.spyOn(reportDefinitionManagementService, 'designDataSourceMetadata');
    const design = reactive(newReportDesign('门禁'));
    design.datasets.push({ id: 'd', dataSourceId: 'db', root: 'external', relations: [], fields: [], filters: [] });
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, allowExternalDataSources: false, externalContextKey: 'test' }, global: { stubs } });
    await flushPromises(); expect(spy).not.toHaveBeenCalled();
    const editor = wrapper.vm as unknown as { catalogFor: (value: typeof design.datasets[number]) => ReportSourceCatalog };
    expect(editor.catalogFor(design.datasets[0]!).sources).toEqual([]);
    wrapper.unmount(); spy.mockRestore();
  });
  it('明确区分页面可编辑筛选与当前用户固定条件', async () => {
    const design = reactive(newReportDesign('筛选来源')); const dataset = addDataset(design, 'users');
    dataset.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'condition1' });
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const editor = wrapper.vm as unknown as { openDataset: (index: number) => void; setFilterValue: (d: typeof dataset, f: typeof dataset.filters[number], value: string) => void };
    editor.openDataset(0); await flushPromises();
    expect(wrapper.text()).toContain('页面查询条件');
    editor.setFilterValue(design.datasets[0]!, design.datasets[0]!.filters[0]!, 'CURRENT_USER_NAME'); await flushPromises();
    expect(wrapper.text()).toContain('固定条件');
    expect(dataset.filters[0]).toMatchObject({ context: 'CURRENT_USER_NAME', operator: 'EQ' });
    expect(dataset.filters[0]?.parameter).toBeUndefined();
    expect(wrapper.get('[aria-label="筛选操作符"]').attributes('disabled')).toBeDefined();
    for (const context of ['CURRENT_USER_LOGIN_NAME', 'CURRENT_USER_NICKNAME', 'CURRENT_USER_EMAIL', 'CURRENT_USER_TELEPHONE']) {
      editor.setFilterValue(design.datasets[0]!, design.datasets[0]!.filters[0]!, context);
      expect(dataset.filters[0]?.context).toBe(context); expect(dataset.filters[0]?.parameter).toBeUndefined();
    }
    wrapper.unmount();
  });
  it('普通字段可配置固定值并按类型控制比较符', async () => {
    const typed: ReportSourceCatalog = { sources: [{ id: 'users', title: '用户', fields: [
      { id: 'name', title: '姓名', type: 'STRING' }, { id: 'age', title: '年龄', type: 'INTEGER' },
      { id: 'enabled', title: '启用', type: 'BOOLEAN' },
    ] }], relations: [] };
    const design = reactive(newReportDesign('固定值')); const dataset = addDataset(design, 'users');
    dataset.filters.push({ source: 'users', name: 'age', operator: 'GE', parameter: 'condition1' });
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: typed }, global: { stubs } });
    const editor = wrapper.vm as unknown as { openDataset: (index: number) => void };
    editor.openDataset(0); await flushPromises();
    await wrapper.get('select[aria-label="筛选值来源"]').setValue('FIXED');
    expect(dataset.filters[0]).toMatchObject({ literal: '', operator: 'GE' });
    expect(dataset.filters[0]?.parameter).toBeUndefined();
    expect(wrapper.find('[aria-label="筛选固定值"]').exists()).toBe(true);
    await wrapper.get('[aria-label="筛选固定值"]').setValue('42');
    expect(dataset.filters[0]?.literal).toBe('42');
    expect(wrapper.get('[aria-label="筛选操作符"]').attributes('disabled')).toBeUndefined();
    wrapper.getComponent<typeof import('ant-design-vue').Select>('[aria-label="筛选操作符"]').vm.$emit('update:value', 'LE');
    expect(dataset.filters[0]?.operator).toBe('LE');
    await wrapper.get('select[aria-label="筛选字段"]').setValue('users:name');
    await wrapper.get('select[aria-label="筛选值来源"]').setValue('FIXED');
    expect(dataset.filters[0]?.operator).toBe('EQ');
    expect(wrapper.get('[aria-label="筛选操作符"]').attributes('disabled')).toBeUndefined();
    await wrapper.get('select[aria-label="筛选字段"]').setValue('users:enabled');
    await wrapper.get('select[aria-label="筛选值来源"]').setValue('FIXED');
    expect(wrapper.find('select[aria-label="筛选固定值"]').exists()).toBe(true);
    await wrapper.setProps({ disabled: true });
    expect(wrapper.get('[aria-label="筛选固定值"]').attributes('disabled')).toBeDefined();
    wrapper.getComponent<typeof import('ant-design-vue').Select>('[aria-label="筛选固定值"]').vm.$emit('update:value', 'true');
    wrapper.getComponent<typeof import('ant-design-vue').Select>('[aria-label="筛选值来源"]').vm.$emit('change', 'PARAMETER');
    await flushPromises();
    expect(dataset.filters[0]?.literal).toBe('');
    expect(dataset.filters[0]?.parameter).toBeUndefined();
    wrapper.unmount();
  });
  it('无范围关闭权限的设计者仍可添加普通字段条件并选择当前用户固定值', async () => {
    const scoped: ReportSourceCatalog = { ...catalog, scopeConditionPermissions: { canDisableTenant: false, canDisableOrganization: false },
      sources: [{ ...catalog.sources[0]!, scopeCapabilities: { tenant: true, organization: true } }] };
    const design = reactive(newReportDesign('普通设计者')); addDataset(design, 'users');
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: scoped }, global: { stubs } });
    (wrapper.vm as unknown as { openDataset: (index: number) => void }).openDataset(0); await flushPromises();
    await wrapper.findAll('button').find((item) => item.text() === '添加筛选')!.trigger('click');
    await wrapper.get('select[aria-label="筛选值来源"]').setValue('CURRENT_USER_NAME');
    expect(design.datasets[0]!.filters[0]).toMatchObject({ source: 'users', name: 'name', context: 'CURRENT_USER_NAME', operator: 'EQ' });
    expect(wrapper.get('[aria-label="关闭租户条件 users"]').attributes('disabled')).toBeDefined();
    expect(wrapper.get('[aria-label="关闭组织条件 users"]').attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });
  it('切换至布尔筛选字段时清理大小比较并提供集合和空判', () => {
    const typed: ReportSourceCatalog = { relations: [], sources: [{ id: 'users', title: '用户', fields: [
      { id: 'name', title: '名称', type: 'STRING' }, { id: 'enabled', title: '启用', type: 'BOOLEAN' },
    ] }] };
    const design = reactive(newReportDesign('字段操作符')); const dataset = addDataset(design, 'users');
    dataset.filters.push({ source: 'users', name: 'name', operator: 'GE', parameter: 'condition1' });
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: typed }, global: { stubs } });
    const editor = wrapper.vm as unknown as { changeFilterField: (d: typeof dataset, f: typeof dataset.filters[number], value: string) => void;
      filterOperatorOptions: (d: typeof dataset, f: typeof dataset.filters[number]) => Array<{ value: string }> };
    editor.changeFilterField(dataset, dataset.filters[0]!, 'users:enabled');
    expect(dataset.filters[0]?.operator).toBe('EQ');
    expect(editor.filterOperatorOptions(dataset, dataset.filters[0]!).map((item) => item.value)).toEqual(['EQ','NE','ONE_OF','NOT_IN','IS_NULL','NOT_NULL']);
    wrapper.unmount();
  });
  it('第二个数据集切换折线和柱状图仍使用原字段和筛选，取消装饰切换可恢复', async () => {
    const design = reactive(newReportDesign('图表切换'));
    addDataset(design, 'users');
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ fieldId: 'category', source: 'users', name: 'name', aggregation: 'NONE' },
      { fieldId: 'count', source: 'users', name: 'name', aggregation: 'COUNT' });
    const chart = addComponent(design, dataset.id);
    chart.type = 'BAR'; chart.selectedFields = ['category', 'count'];
    chart.chartSelection = { multiDimension: false, dimensionCandidates: ['category'], metricCandidates: ['count'],
      defaultDimensions: ['category'], defaultMetrics: ['count'] };
    const own = addParameter(design); own.owner = chart.id;
    const shared = addParameter(design);
    chart.bindings = { name: own.key, period: shared.key };
    const before = JSON.stringify(design);
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    try {
      const vm = wrapper.vm as unknown as { openChart: (id: string) => void; closeChart: (save: boolean) => void };
      vm.openChart(chart.id); await flushPromises();
      await wrapper.get('[data-visual-kind="LINE"]').trigger('click');
      expect(chart.type).toBe('BAR');
      await wrapper.get('[data-example="line-smooth"]').trigger('click');
      expect(chart.type).toBe('LINE');
      expect(chart.visual?.lineVariant).toBe('line-smooth');
      expect(chart.dataset).toBe(dataset.id);
      expect(chart.selectedFields).toEqual(['category', 'count']);
      expect(chart.chartSelection?.defaultMetrics).toEqual(['count']);
      expect(chart.bindings).toEqual({ name: own.key, period: shared.key });
      await wrapper.get('[data-visual-kind="BAR"]').trigger('click');
      await wrapper.get('[data-example="bar-simple"]').trigger('click');
      expect(chart.type).toBe('BAR');
      expect(chart.visual?.lineVariant).toBeUndefined();
      expect(chart.selectedFields).toEqual(['category','count']);
      await wrapper.get('[data-visual-kind="DECORATION"]').trigger('click');
      expect(design.parameters.map((p) => p.key)).toEqual([shared.key]);
      vm.closeChart(false);
      expect(JSON.stringify(design)).toBe(before);
    } finally { wrapper.unmount(); }
  });
  it('切换本地来源时清除旧数据集参数映射与图表绑定', async () => {
    const design = reactive(newReportDesign('切换来源')); const dataset = addDataset(design, 'users');
    dataset.fields.push({ fieldId: 'field1', source: 'users', name: 'name', aggregation: 'NONE' });
    dataset.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'condition1' });
    dataset.parameterBindings = { condition1: 'pageFilter' };
    const chart = addComponent(design, dataset.id); chart.bindings = { condition1: 'pageFilter' }; chart.selectedFields = ['field1'];
    const privateParameter = addParameter(design); privateParameter.owner = chart.id;
    const sharedParameter = addParameter(design);
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy() {}, update() {} }));
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const editor = wrapper.vm as unknown as { confirmRootChange: (value: typeof dataset, root: string) => void };
    editor.confirmRootChange(dataset, 'other');
    expect(dataset.parameterBindings).toEqual({ condition1: 'pageFilter' });
    await confirm.mock.calls[0]![0].onOk?.(() => {});
    expect(dataset.parameterBindings).toBeUndefined(); expect(dataset.filters).toEqual([]);
    expect(chart.bindings).toEqual({}); expect(chart.selectedFields).toEqual([]);
    expect(design.parameters.some((item) => item.key === privateParameter.key)).toBe(false);
    expect(design.parameters.some((item) => item.key === sharedParameter.key)).toBe(true);
    confirm.mockRestore(); wrapper.unmount();
  });
  it('外部目录按数据集隔离，即使关联标识重复也不串用', async () => {
    const metadata = (id: string) => ({ dataSourceId: id, tables: [
      { id: `${id}a`, name: '主表', fields: [{ id: 'id', name: '标识', type: 'STRING' as const }] },
      { id: `${id}b`, name: '从表', fields: [{ id: 'id', name: '标识', type: 'STRING' as const }] },
    ] });
    const spy = vi.spyOn(reportDefinitionManagementService, 'designDataSourceMetadata').mockImplementation(async (id) => metadata(id));
    const design = reactive(newReportDesign('独立目录'));
    for (const id of ['one', 'two']) design.datasets.push({ id, dataSourceId: id, root: `${id}a`, fields: [], filters: [], relations: ['r1'],
      externalRelations: [{ id: 'r1', leftSource: `${id}a`, leftField: 'id', rightSource: `${id}b`, rightField: 'id' }] });
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, allowExternalDataSources: true, externalDatabaseTypes: ['PostgreSQL'], externalContextKey: 'test' }, global: { stubs: { ...stubs, ReportExternalDatasetPicker: true } } });
    await flushPromises();
    const editor = wrapper.vm as unknown as { catalogFor: (value: typeof design.datasets[number]) => ReportSourceCatalog;
      filterValueOptions: (value: typeof design.datasets[number], filter: { source: string; name: string; operator: string }) => Array<{ value: string }> };
    expect(editor.catalogFor(design.datasets[0]!).relations[0]?.rightSource).toBe('oneb');
    expect(editor.catalogFor(design.datasets[1]!).relations[0]?.rightSource).toBe('twob');
    const options = editor.filterValueOptions(design.datasets[0]!, { source: 'onea', name: 'id', operator: 'EQ' }).map((item) => item.value);
    expect(options).toContain('CURRENT_ORG_ID'); expect(options).toContain('AUTHORIZED_ORG_IDS');
    expect(options).toContain('CURRENT_USER_EMAIL');
    wrapper.unmount(); spy.mockRestore();
  });
  it('重新打开外部数据集时旧元数据响应不能覆盖新目录', async () => {
    let finishOld!: (value: Awaited<ReturnType<typeof reportDefinitionManagementService.designDataSourceMetadata>>) => void;
    let finishNew!: (value: Awaited<ReturnType<typeof reportDefinitionManagementService.designDataSourceMetadata>>) => void;
    const spy = vi.spyOn(reportDefinitionManagementService, 'designDataSourceMetadata')
      .mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }))
      .mockReturnValueOnce(new Promise((resolve) => { finishNew = resolve; }));
    const design = reactive(newReportDesign('外部目录'));
    design.datasets.push({ id: 'd', dataSourceId: 'db', root: 'table', relations: [], fields: [], filters: [] });
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, allowExternalDataSources: true, externalDatabaseTypes: ['PostgreSQL'], externalContextKey: 'one' }, global: { stubs: { ...stubs, ReportExternalDatasetPicker: true } } });
    const editor = wrapper.vm as unknown as { openDataset: (index: number) => void; catalogFor: (value: typeof design.datasets[number]) => ReportSourceCatalog };
    editor.openDataset(0);
    await Promise.resolve();
    finishOld({ dataSourceId: 'db', tables: [{ id: 'table', name: '旧名称', fields: [] }] }); await flushPromises();
    finishNew({ dataSourceId: 'db', tables: [{ id: 'table', name: '新名称', fields: [] }] }); await flushPromises();
    expect(editor.catalogFor(design.datasets[0]!).sources[0]?.title).toBe('新名称');
    wrapper.unmount(); spy.mockRestore();
  });
  it('外部能力开启时为数据集单独选择来源并清理本地范围', async () => {
    const design = reactive(newReportDesign('外部数据'));
    addDataset(design, 'users');
    const picker = { name: 'ReportExternalDatasetPicker', props: ['open'], emits: ['select', 'cancel'], template: '<div />' };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, allowExternalDataSources: true, externalDatabaseTypes: ['PostgreSQL'], externalContextKey: 'test' }, global: { stubs: { ...stubs, ReportExternalDatasetPicker: picker } } });
    (wrapper.vm as unknown as { openDataset: (index: number) => void }).openDataset(0); await flushPromises();
    // 使用第一个数据集中的外部入口，不依赖默认本地来源顺序。
    const first = wrapper.findAll('button').find((item) => item.text() === '选择外部数据源');
    expect(first).toBeDefined(); await first!.trigger('click');
    const metadata = { dataSourceId: 'db', tables: [{ id: 'externalTable', name: '订单', description: '订单表', fields: [{ id: 'name', name: '名称', type: 'STRING' }] }] };
    wrapper.findComponent(picker).vm.$emit('select', metadata, 'externalTable'); await flushPromises();
    const dataset = design.datasets.find((item) => item.dataSourceId === 'db')!;
    expect(dataset).toMatchObject({ root: 'externalTable', fields: [], filters: [], relations: [] });
    expect(dataset.scopeConditions).toBeUndefined();
    const editor = wrapper.vm as unknown as { catalogFor: (value: typeof dataset) => ReportSourceCatalog; closeDataset: (save: boolean) => void };
    expect(editor.catalogFor(dataset).sources[0]).toMatchObject({ title: '订单', description: '订单表' });
    await wrapper.findAll('[data-report-dataset] button').find((item) => item.text() === '添加字段')!.trigger('click');
    editor.closeDataset(true);
    expect(dataset.fields[0]?.fieldId).toBe('field1');
    wrapper.unmount();
  });
  it.each([true, false])('重选同一外部来源和主表时仅刷新目录，保留配置 datasetOnly=%s', async (datasetOnly) => {
    const design = reactive(newReportDesign('重新选择'));
    const dataset = addDataset(design, 'orders');
    Object.assign(dataset, { dataSourceId: 'db', limit: 20, parameterBindings: { name: 'shared' },
      filters: [{ source: 'orders', name: 'name', operator: 'EQ', parameter: 'name' }],
      fields: [{ fieldId: 'total', source: 'orders', name: 'amount', aggregation: 'SUM', sort: 'DESC' }] });
    const chart = addComponent(design, dataset.id); chart.selectedFields = ['total'];
    const metadata = { dataSourceId: 'db', tables: [{ id: 'orders', name: '订单', fields: [
      { id: 'name', name: '名称', type: 'STRING' }, { id: 'amount', name: '金额', type: 'DECIMAL' }] }] };
    const provider = { list: vi.fn(), metadata: vi.fn().mockResolvedValue(metadata) };
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy() {}, update() {} }));
    const picker = { name: 'ReportExternalDatasetPicker', props: ['open', 'currentSourceId', 'currentRoot'], emits: ['select'], template: '<div />' };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, datasetOnly, allowExternalDataSources: true,
      externalSourceProvider: provider, externalDatabaseTypes: ['PostgreSQL'], externalContextKey: 'test' },
      global: { stubs: { ...stubs, ReportExternalDatasetPicker: picker } } });
    try {
      const vm = wrapper.vm as unknown as { openDataset: (i: number) => void; catalogFor: (d: typeof dataset) => ReportSourceCatalog };
      vm.openDataset(0); await flushPromises();
      const before = JSON.stringify(design);
      await wrapper.findAll('button').find((item) => item.text() === '选择外部数据源')!.trigger('click');
      const dialog = wrapper.findComponent(picker);
      expect(dialog.props()).toMatchObject({ currentSourceId: 'db', currentRoot: 'orders' });
      dialog.vm.$emit('select', { ...metadata, tables: [{ ...metadata.tables[0], name: '最新订单' }] }, 'orders');
      await flushPromises();
      expect(confirm).not.toHaveBeenCalled();
      expect(dialog.props('open')).toBe(false);
      expect(vm.catalogFor(dataset).sources[0]?.title).toBe('最新订单');
      expect(JSON.stringify(design)).toBe(before);
    } finally { confirm.mockRestore(); wrapper.unmount(); }
  });

  it('更换外部数据源须确认，并清除旧字段及依赖图表绑定', async () => {
    const design = reactive(newReportDesign('切换'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ fieldId: 'field1', source: 'users', name: 'name', aggregation: 'NONE' });
    const chart = addComponent(design, dataset.id); chart.bindings = { p: 'old' }; chart.selectedFields = ['field1'];
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy() {}, update() {} }));
    const picker = { name: 'ReportExternalDatasetPicker', props: ['open'], emits: ['select', 'cancel'], template: '<div />' };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, allowExternalDataSources: true, externalDatabaseTypes: ['PostgreSQL'], externalContextKey: 'test' }, global: { stubs: { ...stubs, ReportExternalDatasetPicker: picker } } });
    (wrapper.vm as unknown as { openDataset: (index: number) => void }).openDataset(0); await flushPromises();
    await wrapper.findAll('button').find((item) => item.text() === '选择外部数据源')!.trigger('click');
    wrapper.findComponent(picker).vm.$emit('select', { dataSourceId: 'db', tables: [{ id: 'externalTable', name: '订单', fields: [] }] }, 'externalTable');
    expect(dataset.root).toBe('users');
    await confirm.mock.calls[0]![0].onOk?.(() => {});
    expect(dataset.root).toBe('externalTable'); expect(dataset.fields).toEqual([]);
    expect(chart.selectedFields).toEqual([]); expect(chart.bindings).toEqual({});
    confirm.mockRestore(); wrapper.unmount();
  });
  it('关闭后重新打开同一选择器，旧的换表确认不能清除草稿', async () => {
    const design = reactive(newReportDesign('关闭后重新选择'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy() {}, update() {} }));
    const picker = { name: 'ReportExternalDatasetPicker', props: ['open'], emits: ['select', 'cancel'], template: '<div />' };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, allowExternalDataSources: true,
      externalDatabaseTypes: ['PostgreSQL'], externalContextKey: 'one' }, global: { stubs: { ...stubs, ReportExternalDatasetPicker: picker } } });
    try {
      (wrapper.vm as unknown as { openDataset: (index: number) => void }).openDataset(0);
      await flushPromises();
      const button = wrapper.findAll('button').find((item) => item.text() === '选择外部数据源')!;
      await button.trigger('click');
      const dialog = wrapper.findComponent(picker);
      const before = JSON.stringify(design);
      dialog.vm.$emit('select', { dataSourceId: 'old', tables: [{ id: 'orders', name: '订单', fields: [] }] }, 'orders');
      dialog.vm.$emit('cancel');
      await button.trigger('click');
      await confirm.mock.calls[0]![0].onOk?.(() => {});
      await flushPromises();
      expect(dialog.props('open')).toBe(true);
      expect(JSON.stringify(design)).toBe(before);
    } finally { confirm.mockRestore(); wrapper.unmount(); }
  });

  it('确认切换来源时若身份范围已变，不再修改原数据集', async () => {
    const design = reactive(newReportDesign('切换'));
    const dataset = addDataset(design, 'users'); dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy() {}, update() {} }));
    const picker = { name: 'ReportExternalDatasetPicker', props: ['open'], emits: ['select', 'cancel'], template: '<div />' };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, allowExternalDataSources: true, externalDatabaseTypes: ['PostgreSQL'], externalContextKey: 'one' }, global: { stubs: { ...stubs, ReportExternalDatasetPicker: picker } } });
    (wrapper.vm as unknown as { openDataset: (index: number) => void }).openDataset(0); await flushPromises();
    await wrapper.findAll('button').find((item) => item.text() === '选择外部数据源')!.trigger('click');
    wrapper.findComponent(picker).vm.$emit('select', { dataSourceId: 'db', tables: [{ id: 'externalTable', name: '订单', fields: [] }] }, 'externalTable');
    await wrapper.setProps({ externalContextKey: 'two' });
    await confirm.mock.calls[0]![0].onOk?.(() => {});
    expect(dataset.root).toBe('users'); expect(dataset.dataSourceId).toBeUndefined();
    confirm.mockRestore(); wrapper.unmount();
  });
  it('按服务端权限控制默认租户与组织条件的关闭和恢复', async () => {
    const scoped: ReportSourceCatalog = { relations: [], scopeConditionPermissions: { canDisableTenant: false, canDisableOrganization: true },
      sources: [{ ...catalog.sources[0]!, scopeCapabilities: { tenant: true, organization: true } }] };
    const design = reactive(newReportDesign('范围'));
    const dataset = addDataset(design, 'users');
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: scoped }, global: { stubs } });
    (wrapper.vm as unknown as { openDataset: (index: number) => void }).openDataset(0);
    await flushPromises();
    expect(dataset.scopeConditions).toEqual([{ source: 'users', kind: 'TENANT', enabled: true }, { source: 'users', kind: 'ORGANIZATION', enabled: true }]);
    expect(wrapper.get('[aria-label="关闭租户条件 users"]').attributes('disabled')).toBeDefined();
    design.datasets[0]!.scopeConditions![0]!.enabled = false;
    await flushPromises();
    expect(wrapper.get('[aria-label="恢复租户条件 users"]').attributes('disabled')).toBeUndefined();
    await wrapper.get('[aria-label="恢复租户条件 users"]').trigger('click');
    expect(dataset.scopeConditions?.[0]?.enabled).toBe(true);
    await wrapper.get('[aria-label="关闭组织条件 users"]').trigger('click');
    expect(dataset.scopeConditions?.[1]?.enabled).toBe(false);
    await wrapper.get('[aria-label="恢复组织条件 users"]').trigger('click');
    expect(dataset.scopeConditions?.[1]?.enabled).toBe(true);
    wrapper.unmount();
  });
  it('共享数据集显示引用版本，可转换为本报表独立数据集', async () => {
    const design = reactive(newReportDesign('引用'));
    const dataset = addDataset(design, 'users');
    dataset.sharedDatasetId = 'shared-id'; dataset.sharedDatasetVersion = 3;
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    expect(wrapper.text()).toContain('引用 · 版本 3');
    expect(wrapper.find('[aria-label="编辑数据集 1"]').exists()).toBe(false);
    await wrapper.get('[aria-label="复制到本报表 1"]').trigger('click');
    expect(dataset.sharedDatasetId).toBeUndefined();
    expect(dataset.sharedDatasetVersion).toBeUndefined();
    expect(wrapper.find('[aria-label="编辑数据集 1"]').exists()).toBe(true);
    wrapper.unmount();
  });
  it('共享数据集编辑模式只展示数据集并禁止增删其他数据集', () => {
    const design = reactive(newReportDesign('共享数据集'));
    addDataset(design, 'users');
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, datasetOnly: true }, global: { stubs } });
    expect(wrapper.find('.design-canvas').exists()).toBe(false);
    expect(wrapper.find('[aria-label="添加数据集"]').exists()).toBe(false);
    expect(wrapper.find('[aria-label="删除数据集 1"]').exists()).toBe(false);
    const editor = wrapper.vm as unknown as { openDataset: (index: number) => void; isDatasetEditing: () => boolean };
    editor.openDataset(0);
    expect(editor.isDatasetEditing()).toBe(true);
    wrapper.unmount();
  });
  it('共享数据集完成时通过 v-model 交付当前外部来源和字段', () => {
    const design = reactive(newReportDesign('共享数据集'));
    const dataset = addDataset(design, 'users');
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, datasetOnly: true, 'onUpdate:modelValue': () => {} }, global: { stubs } });
    const editor = wrapper.vm as unknown as { openDataset: (index: number) => void; closeDataset: (save: boolean) => void };
    editor.openDataset(0);
    dataset.dataSourceId = 'external-db'; dataset.root = 'base_user';
    dataset.fields = [{ source: 'base_user', name: 'id', aggregation: 'NONE' }];
    editor.closeDataset(true);
    expect(wrapper.emitted('update:modelValue')?.[0]?.[0]).toMatchObject({ datasets: [{ dataSourceId: 'external-db', root: 'base_user', fields: [{ name: 'id' }] }] });
    wrapper.unmount();
  });
  it('数据源与字段选项包含可用描述，缺省时保留名称', () => {
    const described: ReportSourceCatalog = { relations: [], sources: [{ id: 'users', title: '用户', description: '内部用户', fields: [
      { id: 'name', title: '姓名', description: '显示名称', type: 'STRING' },
      { id: 'id', title: '标识', type: 'STRING' },
    ] }] };
    const design = reactive(newReportDesign('说明'));
    const dataset = addDataset(design, 'users');
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: described }, global: { stubs } });
    const editor = wrapper.vm as unknown as { sources: Array<{ label: string }>; fieldOptions: (value: typeof dataset) => Array<{ label: string }> };
    expect(editor.sources[0]?.label).toBe('用户（内部用户）');
    expect(editor.fieldOptions(dataset).map((item) => item.label)).toEqual(['用户 / 姓名（显示名称）', '用户 / 标识']);
    wrapper.unmount();
  });
  it('首次设置图表全局圆角立即更新设计预览', async () => {
    const design = reactive(newReportDesign('样式'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
    addComponent(design, dataset.id);
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const editor = wrapper.vm as unknown as { setDefaultSpacing: (kind: 'chart', side: 'radius', value: number) => void };
    editor.setDefaultSpacing('chart', 'radius', 13);
    await flushPromises();
    expect(wrapper.get('.design-canvas .design-preview-card').attributes('style')).toContain('border-radius: 0.8125rem');
    wrapper.unmount();
  });
  it('取消筛选设置时恢复原有标题布局', () => {
    const design = reactive(newReportDesign('筛选'));
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const editor = wrapper.vm as unknown as { openFilters: () => void; closeFilters: (save: boolean) => void };
    editor.openFilters();
    design.filterLayout = { label: 'PLACEHOLDER', direction: 'HORIZONTAL' };
    editor.closeFilters(false);
    expect(design.filterLayout).toBeUndefined();
    wrapper.unmount();
  });
  it('占位模式下设计预览仍展示必填时间粒度标题', () => {
    const design = reactive(newReportDesign('筛选'));
    design.parameters.push({ key: 'grain', title: '统计周期', type: 'TIME_GRAIN', required: true, requiredForAll: true });
    design.filterLayout = { label: 'PLACEHOLDER', direction: 'HORIZONTAL' };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const preview = wrapper.findAll('[aria-label="页面筛选条件预览"]')[0]!;
    expect(preview.text()).toContain('统计周期（必填）');
    expect(preview.get('[aria-label="统计周期"]').attributes('placeholder')).toBe('保存后可使用');
    wrapper.unmount();
  });
  it('取消数据集编辑恢复名称、备注和字段配置', () => {
    const design = reactive(newReportDesign('取消数据集'));
    const dataset = addDataset(design, 'users');
    dataset.title = '原名称'; dataset.remark = '原备注';
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
    const before = JSON.stringify(design);
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const editor = wrapper.vm as unknown as { openDataset: (index: number) => void; closeDataset: (save: boolean) => void };
    editor.openDataset(0);
    dataset.title = '临时修改'; dataset.remark = '临时备注'; dataset.fields.splice(0, 1);
    editor.closeDataset(false);
    expect(JSON.stringify(design)).toBe(before);
    wrapper.unmount();
  });

  it('新图表切换三个设置页，重新打开回到基本样式并隐藏历史分析入口', async () => {
    const design = reactive(newReportDesign('部门分析'));
    const wrapper = mount(ReportDesignEditor, { props: { modelValue: design, catalog }, global: { stubs } });
    const editor = wrapper.vm as unknown as { beginAddChart: () => void; closeChart: (save: boolean) => void };
    const tab = (label: string) => wrapper.findAll('button').find(button => button.text() === label)!;
    try {
      editor.beginAddChart(); await flushPromises();
      expect(tab('基本样式').attributes('aria-pressed')).toBe('true');
      expect(wrapper.find('.style-live-preview').exists()).toBe(false);
      expect(wrapper.findAll('[data-visual-kind]')[0]?.attributes('data-visual-kind')).toBe('LINE');
      expect(wrapper.find('[data-visual-kind][aria-pressed="true"]').exists()).toBe(false);
      await wrapper.get('[data-visual-kind="TABLE"]').trigger('click');
      expect(wrapper.get('[data-visual-kind="TABLE"]').attributes('aria-pressed')).toBe('true');
      expect(wrapper.findAll('.style-live-preview')).toHaveLength(1);
      for (const label of ['展示设置', '交互设置']) {
        await tab(label).trigger('click');
        expect(tab(label).attributes('aria-pressed')).toBe('true');
        expect(wrapper.find('.style-live-preview').exists()).toBe(false);
        expect(wrapper.text()).not.toMatch(/组合报表数据|对查询结果继续分析|图表筛选|钻取与联动/);
      }
      editor.closeChart(false); await flushPromises();
      editor.beginAddChart(); await flushPromises();
      expect(tab('基本样式').attributes('aria-pressed')).toBe('true');
    } finally { wrapper.unmount(); }
  });

  it('条件高亮默认收起并显示说明，编辑样式保留历史钻取和联动', async () => {
    const design = reactive(newReportDesign('人员统计'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push(
      { source: 'users', name: 'name', fieldId: 'group', aggregation: 'NONE' },
      { source: 'users', name: 'name', fieldId: 'count', aggregation: 'COUNT' },
    );
    const chart = addComponent(design, dataset.id);
    chart.type = 'BAR';
    chart.selectedFields = ['group', 'count'];
    const bindings = (['DRILL', 'LINK'] as const).map(mode => {
      const targetData = addDataset(design, 'users');
      targetData.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
      targetData.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'name' });
      const target = addComponent(design, targetData.id);
      target.type = 'TABLE';
      const key = 'name' + mode;
      target.bindings.name = key;
      design.parameters.push({ owner: target.id, key, title: '姓名', type: 'TEXT', required: true, requiredForAll: false });
      return { mode, fieldId: 'group', target: target.id, key };
    });
    chart.interactions = structuredClone(bindings);
    const wrapper = mount(ReportDesignEditor, { props: { modelValue: design, catalog }, global: { stubs } });
    const editor = wrapper.vm as unknown as { openChart: (id: string) => void; closeChart: (save: boolean) => void };
    const tab = (label: string) => wrapper.findAll('.chart-style-tabs button').find(b => b.text() === label)!;
    try {
      editor.openChart(chart.id);
      await flushPromises();
      await tab('交互设置').trigger('click');
      expect(wrapper.text()).not.toMatch(/钻取与联动|添加明细钻取|添加图表联动/);
      expect(wrapper.text()).toContain('允许查看者切换分组字段');
      await tab('展示设置').trigger('click');
      const panel = wrapper.get('details.format-editor');
      expect(panel.attributes('open')).toBeUndefined();
      expect(panel.get('summary').text()).toContain('条件高亮（0）');
      expect(panel.get('summary').text()).toContain('利润为负');
      (panel.element as HTMLDetailsElement).open = true;
      await panel.findAll('button').find(b => b.text() === '添加高亮规则')!.trigger('click');
      expect(panel.get('summary').text()).toContain('条件高亮（1）');
      await tab('基本样式').trigger('click');
      expect(wrapper.findAll('.style-live-preview')).toHaveLength(1);
      editor.closeChart(true);
      await flushPromises();
      expect(wrapper.find('.style-live-preview').exists()).toBe(false);
      expect(chart.interactions).toEqual(bindings);
      editor.openChart(chart.id);
      await flushPromises();
      await tab('展示设置').trigger('click');
      expect(wrapper.get('.format-editor').attributes('open')).toBeUndefined();
      expect(wrapper.get('.format-editor summary').text()).toContain('条件高亮（1）');
    } finally { wrapper.unmount(); }
  });

  it('单值组合图按指标位置设置，重排保留样式，新增补卡片，删除按位置裁剪', async () => {
    const design = reactive(newReportDesign('经营面板'));
    const dataset = addDataset(design,'users');
    dataset.fields.push(
      {source:'users', name:'name', aggregation:'NONE', fieldId:'group'},
      {source:'users', name:'name', aggregation:'COUNT', fieldId:'count', title:'人数'},
      {source:'users', name:'name', aggregation:'UNIQUE', fieldId:'unique', title:'独立人数'},
    );
    const chart = addComponent(design,dataset.id);
    const wrapper = mount(ReportDesignEditor,{props:{modelValue:design,catalog},global:{stubs}});
    const editor = wrapper.vm as unknown as {
      openChart:(id:string)=>void;closeChart:(save:boolean)=>void;
      openDataset:(index:number)=>void;closeDataset:(save:boolean)=>void;
    };
    try {
      editor.openChart(chart.id);
      await flushPromises();
      await wrapper.get('[data-visual-kind="SINGLE"]').trigger('click');
      expect(chart.selectedFields).toEqual(['count','unique']);
      expect(wrapper.get('.single-slots').text()).toContain('独立人数');
      expect(wrapper.find('[aria-label="主指标"]').exists()).toBe(false);
      await wrapper.get('[aria-label="第1项展示方式"]').setValue('FLIP');
      await wrapper.get('[aria-label="第2项展示方式"]').setValue('HIDDEN');
      expect(wrapper.get('[aria-label="第1项展示方式"] option[value="HIDDEN"]').attributes('disabled')).toBeDefined();
      editor.closeChart(true);
      expect(chart.visual?.displays).toEqual(['FLIP','HIDDEN']);
      editor.openDataset(0);
      dataset.fields.reverse();
      dataset.fields.push({source:'users',name:'name',aggregation:'COUNT',fieldId:'new',title:'新增人数'});
      editor.closeDataset(true);
      expect(chart.selectedFields).toEqual(['unique','count','new']);
      expect(chart.visual?.displays).toEqual(['FLIP','HIDDEN','CARD']);
      editor.openDataset(0);
      dataset.fields.splice(0,1);
      editor.closeDataset(true);
      expect(chart.selectedFields).toEqual(['count','new']);
      expect(chart.visual?.displays).toEqual(['FLIP','HIDDEN']);
      chart.visual!.displays = ['HIDDEN','HIDDEN'];
      expect(projectionError(chart,dataset,catalog)).toContain('至少显示一个');
    } finally { wrapper.unmount(); }
  });

  it('选择位置直接展开当前样式，颜色、量程和动画分开保存，切换类型仅清理失效参数', async () => {
    const design = reactive(newReportDesign('经营指标'));
    const dataset = addDataset(design,'users');
    for (const id of ['a','b','c']) dataset.fields.push({
      source:'users', name:'name', aggregation:'COUNT', fieldId:id, title:id,
    });
    const chart = addComponent(design,dataset.id);
    const wrapper = mount(ReportDesignEditor,{props:{modelValue:design,catalog},global:{stubs}});
    const editor = wrapper.vm as unknown as {openChart:(id:string)=>void;closeChart:(save:boolean)=>void};
    try {
      editor.openChart(chart.id);
      await flushPromises();
      await wrapper.get('[data-visual-kind="SINGLE"]').trigger('click');
      await wrapper.get('[aria-label="第3项展示方式"]').setValue('DIAL');
      expect(wrapper.findAll('.slot-appearance')).toHaveLength(1);
      expect(wrapper.get('.slot-appearance').attributes('aria-label')).toBe('第3项样式');
      expect(wrapper.find('.slot-appearance [aria-label="最少位数"]').exists()).toBe(false);
      await wrapper.get('.slot-appearance [aria-label="最大值"]').setValue('200');
      wrapper.get('.slot-appearance').findAllComponents(ColorPicker).find(item => item.props('label') === '图表主色')!.vm.$emit('confirm', '#123456', 0);
      await flushPromises();
      await wrapper.get('.slot-appearance [aria-label="动画时长"]').setValue('2300');
      expect(chart.visual?.itemStyles).toEqual([{}, {}, {max:200,color:'#123456',duration:2300}]);
      await wrapper.get('[aria-label="第1项展示方式"]').setValue('FLIP');
      expect(wrapper.find('.slot-appearance [aria-label="最大值"]').exists()).toBe(false);
      await wrapper.get('.slot-appearance [aria-label="最少位数"]').setValue('5');
      await wrapper.get('.slot-appearance [aria-label="开启动画"]').setValue(false);
      expect(chart.visual?.itemStyles?.[0]).toEqual({digits:5,enabled:false});
      expect(chart.visual?.enabled).toBeUndefined();
      await wrapper.findAll('.single-slot')[2]!.trigger('click');
      expect((wrapper.get('.slot-appearance [aria-label="最大值"]').element as HTMLInputElement).value).toBe('200');
      await wrapper.get('[aria-label="第3项展示方式"]').setValue('NUMBER');
      expect(chart.visual?.itemStyles?.[2]).toEqual({color:'#123456',duration:2300});
      expect(chart.visual?.itemStyles?.[0]).toEqual({digits:5,enabled:false});
      editor.closeChart(true);
      dataset.fields.pop();
      syncSingleProjection(chart,dataset,catalog);
      expect(chart.visual?.itemStyles).toEqual([{digits:5,enabled:false},{}]);
    } finally { wrapper.unmount(); }
  });

  it('按记录只允许标题和数值两列，切换和更新不以字段数量裁剪展示方式', async () => {
    const design = reactive(newReportDesign('部门统计'));
    const dataset = addDataset(design,'users');
    dataset.fields.push(
      {source:'users', name:'name', aggregation:'NONE', fieldId:'group'},
      {source:'users', name:'name', aggregation:'COUNT', fieldId:'n'},
    );
    const chart = addComponent(design,dataset.id);
    const wrapper = mount(ReportDesignEditor,{props:{modelValue:design,catalog},global:{stubs}});
    const editor = wrapper.vm as unknown as {openChart:(id:string)=>void;closeChart:(save:boolean)=>void};
    const click = (label:string) => wrapper.findAll('.single-settings button').find(b => b.text()===label)!.trigger('click');
    try {
      editor.openChart(chart.id);
      await flushPromises();
      await wrapper.get('[data-visual-kind="SINGLE"]').trigger('click');
      expect(chart.selectedFields).toEqual(['n']);
      await click('按记录');
      expect(chart.selectedFields).toEqual(['group','n']);
      expect(chart.visual?.displays).toHaveLength(3);
      await click('增加一项');
      await wrapper.get('[aria-label="第4项展示方式"]').setValue('RING');
      await wrapper.get('.slot-appearance [aria-label="最大值"]').setValue('500');
      await click('按字段');
      expect(chart.visual?.displays).toHaveLength(1);
      expect(chart.visual?.itemStyles).toBeUndefined();
      await click('按记录');
      expect(chart.visual?.displays).toEqual(['CARD','CARD','CARD','RING']);
      expect(chart.visual?.itemStyles?.[3]).toEqual({max:500});
      await click('减少一项');
      expect(chart.visual?.itemStyles).toHaveLength(3);
      await click('增加一项');
      expect(chart.visual?.itemStyles?.[3]).toBeUndefined();
      expect(projectionError(chart,dataset,catalog)).toBe('');
      dataset.fields.shift();
      syncSingleProjection(chart,dataset,catalog);
      expect(chart.selectedFields).toEqual(['n']);
      expect(chart.visual?.displays).toHaveLength(4);
      expect(projectionError(chart,dataset,catalog)).toContain('恰好两个字段');
      dataset.fields.push({source:'users',name:'name',aggregation:'NONE',fieldId:'text'});
      syncSingleProjection(chart,dataset,catalog);
      expect(projectionError(chart,dataset,catalog)).toContain('第二列数值');
      dataset.fields.push({source:'users',name:'name',aggregation:'COUNT',fieldId:'more'});
      syncSingleProjection(chart,dataset,catalog);
      expect(projectionError(chart,dataset,catalog)).toContain('恰好两个字段');
      editor.closeChart(false);
      expect(design.components[0]?.visual).toBeUndefined();
    } finally { wrapper.unmount(); }
  });

  it('重新关联多指标时按原样式组合并排除同比、环比辅助列', () => {
    const design = reactive(newReportDesign('指标'));
    const chart = addComponent(design,'');
    chart.type = 'TABLE';
    chart.visual = {kind:'FLIP'};
    const dataset = addDataset(design,'users');
    for (const id of ['one','two','YOY','PREVIOUS']) dataset.fields.push({
      source:'users',name:'name',aggregation:'COUNT',fieldId:id,
      ...((id==='YOY'||id==='PREVIOUS') ? {analysis:{kind:id,orderId:'time'}} : {}),
    });
    const wrapper = mount(ReportDesignEditor,{props:{modelValue:design,catalog},global:{stubs}});
    try {
      const editor = wrapper.vm as unknown as {setComponentDataset:(c:typeof chart,id:string)=>void};
      editor.setComponentDataset(chart,dataset.id);
      expect(chart.selectedFields).toEqual(['one','two']);
      expect(chart.visual).toMatchObject({kind:'SINGLE',displays:['FLIP','FLIP']});
      expect(projectionError(chart,dataset,catalog)).toBe('');
      expect(projectionError(chart,dataset,{sources:[],relations:[]})).toContain('失效');
    } finally { wrapper.unmount(); }
  });

  it('数值分类按已选顺序保留，数值不足时给统计角色预留字段', () => {
    const numeric = ['id','price','amount'].map(id => ({id,label:id,dimension:true,numeric:true,metric:true}));
    expect(visualProjection({kind:'STEP'},numeric,['id','amount'])).toEqual(['id','amount']);
    const region = {id:'name',label:'地区',dimension:true,numeric:false,metric:false};
    expect(visualProjection({kind:'CHINA'},[numeric[0]!,region])).toEqual(['name','id']);
  });

  it('图表库保持有序字段、默认动画、重播和取消快照', async () => {
    const design = reactive(newReportDesign('指标面板'));
    const dataset = addDataset(design,'users');
    dataset.fields.push({source:'users', name:'name', aggregation:'NONE', fieldId:'group'});
    for (let i=1; i<=5; i++) dataset.fields.push({source:'users', name:'name', aggregation:'COUNT', fieldId:'n'+i});
    const chart = addComponent(design,dataset.id);
    chart.type = 'TABLE';
    chart.treeFields = ['group'];
    chart.selectedFields = ['group','n1','n2','n3','n4','n5'];
    const before = JSON.stringify(design);
    const wrapper = mount(ReportDesignEditor,{props:{modelValue:design,catalog},global:{stubs}});
    const editor = wrapper.vm as unknown as {openChart:(id:string)=>void;closeChart:(save:boolean)=>void};
    const choose = (type:string) => wrapper.get(`[data-visual-kind="${type}"]`).trigger('click');
    try {
      editor.openChart(chart.id);
      await flushPromises();
      await choose('BOX');
      await wrapper.get('[data-example="boxplot-light-velocity"]').trigger('click');
      expect(chart.treeFields).toBeUndefined();
      expect(chart.selectedFields).toEqual(['group','n1','n2','n3','n4','n5']);
      await choose('FLIGHT');
      expect((wrapper.get('[aria-label="动画时长"]').element as HTMLInputElement).value).toBe('3000');
      expect(chart.selectedFields).toEqual(['group','n1']);
      await choose('CARD');
      await wrapper.get('[aria-label="环比"]').setValue(true);
      await wrapper.get('[aria-label="同比"]').setValue(true);
      expect(chart.selectedFields).toEqual(['n1','n3','n2']);
      await wrapper.get('[aria-label="同比"]').setValue(false);
      expect(chart.selectedFields).toEqual(['n1','n2']);
      await wrapper.get('[aria-label="动画时长"]').setValue('750');
      expect(chart.visual?.duration).toBe(750);
      const preview = wrapper.get('.style-live-preview').element.lastElementChild;
      await wrapper.get('.replay').trigger('click');
      expect(wrapper.get('.style-live-preview').element.lastElementChild).not.toBe(preview);
      await choose('AREA');
      expect(chart.type).toBe('LINE');
      expect(chart.plotMode).toBe('AREA');
      expect(chart.visual?.kind).toBeUndefined();
      editor.closeChart(false);
      expect(JSON.stringify(design)).toBe(before);
    } finally { wrapper.unmount(); }
  });

  it('空报表可以先设置图表样式，完成和取消都不会隐式创建数据集', async () => {
    const design = reactive(newReportDesign('业务图表'));
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const editor = wrapper.vm as unknown as { beginAddChart: () => void; closeChart: (save: boolean) => void };
    try {
      editor.beginAddChart(); await flushPromises(); editor.closeChart(false);
      expect(design.components).toHaveLength(0); expect(design.datasets).toHaveLength(0);
      editor.beginAddChart(); await flushPromises();
      editor.closeChart(true); await flushPromises();
      expect(wrapper.find('[data-visual-kind][aria-pressed="true"]').exists()).toBe(false);
      await wrapper.get('[data-visual-kind="LINE"]').trigger('click');
      await wrapper.get('[data-example="line-smooth"]').trigger('click');
      editor.closeChart(true); await flushPromises();
      expect(design.components[0]?.type).toBe('LINE');
      expect(design.components).toHaveLength(1); expect(design.datasets).toHaveLength(0);
      expect(design.components[0]?.dataset).toBe('');
      expect(wrapper.findAll('button').some(button=>button.attributes('aria-label')?.startsWith('关联'))).toBe(true);
    } finally { wrapper.unmount(); }
  });

  it('数据集条件与图表样式独立编辑，取消条件编辑不留下草稿', async () => {
    const design = reactive(newReportDesign('试用')); const dataset=addDataset(design,'users');
    dataset.fields.push({source:'users',name:'name',aggregation:'NONE'});
    const wrapper=mount(ReportDesignEditor,{props:{legacyDatasetEditor:true,modelValue:design,catalog},global:{stubs}});
    const editor=wrapper.vm as unknown as {openDataset:(index:number)=>void;closeDataset:(save:boolean)=>void};
    editor.openDataset(0); await flushPromises();
    dataset.whereExpression={op:'EQ',args:[{op:'FIELD',value:'users:name'},{op:'TEXT',value:'张三'}]};
    editor.closeDataset(false); await flushPromises();
    expect(design.datasets[0]?.whereExpression).toBeUndefined(); expect(design.components).toHaveLength(0);
    wrapper.unmount();
  });

  it('取消新图表保留已经独立确认的新建报表数据集', () => {
    const design=reactive(newReportDesign('取消图表'));
    const wrapper=mount(ReportDesignEditor,{props:{legacyDatasetEditor:true,modelValue:design,catalog},global:{stubs}});
    const editor=wrapper.vm as unknown as {beginAddChart:()=>void;newDataset:(fromChart:boolean)=>void;closeDataset:(save:boolean)=>void;closeChart:(save:boolean)=>void};
    editor.beginAddChart();editor.newDataset(true);design.datasets[0]!.fields.push({source:'users',name:'name',aggregation:'NONE'});
    editor.closeDataset(true);editor.closeChart(false);
    expect(design.components).toHaveLength(0);expect(design.layoutRows).toBeUndefined();expect(design.datasets).toHaveLength(1);expect(design.datasets[0]?.fields[0]?.name).toBe('name');wrapper.unmount();
  });

  it('删除数据集仅移除其嵌套图表和私有条件，保留其他图表及共享条件', () => {
    const design = reactive(newReportDesign('删除数据集'));
    const first = addDataset(design, 'users'); const second = addDataset(design, 'users');
    const chart = addComponent(design, first.id); const remaining = addComponent(design, second.id);
    const local = addParameter(design); local.owner = chart.id;
    const shared = addParameter(design); chart.bindings.local = local.key; remaining.bindings.shared = shared.key;
    design.layoutRows = [{ id: 'row1', type: 'HORIZONTAL', children: [
      { id: 'group1', type: 'VERTICAL', children: [{ type: 'CHART', componentId: chart.id }] },
      { type: 'CHART', componentId: remaining.id },
    ] }];
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    (wrapper.vm as unknown as { removeDataset: (index: number) => void }).removeDataset(0);
    expect(design.datasets.map((item) => item.id)).toEqual([second.id]);
    expect(design.components.map((item) => item.id)).toEqual([remaining.id]);
    expect(design.parameters.map((item) => item.key)).toEqual([shared.key]);
    expect(remaining.bindings.shared).toBe(shared.key);
    wrapper.unmount();
  });
  it('三层背景按顺序各提供一个公共选色入口，不显示图片填充或模式下拉', async () => {
    const design = reactive(newReportDesign('背景'));
    expect(design.styleDefaults?.chartTheme).toEqual({ preset: 'default' });
    design.styleDefaults = { chartColor:'#112233', hideRestrictedCharts:true };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    try {
      expect(wrapper.text()).toMatch(/页面样式.*大屏幕轮播.*报表数据集.*报表内容/s);
      expect(wrapper.text()).not.toContain('先选图表和业务数据');
      expect(wrapper.findAll('button').filter(item => item.text() === '添加图表')).toHaveLength(0);
      const rows = wrapper.findAll('.report-background-settings [role="group"]');
      expect(rows.map(row=>row.attributes('aria-label'))).toEqual(['报表背景色模式','布局背景色模式','图表背景色模式']);
      expect(wrapper.find('.report-background-settings select').exists()).toBe(false);
      expect(wrapper.find('input[aria-label="背景图片"]').exists()).toBe(false);
      expect(rows.map(row=>row.findAllComponents(GradientPicker).length)).toEqual([1,1,1]);
      expect(wrapper.get('.report-background-settings').text()).not.toContain('图表主题色');
      expect(design.styleDefaults?.chartColor).toBe('#112233');
      const solid = rows[1]!.getComponent(GradientPicker);
      const gradient = rows[2]!.getComponent(GradientPicker);
      expect(solid.props('allowSingle')).toBe(true);
      expect(solid.props('modelValue')?.transparency).toBe(100);
      expect(gradient.props('modelValue')?.transparency).toBe(100);
      expect(wrapper.get('.report-background-settings').text()).toMatch(/报表背景色.*布局背景色.*图表背景色/);
      solid.vm.$emit('confirm',{value:{name:'单色',angle:0,transparency:50,colors:[{color:'#ff9900',weight:1,transparency:20}]},presets:[]});
      gradient.vm.$emit('confirm',{value:{name:'三色',angle:123,transparency:15,colors:[
        {color:'#111111',weight:1},{color:'#eeeeee',weight:3,transparency:50},{color:'#abcdef',weight:2},
      ]},presets:[]});
      await flushPromises();
      expect(design.styleDefaults?.layoutBackground).toEqual({color:'#ff990066'});
      expect(design.styleDefaults?.chartBackground?.gradient).toMatchObject({
        angle:123,transparency:15,from:'#111111',to:'#abcdef',direction:'DIAGONAL',
      });
      expect(design.styleDefaults?.chartBackground?.gradient?.colors?.[1]).toEqual({color:'#eeeeee',weight:3,transparency:50});
      expect(design.styleDefaults?.chartBackground?.gradient).not.toHaveProperty('name');
      await rows[1]!.get('input[type="checkbox"]').setValue(false);
      expect(design.styleDefaults?.layoutBackground).toBeUndefined();
      expect(design.styleDefaults).toMatchObject({chartColor:'#112233',hideRestrictedCharts:true});
    } finally { wrapper.unmount(); }
  });
  it('打开旧自由画布时按原位置展示图表且不改写设计', () => {
    const design = reactive(newReportDesign('旧画布'));
    design.layout = 'CANVAS';
    const dataset = addDataset(design, 'users');
    const chart = addComponent(design, dataset.id);
    chart.position = { x: 80, y: 90, width: 300, height: 220 };
    const original = JSON.stringify(design);
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const chartElement = wrapper.get('[data-testid="legacy-design-canvas"] .legacy-canvas-chart');
    expect(chartElement.attributes('style')).toContain('left: 80px');
    expect(chartElement.text()).toContain(chart.title);
    expect(JSON.stringify(design)).toBe(original);
    wrapper.unmount();
  });
  it('编辑权限失效后迟到的容器确认不能修改画布', async () => {
    const design = reactive(newReportDesign('只读'));
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const editor = wrapper.vm as unknown as { addContainer: (type: 'HORIZONTAL') => void };
    await wrapper.setProps({ disabled: true });
    editor.addContainer('HORIZONTAL');
    expect(design.layoutRows).toBeUndefined();
    wrapper.unmount();
  });
  it('日期分组改变后图表不能继续引用原字段，重复选择不改变标识', () => {
    const design = reactive(newReportDesign('分组'));
    const dataset = addDataset(design, 'users');
    const field = { source: 'users', name: 'name', aggregation: 'NONE' as const, fieldId: 'field1' };
    dataset.fields.push(field);
    const chart = addComponent(design, dataset.id);
    chart.selectedFields = ['field1'];
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const editor = wrapper.vm as unknown as { setGrain: (dataset: unknown, field: unknown, value: string) => void };
    editor.setGrain(dataset, dataset.fields[0]!, 'DAY');
    expect(dataset.fields[0]?.fieldId).not.toBe('field1');
    expect(chart.selectedFields).toEqual(['field1']);
    const nextId = dataset.fields[0]?.fieldId;
    editor.setGrain(dataset, dataset.fields[0]!, 'DAY');
    expect(dataset.fields[0]?.fieldId).toBe(nextId);
    wrapper.unmount();
  });
  it('新报表使用白色与渐变，旧背景未设置颜色时选择器显示白色', () => {
    const design = reactive(newReportDesign('背景'));
    expect(design.background).toMatchObject({ color: '#ffffff', gradient: { direction: 'DIAGONAL' } });
    design.background = {};
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    expect(wrapper.get('[aria-label="报表背景色模式"]').getComponent(GradientPicker).props('modelValue')?.colors[0]?.color).toBe('#ffffff');
    expect(wrapper.get('[aria-label="报表背景色模式"]').findAll('input[type="checkbox"]').every(input=>!(input.element as HTMLInputElement).checked)).toBe(true);
    expect(design.background).toEqual({});
    wrapper.unmount();
  });

  it('整页示例预览包含所有组件与页面筛选条件', () => {
    const design = reactive(newReportDesign('整页'));
    const parameter = addParameter(design); parameter.title = '所属组织';
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
    addComponent(design, dataset.id); addComponent(design, dataset.id);
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    expect(wrapper.get('[aria-label="页面筛选条件预览"]').text()).toContain('所属组织');
    expect(wrapper.get('[data-testid="report-grid-preview"]').findAll('[data-report-component]')).toHaveLength(2);
    expect(wrapper.text()).toContain('真实预览只读取已保存的草稿');
    wrapper.unmount();
  });
  it('页面变量角标包含零，按页面变量计数，取消后恢复', async () => {
    const design = reactive(newReportDesign('按月统计'));
    const dataset = addDataset(design, 'users');
    const chart = addComponent(design, dataset.id);
    addParameter(design).owner = chart.id;
    const wrapper = mount(ReportDesignEditor, {props:{modelValue:design,catalog},global:{stubs}});
    try {
      await wrapper.get('button.dataset-link').trigger('click');
      await flushPromises();
      const count = () => wrapper.getComponent(Badge).props('count');
      expect(count()).toBe(0);
      expect(wrapper.getComponent(Badge).props('showZero')).toBe(true);
      await wrapper.get('.page-variable-badge button').trigger('click');
      await flushPromises();
      await wrapper.get('.filter-add-actions button').trigger('click');
      expect(count()).toBe(1);
      const dialog = wrapper.findAllComponents(Modal).find(item=>item.props('title')==='页面变量')!;
      dialog.vm.$emit('cancel');
      await flushPromises();
      expect(count()).toBe(0);
    } finally { wrapper.unmount(); }
  });

  it('嵌套图表标题可编辑对应数据集，改名同步，取消恢复并保留关联入口', async () => {
    const design = reactive(newReportDesign('经营概况'));
    addDataset(design, 'users').title = '另一份数据';
    const data = addDataset(design, 'users');
    data.title = '本月客户';
    data.fields.push({ source: 'users', name: 'name', aggregation: 'NONE', fieldId: 'name' });
    const charts = [addComponent(design, data.id), addComponent(design, data.id)];
    design.layoutRows = [{id:'row',type:'HORIZONTAL',children:[{id:'nested',type:'VERTICAL',
      children:charts.map(c => ({type:'CHART' as const,componentId:c.id}))}]}];
    const wrapper = mount(ReportDesignEditor, { props: { modelValue:design, catalog }, global:{stubs} });
    try {
      const labels = () => wrapper.findAll('.design-preview-header button.dataset-link');
      expect(labels().map(b=>b.text())).toEqual(['本月客户','本月客户']);
      expect(wrapper.find('.design-dataset-label, .report-design-dataset-label').exists()).toBe(false);
      expect(wrapper.findAll('[aria-label="关联新报表的数据集"]')).toHaveLength(2);
      const editor = wrapper.vm as unknown as {editingDataset:string; closeDataset:(save:boolean)=>void};
      await labels()[0]!.trigger('click');
      expect(editor.editingDataset).toBe(data.id);
      design.datasets[1]!.title = '本季客户';
      editor.closeDataset(true);
      await flushPromises();
      expect(labels().map(b=>b.text())).toEqual(['本季客户','本季客户']);
      await labels()[1]!.trigger('click');
      design.datasets[1]!.title = '取消改名';
      editor.closeDataset(false);
      await flushPromises();
      expect(labels().map(b=>b.text())).toEqual(['本季客户','本季客户']);
      expect(design.datasets[0]?.title).toBe('另一份数据');
    } finally { wrapper.unmount(); }
  });

  it.each([true,false])('只读报表或公共引用显示查看入口，不修改原设计（报表只读 %s）', async disabled => {
    const design = reactive(newReportDesign('只读'));
    const dataset = addDataset(design, 'users');
    dataset.title = '客户名单';
    if (!disabled) dataset.sharedDatasetId = 'shared';
    addComponent(design, dataset.id);
    const before = JSON.stringify(design);
    const wrapper = mount(ReportDesignEditor, {props:{modelValue:design,catalog,disabled},global:{stubs}});
    try {
      const entry = wrapper.get('button.dataset-link');
      expect(entry.attributes('aria-label')).toBe('查看数据集：客户名单');
      await entry.trigger('click');
      await flushPromises();
      expect(wrapper.text()).toContain('查看数据集 · 客户名单');
      expect(wrapper.get('input[aria-label="数据集名称"]').attributes('disabled')).toBeDefined();
      await wrapper.findAll('button').find(item => item.text()==='关闭')!.trigger('click');
      expect(JSON.stringify(design)).toBe(before);
    } finally { wrapper.unmount(); }
  });

  it('目录不可用时展示已配置的数据源标识', () => {
    const design = reactive(newReportDesign('只读'));
    const dataset = addDataset(design, 'users');
    addComponent(design, dataset.id);
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: { sources: [], relations: [] }, disabled: true }, global: { stubs } });
    expect(wrapper.get('button.dataset-link').text()).toContain('users');
    expect(wrapper.get('button.dataset-link').text()).not.toContain('未选择数据源');
    wrapper.unmount();
  });

  it('数据集提供四个独立页签并保持统计字段配置', async () => {
    const design=reactive(newReportDesign('分步'));const first=addDataset(design,'users');first.fields.push({source:'users',name:'name',aggregation:'COUNT'});
    const wrapper=mount(ReportDesignEditor,{props:{legacyDatasetEditor:true,modelValue:design,catalog},global:{stubs}});
    (wrapper.vm as unknown as {openDataset:(index:number)=>void}).openDataset(0);await flushPromises();
    const panel=wrapper.get('[data-query-dataset]');
    for(const title of ['输出字段','筛选条件','汇总后过滤条件','排序']){
      const button=panel.findAll('nav button').find(item=>item.text()===title)!;await button.trigger('click');expect(button.attributes('aria-current')).toBe('page');
    }
    expect(first.fields[0]?.aggregation).toBe('COUNT');expect(first.fields[0]?.fieldId).toBeTruthy();wrapper.unmount();
  });

  it('浏览器拦截预览窗口时提示用户', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const warning = vi.spyOn(message, 'warning').mockImplementation(() => undefined as any);
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: reactive(newReportDesign('预览')), catalog }, global: { stubs } });
    (wrapper.vm as unknown as { openDesignPreview: () => void }).openDesignPreview();
    expect(warning).toHaveBeenCalledWith('预览窗口被浏览器拦截，请允许弹出窗口后重试');
    wrapper.unmount(); open.mockRestore(); warning.mockRestore();
  });
  it('可在设计器复制数据集及组件，并即时显示副本', async () => {
    const design = reactive(newReportDesign('复制'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
    const component = addComponent(design, dataset.id);
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    await wrapper.get('button[aria-label="复制数据集 1"]').trigger('click');
    await wrapper.get('button[aria-label="复制报表 1"]').trigger('click');
    expect(design.datasets).toHaveLength(2);
    expect(design.components).toHaveLength(2);
    expect(design.components[1]?.dataset).toBe(dataset.id);
    expect(wrapper.text()).toContain(`${component.title}（副本）`);
    wrapper.unmount();
  });

  it('复制图表时为副本创建独立私有筛选，避免串用原图表的条件', async () => {
    const design = reactive(newReportDesign('复制筛选'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
    dataset.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'condition1' });
    const chart = addComponent(design, dataset.id);
    const local = addParameter(design); local.owner = chart.id; local.title = '图表名称筛选';
    chart.bindings.condition1 = local.key;
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    await wrapper.get('button[aria-label="复制报表 1"]').trigger('click');
    const copied = design.components.find((item) => item.id !== chart.id)!;
    const copiedKey = copied.bindings.condition1;
    expect(copiedKey).toBeDefined();
    expect(copiedKey).not.toBe(local.key);
    expect(design.parameters.find((item) => item.key === copiedKey)).toMatchObject({ owner: copied.id, type: local.type, title: local.title });
    expect(chart.bindings.condition1).toBe(local.key);
    wrapper.unmount();
  });

  it('复制图表时两端共用新的私有范围，取消编辑恢复两端，删除边界不留孤立参数', async () => {
    const design = reactive(newReportDesign('复制时间筛选'));
    const dataset = addDataset(design, 'orders');
    dataset.fields = [{ source: 'orders', name: 'created', aggregation: 'NONE' }];
    dataset.filters = [
      { source: 'orders', name: 'created', operator: 'GE', boundary: 'START', parameter: 'start' },
      { source: 'orders', name: 'created', operator: 'LE', boundary: 'END', parameter: 'end' },
    ];
    const chart = addComponent(design, dataset.id);
    const local = addParameter(design); local.owner = chart.id; local.type = 'DATE_RANGE';
    chart.bindings = { start: local.key, end: local.key };
    const timeCatalog: ReportSourceCatalog = { relations: [], sources: [{ id: 'orders', title: '订单',
      fields: [{ id: 'created', title: '创建日期', type: 'DATE' }] }] };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: timeCatalog }, global: { stubs } });
    await wrapper.get('button[aria-label="复制报表 1"]').trigger('click');
    const copy = design.components.find((item) => item.id !== chart.id)!;
    expect(copy.bindings.start).not.toBe(local.key);
    expect(copy.bindings.end).toBe(copy.bindings.start);
    expect(design.parameters).toHaveLength(2);
    expect(design.parameters[1]).toMatchObject({ owner: copy.id, key: copy.bindings.start });
    const editor = wrapper.vm as unknown as { openChart: (id: string) => void; closeChart: (save: boolean) => void;
      cleanBindings: (value: typeof dataset) => void };
    const before = JSON.stringify(design);
    editor.openChart(copy.id);
    delete copy.bindings.end;
    editor.closeChart(false);
    expect(JSON.stringify(design)).toBe(before);
    design.datasets[0]!.filters.pop();
    editor.cleanBindings(design.datasets[0]!);
    expect(design.components.map((item) => item.bindings)).toEqual([{}, {}]);
    expect(design.parameters).toEqual([]);
    wrapper.unmount();
  });

  it('仅在允许时提供数据集已保存数据预览入口', async () => {
    const design = reactive(newReportDesign('数据集预览'));
    const dataset = addDataset(design, 'users');
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog, allowSavedDataPreview: true }, global: { stubs } });
    await wrapper.get('button[aria-label="预览数据集 1 的已保存数据"]').trigger('click');
    expect(wrapper.emitted('preview-saved-dataset')?.[0]).toEqual([dataset.id]);
    await wrapper.setProps({ allowSavedDataPreview: false });
    expect(wrapper.find('button[aria-label="预览数据集 1 的已保存数据"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('自定义字段名称立即显示在预览，切换字段时清除旧名称', async () => {
    const design = reactive(newReportDesign('字段名称'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
    const component = addComponent(design, dataset.id);
    const choices: ReportSourceCatalog = { relations: [], sources: [{ id: 'users', title: '用户', fields: [
      { id: 'name', title: '姓名', type: 'STRING' }, { id: 'id', title: '标识', type: 'STRING' },
    ] }] };
    const input = { props: ['value'], emits: ['update:value'],
      template: '<input :value="value" @input="$emit(\'update:value\', $event.target.value)" />' };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: choices },
      global: { stubs: { ...stubs, AInput: input } } });
    await wrapper.get('input[aria-label="字段显示名称"]').setValue('客户名称');
    expect(wrapper.get(`[data-report-component="${component.id}"] th`).text()).toBe('客户名称');
    await wrapper.get('input[aria-label="字段显示名称"]').setValue('<img src=x onerror=alert(1)>');
    const header = wrapper.get(`[data-report-component="${component.id}"] th`);
    expect(header.text()).toBe('<img src=x onerror=alert(1)>');
    expect(header.find('img').exists()).toBe(false);
    dataset.fields[0]!.title = '非法\n名称';
    expect(validateReportDesign(design, choices)).toContain(`数据集 ${dataset.id} 的字段显示名称无效`);
    await wrapper.get(`[data-report-dataset="${dataset.id}"] select[aria-label="展示字段"]`).setValue('users:id');
    expect(dataset.fields[0]?.title).toBeUndefined();
    expect(wrapper.get(`[data-report-component="${component.id}"] th`).text()).toBe('标识');
    wrapper.unmount();
  });

  it('移除关联时只删除依赖分支并保留独立分支及绑定', async () => {
    const design = reactive(newReportDesign('关联分支'));
    const dataset = addDataset(design, 'org');
    dataset.relations = ['orgUsers', 'orgInvoices', 'userTeam'];
    dataset.fields = [
      { source: 'org', name: 'name', aggregation: 'NONE' },
      { source: 'users', name: 'name', aggregation: 'NONE' },
      { source: 'invoices', name: 'name', aggregation: 'NONE' },
      { source: 'team', name: 'name', aggregation: 'NONE' },
    ];
    dataset.filters = [
      { source: 'users', name: 'name', operator: 'EQ', parameter: 'userFilter' },
      { source: 'invoices', name: 'name', operator: 'EQ', parameter: 'invoiceFilter' },
    ];
    const component = addComponent(design, dataset.id);
    component.bindings = { userFilter: 'user', invoiceFilter: 'invoice' };
    const branchCatalog: ReportSourceCatalog = {
      sources: ['org', 'users', 'invoices', 'team'].map((id) => ({ id, title: id,
        fields: [{ id: 'name', title: `${id}名称`, type: 'STRING' as const }] })),
      relations: [
        { id: 'orgUsers', leftSource: 'org', rightSource: 'users', leftField: 'name', rightField: 'name', multipliesLeft: false },
        { id: 'orgInvoices', leftSource: 'org', rightSource: 'invoices', leftField: 'name', rightField: 'name', multipliesLeft: false },
        { id: 'userTeam', leftSource: 'users', rightSource: 'team', leftField: 'name', rightField: 'name', multipliesLeft: false },
      ],
    };
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation((options) => {
      options.onOk?.({} as never);
      return { destroy: vi.fn(), update: vi.fn() } as never;
    });
    const tag = { emits: ['close'], template: '<button @click="$emit(\'close\', $event)"><slot /></button>' };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: branchCatalog },
      global: { stubs: { ...stubs, ATag: tag } } });
    await wrapper.get('[data-relation-id="orgUsers"]').trigger('click');
    expect(dataset.relations).toEqual(['orgInvoices']);
    expect(dataset.fields.map((field) => field.source)).toEqual(['org', 'invoices']);
    expect(dataset.filters.map((filter) => filter.parameter)).toEqual(['invoiceFilter']);
    expect(component.bindings).toEqual({ invoiceFilter: 'invoice' });
    confirm.mockRestore();
    wrapper.unmount();
  });

  it('外部表消失后仅移除指定分支，保留其他筛选及保留没有关联数据的记录', async () => {
    const design = reactive(newReportDesign('修复外部关联'));
    const dataset = addDataset(design, 'orders');
    dataset.dataSourceId = 'db';
    dataset.relations = ['bad', 'keep', 'child'];
    dataset.leftRelations = ['bad', 'keep'];
    dataset.externalRelations = [
      { id: 'bad', leftSource: 'orders', rightSource: 'missing', leftField: 'id', rightField: 'id' },
      { id: 'keep', leftSource: 'orders', rightSource: 'customer', leftField: 'id', rightField: 'id' },
      { id: 'child', leftSource: 'missing', rightSource: 'items', leftField: 'id', rightField: 'id' },
    ];
    const sources = ['orders', 'missing', 'customer', 'items'];
    dataset.fields = sources.map((source) => ({ source, name: 'id', aggregation: 'NONE' }));
    dataset.filters = sources.map((source) => ({ source, name: 'id', operator: 'EQ', parameter: source }));
    const component = addComponent(design, dataset.id);
    component.bindings = { orders: 'a', customer: 'b', missing: 'c', items: 'd' };
    dataset.parameterBindings = { ...component.bindings };
    const metadata = vi.fn().mockResolvedValue({ dataSourceId: 'db', tables: ['orders', 'customer', 'items'].map((id) =>
      ({ id, name: id, fields: [{ id: 'id', name: '编号', type: 'STRING' }] })) });
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation((options) => {
      options.onOk?.({} as never);
      return { destroy: vi.fn(), update: vi.fn() } as never;
    });
    const tag = { emits: ['close'], template: '<button @click="$emit(\'close\', $event)"><slot /></button>' };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog,
      allowExternalDataSources: true, externalContextKey: 'scope', externalDatabaseTypes: ['PostgreSQL'],
      externalSourceProvider: { list: vi.fn(), metadata } }, global: { stubs: { ...stubs, ATag: tag } } });
    try {
      await flushPromises();
      await wrapper.get('[data-relation-id="bad"]').trigger('click');
      expect(dataset.relations).toEqual(['keep']);
      expect(dataset.leftRelations).toEqual(['keep']);
      expect(dataset.externalRelations?.map((item) => item.id)).toEqual(['keep']);
      expect(dataset.fields.map((field) => field.source)).toEqual(['orders', 'customer']);
      expect(dataset.filters.map((filter) => filter.parameter)).toEqual(['orders', 'customer']);
      expect(component.bindings).toEqual({ orders: 'a', customer: 'b' });
      expect(dataset.parameterBindings).toEqual(component.bindings);
      expect(wrapper.get('[data-relation-id="keep"]').text()).toContain('customer');
    } finally {
      confirm.mockRestore();
      wrapper.unmount();
    }
  });

  it('移除其他关联时保留仍有效的无权输出字段与筛选', async () => {
    const design = reactive(newReportDesign('保留条件'));
    const dataset = addDataset(design, 'org');
    dataset.relations = ['orgUsers', 'orgTeam'];
    dataset.fields = [{ source: 'org', name: 'name', aggregation: 'NONE' },
      { source: 'users', name: 'orgId', aggregation: 'NONE' }];
    dataset.filters = [{ source: 'users', name: 'orgId', operator: 'EQ', context: 'CURRENT_ORG_ID' }];
    const name = { id: 'name', title: '名称', type: 'STRING' as const };
    const orgId = { id: 'orgId', title: '组织', type: 'ORGANIZATION' as const };
    const sources = ['org', 'users', 'team'].map((id) => ({ id, title: id, fields: [name] }));
    const scoped: ReportSourceCatalog = { sources, conditionSources: sources.map((source) => source.id === 'users'
      ? { ...source, fields: [name, orgId] } : source), relations: [
      { id: 'orgUsers', leftSource: 'org', rightSource: 'users', leftField: 'name', rightField: 'name', multipliesLeft: false },
      { id: 'orgTeam', leftSource: 'org', rightSource: 'team', leftField: 'name', rightField: 'name', multipliesLeft: false },
    ] };
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation((options) => {
      options.onOk?.({} as never);
      return { destroy: vi.fn(), update: vi.fn() } as never;
    });
    const tag = { emits: ['close'], template: '<button @click="$emit(\'close\', $event)"><slot /></button>' };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: scoped },
      global: { stubs: { ...stubs, ATag: tag } } });
    await wrapper.get('[data-relation-id="orgTeam"]').trigger('click');
    expect(dataset.relations).toEqual(['orgUsers']);
    expect(dataset.fields.map((field) => field.name)).toEqual(['name', 'orgId']);
    expect(dataset.filters).toEqual([{ source: 'users', name: 'orgId', operator: 'EQ', context: 'CURRENT_ORG_ID' }]);
    confirm.mockRestore();
    wrapper.unmount();
  });

  it('移动字段时保留统计与排序配置并更新预览列顺序', async () => {
    const design = reactive(newReportDesign('字段顺序'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE', sort: 'ASC' });
    dataset.fields.push({ source: 'users', name: 'count', aggregation: 'SUM', sort: 'DESC', display: 'QUANTITY', unit: '件' });
    const component = addComponent(design, dataset.id);
    const fieldsCatalog: ReportSourceCatalog = { sources: [{ id: 'users', title: '用户', fields: [
      { id: 'name', title: '姓名', type: 'STRING' }, { id: 'count', title: '数量', type: 'INTEGER' },
    ] }], relations: [] };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: fieldsCatalog }, global: { stubs } });
    const preview = wrapper.get(`[data-testid="report-grid-preview"] [data-report-component="${component.id}"]`);
    expect(preview.findAll('th').map((cell) => cell.text())).toEqual(['姓名', '数量（求和）']);
    await wrapper.get('button[aria-label="下移字段 1"]').trigger('click');
    expect(dataset.fields[0]).toMatchObject({ name: 'count', aggregation: 'SUM', sort: 'DESC', display: 'QUANTITY', unit: '件' });
    expect(dataset.fields[1]).toMatchObject({ name: 'name', aggregation: 'NONE', sort: 'ASC' });
    expect(preview.findAll('th').map((cell) => cell.text())).toEqual(['数量（求和）', '姓名']);
    wrapper.unmount();
  });

  it('配置变化立即更新并排示例预览', async () => {
    const design = reactive(newReportDesign('实时设计'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
    const component = addComponent(design, dataset.id);
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const preview = wrapper.get(`[data-report-component="${component.id}"]`);
    expect(wrapper.text()).toContain('布局使用示例数据');
    expect(preview.text()).toContain('姓名');
    design.components[0]!.title = '实时标题';
    await flushPromises();
    expect(preview.text()).toContain('实时标题');
    expect(preview.text()).toContain('示例甲');
    wrapper.unmount();
  });
  it('页面和图表可分别设置渐变并立即反映到预览', async () => {
    const design = reactive(newReportDesign('背景'));
    Reflect.deleteProperty(design.background, 'gradient');
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
    const component = addComponent(design, dataset.id);
    const switchStub = { props: ['checked'], emits: ['change'],
      template: '<button @click="$emit(\'change\', !checked)"><slot /></button>' };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog },
      global: { stubs: { ...stubs, ASwitch: switchStub } } });
    (wrapper.vm as unknown as {openChart:(id:string)=>void}).openChart(component.id);
    await flushPromises();
    expect(wrapper.find('[aria-label="图表背景模式"]').exists()).toBe(false);
    await wrapper.get('.theme-editor .overview button').trigger('click');
    // happy-dom 会丢弃包含多个 rgb() 色标的合法 CSS，直接核对两个预览节点实际收到的样式。
    const page = wrapper.get<HTMLElement>('[data-testid="report-grid-preview"]').element;
    const card = wrapper.get<HTMLElement>(`[data-report-component="${component.id}"] .design-preview-card`).element;
    const pageImage = vi.spyOn(page.style, 'backgroundImage', 'set');
    const cardImage = vi.spyOn(card.style, 'backgroundImage', 'set');
    try {
      for (const [label, angle] of [['报表背景色模式',135],['图表背景模式',90]] as const) {
        wrapper.get(`[aria-label="${label}"]`).getComponent(GradientPicker).vm.$emit('confirm',{
          value:{name:'蓝紫',angle,transparency:0,colors:[{color:'#ebf3ff',weight:1},{color:'#f4edff',weight:1}]},presets:[],
        });
      }
      await flushPromises();
      expect(design.background.gradient?.direction).toBe('DIAGONAL');
      expect(design.components[0]?.background?.gradient?.direction).toBe('HORIZONTAL');
      expect(pageImage).toHaveBeenCalledWith(expect.stringContaining('linear-gradient(135deg'));
      expect(cardImage).toHaveBeenCalledWith(expect.stringContaining('linear-gradient(90deg'));
    } finally {
      pageImage.mockRestore();
      cardImage.mockRestore();
      wrapper.unmount();
    }
  });
  it('连续关联多表时显示连接字段、类型及示例列', () => {
    const sourceCatalog: ReportSourceCatalog = {
      sources: [
        { id: 'orders', title: '订单', fields: [{ id: 'org', title: '组织', type: 'ORGANIZATION' }] },
        { id: 'orgs', title: '组织', fields: [{ id: 'id', title: '标识', type: 'ORGANIZATION' }, { id: 'region', title: '区域', type: 'STRING' }] },
        { id: 'regions', title: '区域', fields: [{ id: 'id', title: '标识', type: 'STRING' }, { id: 'name', title: '区域名称', type: 'STRING' }] },
      ],
      relations: [
        { id: 'orderOrg', leftSource: 'orders', leftField: 'org', rightSource: 'orgs', rightField: 'id', multipliesLeft: false },
        { id: 'orgRegion', leftSource: 'orgs', leftField: 'region', rightSource: 'regions', rightField: 'id', multipliesLeft: false },
      ],
    };
    const design = reactive(newReportDesign('多表'));
    const dataset = addDataset(design, 'orders');
    design.datasets[0]!.relations.push('orderOrg', 'orgRegion');
    design.datasets[0]!.fields.push({ source: 'regions', name: 'name', aggregation: 'NONE' });
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: sourceCatalog }, global: { stubs } });
    const datasetEditor = wrapper.get(`[data-report-dataset="${dataset.id}"]`);
    expect(datasetEditor.text()).toContain('订单 / 组织 → 组织 / 标识');
    expect(datasetEditor.text()).toContain('组织 / 区域 → 区域 / 标识');
    expect(datasetEditor.text()).toContain('只保留有关联数据的记录');
    expect(datasetEditor.get(`[data-dataset-preview="${dataset.id}"]`).text()).toContain('区域名称');
    wrapper.unmount();
  });
  it('可为关联切换保留没有关联数据的记录并在移除关联时清理选择', async () => {
    const choices: ReportSourceCatalog = {
      sources: [
        { id: 'orders', title: '订单', fields: [{ id: 'org', title: '组织', type: 'STRING' }] },
        { id: 'orgs', title: '组织', fields: [{ id: 'id', title: '标识', type: 'STRING' }] },
      ],
      relations: [{ id: 'orderOrg', leftSource: 'orders', leftField: 'org', rightSource: 'orgs', rightField: 'id', multipliesLeft: false }],
    };
    const design = reactive(newReportDesign('保留没有关联数据的记录'));
    const dataset = addDataset(design, 'orders'); dataset.relations.push('orderOrg');
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation((options) => {
      options.onOk?.({} as never); return { destroy: vi.fn(), update: vi.fn() } as never;
    });
    const tag = { emits: ['close'], template: '<button @click="$emit(\'close\', $event)"><slot /></button>' };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: choices }, global: { stubs: { ...stubs, ATag: tag } } });
    await wrapper.get('select[aria-label="关联 orderOrg 的连接方式"]').setValue('LEFT');
    expect(dataset.leftRelations).toEqual(['orderOrg']);
    expect(wrapper.get('[data-relation-id="orderOrg"]').text()).toContain('保留没有关联数据的记录');
    await wrapper.get('[data-relation-id="orderOrg"]').trigger('click');
    expect(dataset.leftRelations).toEqual([]);
    confirm.mockRestore(); wrapper.unmount();
  });
  it('多事实来源可切换按事实去重汇总', async () => {
    const choices: ReportSourceCatalog = {
      sources: [
        { id: 'org', title: '组织', fields: [{ id: 'id', title: '标识', type: 'STRING' }, { id: 'name', title: '名称', type: 'STRING' }] },
        { id: 'sales', title: '收入', fields: [{ id: 'orgId', title: '组织', type: 'STRING' }, { id: 'amount', title: '金额', type: 'DECIMAL' }] },
        { id: 'goals', title: '目标', fields: [{ id: 'orgId', title: '组织', type: 'STRING' }, { id: 'amount', title: '金额', type: 'DECIMAL' }] },
      ],
      relations: [
        { id: 'salesByOrg', leftSource: 'org', leftField: 'id', rightSource: 'sales', rightField: 'orgId', multipliesLeft: true, leftPrimaryKey: true },
        { id: 'goalsByOrg', leftSource: 'org', leftField: 'id', rightSource: 'goals', rightField: 'orgId', multipliesLeft: true, leftPrimaryKey: true },
      ],
    };
    const design = reactive(newReportDesign('多事实'));
    const dataset = addDataset(design, 'org');
    dataset.relations = ['salesByOrg', 'goalsByOrg'];
    dataset.fields = [{ source: 'org', name: 'name', aggregation: 'NONE' },
      { source: 'sales', name: 'amount', aggregation: 'SUM' }, { source: 'goals', name: 'amount', aggregation: 'SUM' }];
    addComponent(design, dataset.id);
    expect(validateReportDesign(design, choices)).toContain(`数据集 ${dataset.id} 的关联可能导致重复统计`);
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: choices }, global: { stubs } });
    await wrapper.get('select[aria-label="数据集 1 的汇总方式"]').setValue('FACT_DISTINCT');
    expect(dataset.aggregationMode).toBe('FACT_DISTINCT');
    expect(validateReportDesign(design, choices)).not.toContain(`数据集 ${dataset.id} 的关联可能导致重复统计`);
    wrapper.unmount();
  });
  it('选择关联时通过两侧字段区分相同来源间的不同关系', () => {
    const choices: ReportSourceCatalog = {
      sources: [
        { id: 'orders', title: '订单', fields: [{ id: 'buyer', title: '购买人', type: 'STRING' }, { id: 'seller', title: '销售人', type: 'STRING' }] },
        { id: 'users', title: '用户', fields: [{ id: 'id', title: '标识', type: 'STRING' }] },
      ],
      relations: [
        { id: 'buyer', leftSource: 'orders', leftField: 'buyer', rightSource: 'users', rightField: 'id', multipliesLeft: false },
        { id: 'seller', leftSource: 'orders', leftField: 'seller', rightSource: 'users', rightField: 'id', multipliesLeft: false },
      ],
    };
    const design = reactive(newReportDesign('关联选择'));
    const dataset = addDataset(design, 'orders');
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: choices }, global: { stubs } });
    const editor = wrapper.get(`[data-report-dataset="${dataset.id}"]`);
    expect(editor.text()).toContain('订单 / 购买人 → 用户 / 标识');
    expect(editor.text()).toContain('订单 / 销售人 → 用户 / 标识');
    wrapper.unmount();
  });
  it('可批量添加不同来源字段，保留已有聚合并拒绝超限', async () => {
    const choices: ReportSourceCatalog = {
      sources: [
        { id: 'orders', title: '订单', fields: [{ id: 'org', title: '组织', type: 'STRING' }, { id: 'amount', title: '金额', type: 'DECIMAL' }] },
        { id: 'users', title: '用户', fields: [{ id: 'id', title: '标识', type: 'STRING' }, { id: 'name', title: '姓名', type: 'STRING' }] },
      ],
      relations: [{ id: 'owner', leftSource: 'orders', leftField: 'org', rightSource: 'users', rightField: 'id', multipliesLeft: false }],
    };
    const design = reactive(newReportDesign('批量字段'));
    const dataset = addDataset(design, 'orders');
    dataset.relations.push('owner');
    dataset.fields.push({ source: 'orders', name: 'amount', aggregation: 'SUM', sort: 'DESC' });
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: choices }, global: { stubs } });
    const select = wrapper.findAllComponents(stubs.ASelect).find((item) => item.attributes('aria-label') === '批量选择数据集 1 的字段')!;
    const filter = select.props('filterOption') as (input: string, option: { label: string; value: string }) => boolean;
    expect(filter('yh', { label: '用户 / 姓名', value: 'users:name' })).toBe(true);
    expect(filter('name', { label: '用户 / 姓名', value: 'users:name' })).toBe(true);
    expect(filter('金额', { label: '用户 / 姓名', value: 'users:name' })).toBe(false);
    select.vm.$emit('update:value', ['orders:org', 'users:name']);
    await flushPromises();
    await wrapper.get('button[aria-label="批量添加数据集 1 的字段"]').trigger('click');
    expect(dataset.fields).toEqual([
      { source: 'orders', name: 'amount', aggregation: 'SUM', sort: 'DESC' },
      { source: 'orders', name: 'org', aggregation: 'NONE' },
      { source: 'users', name: 'name', aggregation: 'NONE' },
    ]);
    while (dataset.fields.length < 64) dataset.fields.push({ source: 'orders', name: 'amount', aggregation: 'SUM' });
    select.vm.$emit('update:value', ['users:id']);
    await flushPromises();
    const warning = vi.spyOn(message, 'warning').mockImplementation(() => undefined as never);
    await wrapper.get('button[aria-label="批量添加数据集 1 的字段"]').trigger('click');
    expect(dataset.fields).toHaveLength(64);
    expect(warning).toHaveBeenCalledWith('一个数据集最多可添加 64 个展示字段');
    warning.mockRestore();
    wrapper.unmount();
  });
  it('主来源、关联、展示及筛选字段共用已加载目录的拼音及标识搜索', () => {
    const design = reactive(newReportDesign('目录搜索'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
    dataset.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'person' });
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    try {
      const selects = wrapper.findAllComponents(stubs.ASelect);
      for (const title of ['主要业务对象', '选择关联表', '展示字段', '筛选字段', '筛选值来源']) {
        const select = selects.find((item) => item.attributes('aria-label') === title)!;
        expect(select.attributes('show-search')).toBeDefined();
        const filter = select.props('filterOption') as (input: string, option: { label: string; value: string }) => boolean;
        const option = { label: '用户 / 姓名', value: 'users:name' };
        for (const keyword of ['姓名', 'yonghu', 'yh', 'NAME']) expect(filter(keyword, option)).toBe(true);
        expect(filter('收件箱', option)).toBe(false);
      }
    } finally { wrapper.unmount(); }
  });

  it('删除数据集后重用标识不会继承未提交的批量选择', async () => {
    const design = reactive(newReportDesign('批量选择'));
    addDataset(design, 'users');
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const select = wrapper.findAllComponents(stubs.ASelect).find((item) => item.attributes('aria-label') === '批量选择数据集 1 的字段')!;
    select.vm.$emit('update:value', ['users:name']);
    await flushPromises();
    const confirm = wrapper.findAllComponents(stubs.APopconfirm).find((item) => item.attributes('title') === '移除这份报表数据和关联的所有图表？')!;
    confirm.vm.$emit('confirm');
    await flushPromises();
    await wrapper.get('button[aria-label="添加数据集"]').trigger('click');
    expect(design.datasets[0]?.id).toBe('dataset1');
    const replacement = wrapper.findAllComponents(stubs.ASelect).find((item) => item.attributes('aria-label') === '批量选择数据集 1 的字段')!;
    expect(replacement.props('value')).toEqual([]);
    wrapper.unmount();
  });
  it('单独添加待选字段后自动移出批量待选列表', async () => {
    const design = reactive(newReportDesign('批量选择'));
    addDataset(design, 'users');
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const select = wrapper.findAllComponents(stubs.ASelect).find((item) => item.attributes('aria-label') === '批量选择数据集 1 的字段')!;
    select.vm.$emit('update:value', ['users:name']);
    await flushPromises();
    await wrapper.findAll('[data-report-dataset] button').find((item) => item.text() === '添加字段')!.trigger('click');
    expect(select.props('value')).toEqual([]);
    expect(design.datasets[0]?.fields[0]?.name).toBe('name');
    wrapper.unmount();
  });
  it('数据集名称按文本显示，不执行 HTML', () => {
    const design = reactive(newReportDesign('数据集'));
    const dataset = addDataset(design, 'users');
    dataset.title = '<img src=x onerror=alert(1)>';
    const component = addComponent(design, dataset.id);
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const preview = wrapper.get(`[data-report-component="${component.id}"] .dataset-link`);
    expect(preview.text()).toContain(dataset.title);
    expect(preview.find('img').exists()).toBe(false);
    expect(preview.html()).toContain('&lt;img');
    wrapper.unmount();
  });
  it('可设置数据集业务名称，清空后回退来源名称', async () => {
    const design = reactive(newReportDesign('数据集'));
    const first = addDataset(design, 'users');
    const second = addDataset(design, 'users');
    const component = addComponent(design, first.id);
    const input = { props: ['value'], emits: ['update:value'],
      template: '<input :value="value" @input="$emit(\'update:value\', $event.target.value)" />' };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog },
      global: { stubs: { ...stubs, AInput: input } } });
    const name = wrapper.get(`[data-report-dataset="${first.id}"] input[aria-label="数据集名称"]`);
    await name.setValue('本月收入');
    (wrapper.vm as any).openChartAssociation(component.id); await flushPromises();
    const select = wrapper.get('select[aria-label="关联报表数据集"]');
    expect(select.findAll('option').map((item) => item.text())).toEqual(['报表数据 1 · 本月收入（用户）', '报表数据 2 · 用户']);
    await name.setValue('   ');
    expect(validateReportDesign(design, catalog)).toContain(`数据集 ${first.id} 的名称无效`);
    await name.setValue('');
    expect(first.title).toBeUndefined();
    expect(second.title).toBeUndefined();
    expect(select.findAll('option')[0]!.text()).toBe('报表数据 1 · 用户');
    first.title = null;
    expect(validateReportDesign(design, catalog)).not.toContain(`数据集 ${first.id} 的名称无效`);
    wrapper.unmount();
  });
  it('切换已绑定组件的数据集前确认，取消保留原绑定', async () => {
    const design = reactive(newReportDesign('组件'));
    const first = addDataset(design, 'users');
    const second = addDataset(design, 'users');
    const component = addComponent(design, first.id);
    component.bindings.filter1 = 'parameter1';
    const confirm = vi.spyOn(Modal, 'confirm').mockReturnValue({ destroy: vi.fn(), update: vi.fn() } as never);
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    (wrapper.vm as any).openChartAssociation(component.id); await flushPromises();
    await wrapper.get('select[aria-label="关联报表数据集"]').setValue(second.id);
    (wrapper.vm as any).finishAssociation();
    expect(component.dataset).toBe(first.id);
    expect(component.bindings).toEqual({ filter1: 'parameter1' });
    expect(confirm).toHaveBeenCalledOnce();
    const options = confirm.mock.calls[0]![0] as { content: string; onOk: () => void };
    expect(options.content).toContain('清除');
    options.onOk();
    expect(component.dataset).toBe(second.id);
    expect(component.bindings).toEqual({});
    confirm.mockRestore(); wrapper.unmount();
  });

  it('编辑权限失效后不应用此前打开的切换确认', async () => {
    const design = reactive(newReportDesign('组件'));
    const first = addDataset(design, 'users');
    const second = addDataset(design, 'users');
    const component = addComponent(design, first.id);
    component.bindings.filter1 = 'parameter1';
    const confirm = vi.spyOn(Modal, 'confirm').mockReturnValue({ destroy: vi.fn(), update: vi.fn() } as never);
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    try {
      (wrapper.vm as any).openChartAssociation(component.id); await flushPromises();
      await wrapper.get('select[aria-label="关联报表数据集"]').setValue(second.id);
      (wrapper.vm as any).finishAssociation();
      const options = confirm.mock.calls[0]![0] as { onOk: () => void };
      await wrapper.setProps({ disabled: true });
      options.onOk();
      expect(component.dataset).toBe(first.id);
      expect(component.bindings).toEqual({ filter1: 'parameter1' });
    } finally { confirm.mockRestore(); wrapper.unmount(); }
  });

  it('拖动期间失去编辑权限后不改变布局', async () => {
    const design = reactive(newReportDesign('布局'));
    const first = addComponent(design, 'users');
    const second = addComponent(design, 'users');
    second.position.x = 6; second.position.y = 0;
    const before = { ...first.position };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    try {
      await wrapper.get(`[data-report-component="${first.id}"]`).trigger('dragstart');
      await wrapper.setProps({ disabled: true });
      await wrapper.get(`[data-report-component="${second.id}"]`).trigger('drop');
      expect(first.position).toEqual(before);
      expect(second.position.x).toBe(6);
    } finally { wrapper.unmount(); }
  });

  it('未绑定组件的数据集可以直接切换', async () => {
    const design = reactive(newReportDesign('组件'));
    const first = addDataset(design, 'users');
    const second = addDataset(design, 'users');
    const component = addComponent(design, first.id);
    const confirm = vi.spyOn(Modal, 'confirm');
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    (wrapper.vm as any).openChartAssociation(component.id); await flushPromises();
    const select = wrapper.get('select[aria-label="关联报表数据集"]');
    expect(select.findAll('option').map((item) => item.text())).toEqual(['报表数据 1 · 用户', '报表数据 2 · 用户']);
    await select.setValue(second.id);
    (wrapper.vm as any).finishAssociation();
    expect(component.dataset).toBe(second.id);
    await flushPromises();
    expect(wrapper.get(`[data-report-component="${component.id}"]`).text()).toContain('报表数据 2 · 用户');
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockRestore(); wrapper.unmount();
  });
  it('移除已绑定共享条件时先提示，确认后才解除所有组件绑定', async () => {
    const design = reactive(newReportDesign('共享条件'));
    const parameter = addParameter(design);
    const first = addComponent(design, 'users');
    const second = addComponent(design, 'users');
    first.bindings.filter1 = parameter.key;
    second.bindings.filter2 = parameter.key;
    const confirmation = { props: ['title', 'disabled'], emits: ['confirm'],
      template: '<span :data-title="title"><slot /><button v-if="!disabled" data-confirm @click="$emit(\'confirm\')">确认</button></span>' };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog },
      global: { stubs: { ...stubs, APopconfirm: confirmation } } });
    const area = wrapper.get(`[data-report-parameter="${parameter.key}"]`);
    expect(area.html()).toContain('解除组件绑定');
    await area.get('button[aria-label^="删除"]').trigger('click');
    expect(design.parameters).toHaveLength(1);
    expect(first.bindings.filter1).toBe(parameter.key);
    expect(second.bindings.filter2).toBe(parameter.key);
    await area.get('[data-confirm]').trigger('click');
    expect(design.parameters).toHaveLength(0);
    expect(first.bindings).toEqual({});
    expect(second.bindings).toEqual({});
    wrapper.unmount();
  });

  it('未绑定的共享条件可直接移除', async () => {
    const design = reactive(newReportDesign('共享条件'));
    const parameter = addParameter(design);
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const area = wrapper.get(`[data-report-parameter="${parameter.key}"]`);
    await area.get('button[aria-label^="删除"]').trigger('click');
    expect(design.parameters).toHaveLength(0);
    wrapper.unmount();
  });
  it('我的组织只匹配单值，我有权限的组织匹配集合，变量可在任一满足组中切换',async()=>{
    const design=reactive(newReportDesign('组织'));
    const data=addDataset(design,'users');
    data.filters.push({source:'users',name:'orgId',operator:'EQ',parameter:'org',groupPath:'O1'});
    const catalog:ReportSourceCatalog={relations:[],sources:[{id:'users',title:'用户',fields:[
      {id:'orgId',type:'ORGANIZATION',title:'所属组织'}]}],filterVariables:[
      {id:'CURRENT_ORG_ID',title:'我的组织',description:'只匹配当前所属组织',type:'ORGANIZATION',operator:'EQ',groupable:true},
      {id:'AUTHORIZED_ORG_IDS',title:'我有权限的组织',description:'按有效组织权限匹配',type:'ORGANIZATION',operator:'IN',groupable:true},
    ]};
    const w=mount(ReportDesignEditor,{props:{legacyDatasetEditor:true,modelValue:design,catalog},global:{stubs}});
    const control=w.findAll('select').find(item=>item.text().includes('我有权限的组织'))!;
    await control.setValue('CURRENT_ORG_ID');
    expect(data.filters[0]).toMatchObject({context:'CURRENT_ORG_ID',operator:'EQ',groupPath:'O1'});
    expect(w.text()).toContain('只匹配当前所属组织');
    await control.setValue('AUTHORIZED_ORG_IDS');
    expect(data.filters[0]).toMatchObject({context:'AUTHORIZED_ORG_IDS',operator:'IN',groupPath:'O1'});
    expect(w.text()).toContain('按有效组织权限匹配');
    w.unmount();
  });
  it('授权组织列表只能用于组织字段，并切回页面条件时恢复等于', async () => {
    const design = reactive(newReportDesign('组织'));
    const dataset = addDataset(design, 'users');
    dataset.filters.push({ source: 'users', name: 'orgId', operator: 'EQ', parameter: 'condition1' });
    const orgCatalog: ReportSourceCatalog = { relations: [], sources: [{ id: 'users', title: '用户', fields: [
      { id: 'orgId', title: '所属组织', type: 'ORGANIZATION' },
    ] }] };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: orgCatalog }, global: { stubs } });
    const selector = wrapper.findAll('select').find((item) => item.text().includes('我有权限的组织'))!;
    await selector.setValue('AUTHORIZED_ORG_IDS');
    expect(dataset.filters[0]).toEqual({ source: 'users', name: 'orgId', operator: 'IN', context: 'AUTHORIZED_ORG_IDS' });
    await selector.setValue('PARAMETER');
    expect(dataset.filters[0]?.operator).toBe('EQ');
    expect(dataset.filters[0]?.context).toBeUndefined();
    wrapper.unmount();
  });
  it('添加展示字段优先选择未使用字段，全部使用后仍允许重复聚合', async () => {
    const design = reactive(newReportDesign('字段'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
    const extended: ReportSourceCatalog = { relations: [], sources: [{ id: 'users', title: '用户', fields: [
      { id: 'name', title: '姓名', type: 'STRING' }, { id: 'id', title: '标识', type: 'STRING' },
    ] }] };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: extended }, global: { stubs } });
    const add = wrapper.findAll('[data-report-dataset] button').find((item) => item.text() === '添加字段')!;
    await add.trigger('click');
    expect(dataset.fields[1]).toEqual({ source: 'users', name: 'id', aggregation: 'NONE' });
    await add.trigger('click');
    expect(dataset.fields[2]).toEqual({ source: 'users', name: 'name', aggregation: 'NONE' });
    wrapper.unmount();
  });
  it('布局无法转换时提示并保留原布局', async () => {
    const warning = vi.spyOn(message, 'warning').mockReturnValue(undefined as never);
    const design = reactive(newReportDesign('布局'));
    design.layout = 'CANVAS';
    addComponent(design, 'users').position.x = -40;
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    await wrapper.findAll('button').find((item) => item.text() === '转换为按行布局')!.trigger('click');
    expect(design.layout).toBe('CANVAS');
    expect(warning).toHaveBeenCalledWith('布局超出可转换范围，请先调整组件位置或尺寸');
    warning.mockRestore();
    wrapper.unmount();
  });
  it('拖动网格卡片交换位置而不重排其他组件', async () => {
    const design = reactive(newReportDesign('布局'));
    const first = addComponent(design, 'users');
    const second = addComponent(design, 'users');
    second.position.x = 6; second.position.y = 0;
    const third = addComponent(design, 'users');
    const originalThird = { ...third.position };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    await wrapper.get(`[data-testid="report-grid-preview"] [data-report-component="${first.id}"]`).trigger('dragstart', { clientX: 20, clientY: 20 });
    await wrapper.get(`[data-testid="report-grid-preview"] [data-report-component="${second.id}"]`).trigger('drop', { clientX: 400, clientY: 20 });
    expect(first.position.x).toBe(6);
    expect(second.position.x).toBe(0);
    expect(third.position).toEqual(originalThird);
    wrapper.unmount();
  });
  it('自由画布拖动保留抓取点并计入滚动距离', async () => {
    const design = reactive(newReportDesign('布局'));
    design.layout = 'CANVAS';
    const component = addComponent(design, 'users');
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const canvas = wrapper.get('[data-testid="report-canvas-preview"]');
    const card = wrapper.get(`[data-report-component="${component.id}"]`);
    vi.spyOn(canvas.element, 'getBoundingClientRect').mockReturnValue({ left: 100, top: 200 } as DOMRect);
    vi.spyOn(card.element, 'getBoundingClientRect').mockReturnValue({ left: 130, top: 240 } as DOMRect);
    Object.defineProperty(canvas.element, 'scrollLeft', { value: 40, configurable: true });
    Object.defineProperty(canvas.element, 'scrollTop', { value: 60, configurable: true });
    await card.trigger('dragstart', { clientX: 150, clientY: 260 });
    await canvas.trigger('drop', { clientX: 350, clientY: 460 });
    expect(component.position.x).toBe(270);
    expect(component.position.y).toBe(300);
    Object.defineProperty(canvas.element, 'offsetWidth', { value: 500, configurable: true });
    vi.spyOn(canvas.element, 'getBoundingClientRect').mockReturnValue({ left: 100, top: 200, width: 1000 } as DOMRect);
    await card.trigger('dragstart', { clientX: 150, clientY: 260 });
    await canvas.trigger('drop', { clientX: 350, clientY: 460 });
    expect(component.position.x).toBe(155);
    expect(component.position.y).toBe(180);
    wrapper.unmount();
  });
  it('时间筛选项可指定范围开始或结束', async () => {
    const design = reactive(newReportDesign('范围'));
    const dataset = addDataset(design, 'events');
    dataset.fields.push({ source: 'events', name: 'time', aggregation: 'NONE' });
    dataset.filters.push({ source: 'events', name: 'time', operator: 'EQ', parameter: 'condition1' });
    const eventCatalog: ReportSourceCatalog = { sources: [{ id: 'events', title: '事件', fields: [
      { id: 'time', title: '时间', type: 'DATETIME' },
    ] }], relations: [] };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: eventCatalog }, global: { stubs } });
    const selector = wrapper.get('select[aria-label="时间范围边界"]');
    dataset.parameterBindings = { condition1: 'single', other: 'keep' };
    await selector.setValue('START');
    expect(dataset.parameterBindings).toEqual({ other: 'keep' });
    dataset.parameterBindings.condition1 = 'period';
    expect(dataset.filters[0]?.boundary).toBe('START');
    expect(dataset.filters[0]?.operator).toBe('GE');
    await selector.setValue('END');
    expect(dataset.filters[0]?.boundary).toBe('END');
    expect(dataset.filters[0]?.operator).toBe('LE');
    expect(dataset.parameterBindings.condition1).toBe('period');
    await selector.setValue('NONE');
    expect(dataset.parameterBindings).toEqual({ other: 'keep' });
    wrapper.unmount();
  });
  it('更换为枚举维度后清除不支持的求和，并仅展示可用聚合', async () => {
    const design = reactive(newReportDesign('状态分析'));
    const dataset = addDataset(design, 'items');
    dataset.fields.push({ source: 'items', name: 'amount', aggregation: 'SUM', display: 'MONEY', unit: '元' });
    const localCatalog: ReportSourceCatalog = { sources: [{ id: 'items', title: '申请', fields: [
      { id: 'amount', title: '金额', type: 'DECIMAL' },
      { id: 'status', title: '状态', type: 'ENUM', choices: [{ value: 'Issued', label: '已开具' }] },
    ] }], relations: [] };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: localCatalog }, global: { stubs } });
    const fieldSelect = wrapper.find('select[aria-label="展示字段"]');
    expect(fieldSelect).toBeDefined();
    await fieldSelect!.setValue('items:status');
    expect(dataset.fields[0]).toEqual({ source: 'items', name: 'status', aggregation: 'NONE' });
    const aggregateSelect = wrapper.findAll('select').find((item) => item.text().includes('直接显示 / 分组'));
    expect(aggregateSelect?.text()).toContain('计数');
    expect(aggregateSelect?.text()).not.toContain('求和');
    wrapper.unmount();
  });
  it('日期字段可选择按日或按月分组', async () => {
    const design = reactive(newReportDesign('趋势'));
    const dataset = addDataset(design, 'events');
    dataset.fields.push({ source: 'events', name: 'time', aggregation: 'NONE' });
    dataset.fields.push({ source: 'events', name: 'id', aggregation: 'COUNT' });
    const parameter = addParameter(design); parameter.type = 'TIME_GRAIN'; parameter.required = true; parameter.title = '粒度';
    const component = addComponent(design, dataset.id);
    const eventCatalog: ReportSourceCatalog = { sources: [{ id: 'events', title: '事件', fields: [
      { id: 'time', title: '时间', type: 'DATETIME' }, { id: 'id', title: '标识', type: 'STRING' },
    ] }], relations: [] };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: eventCatalog }, global: { stubs } });
    expect(wrapper.find('[aria-label="字段和时间分组说明"]').exists()).toBe(true);
    const selector = wrapper.get('select[aria-label="时间分组"]');
    await selector.setValue('MONTH');
    expect(dataset.fields[0]?.grain).toBe('MONTH');
    await selector.setValue('DAY');
    expect(dataset.fields[0]?.grain).toBe('DAY');
    await selector.setValue('PARAMETER');
    const local = dataset.fields[0]?.grainParameter;
    expect(local).toBeDefined();
    const option = datasetParameterChoices(dataset, eventCatalog).find((item) => item.localKey === local);
    expect(option?.type).toBe('TIME_GRAIN');
    expect(bindDatasetParameter(design, option!, parameter, true)).toBe(true);
    expect(component.bindings[local!]).toBe(parameter.key);
    wrapper.unmount();
  });
  it('枚举筛选显示受信选项并保存固定值', async () => {
    const design = reactive(newReportDesign('发票'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
    dataset.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'condition1' });
    const component = addComponent(design, dataset.id);
    component.bindings.condition1 = 'old';
    const enumCatalog: ReportSourceCatalog = { sources: [{ id: 'users', title: '用户', fields: [
      { id: 'name', title: '姓名', type: 'STRING' },
      { id: 'status', title: '状态', type: 'ENUM', choices: [{ value: 'Draft', label: '草稿' }, { value: 'Issued', label: '已开具' }] },
    ] }], relations: [] };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: enumCatalog }, global: { stubs } });
    await wrapper.get('select[aria-label="筛选字段"]').setValue('users:status');
    const valueSelect = wrapper.findAll('select').find((item) => item.text().includes('已开具'));
    expect(valueSelect).toBeDefined();
    await valueSelect!.setValue('LITERAL:Issued');
    expect(dataset.filters[0]).toEqual({ source: 'users', name: 'status', operator: 'EQ', literal: 'Issued' });
    expect(component.bindings).toEqual({});
    await valueSelect!.setValue('PARAMETER');
    expect(dataset.filters[0]?.literal).toBeUndefined();
    expect(dataset.filters[0]?.parameter).toMatch(/^condition\d+$/);
    wrapper.unmount();
  });
  it('可配置和取消展示字段排序', async () => {
    const design = reactive(newReportDesign('趋势'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog }, global: { stubs } });
    const selector = wrapper.get('select[aria-label="字段排序"]');
    await selector.setValue('ASC');
    expect(dataset.fields[0]?.sort).toBe('ASC');
    await selector.setValue('DESC');
    expect(dataset.fields[0]?.sort).toBe('DESC');
    await wrapper.get('input[aria-label="显示数量"]').setValue('10');
    expect(dataset.limit).toBe(10);
    await selector.setValue('NONE');
    expect(dataset.fields[0]?.sort).toBeUndefined();
    wrapper.unmount();
  });
  it('可将筛选值切换为可信当前用户，清除原页面条件绑定', async () => {
    const design = reactive(newReportDesign('本人用户'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
    dataset.filters.push({
      source: 'users',
      name: 'name',
      operator: 'EQ',
      parameter: 'condition1',
    });
    const component = addComponent(design, dataset.id);
    component.bindings.condition1 = 'pageUser';
    const wrapper = mount(ReportDesignEditor, {
      props: { legacyDatasetEditor: true, modelValue: design, catalog },
      global: { stubs },
    });
    const selector = wrapper
      .findAll('select')
      .find((item) => item.text().includes('当前登录用户'));
    expect(selector).toBeDefined();
    if (!selector) throw new Error('找不到身份筛选入口');
    await selector.setValue('CURRENT_USER_ID');
    expect(dataset.filters[0]).toEqual({
      source: 'users',
      name: 'name',
      operator: 'EQ',
      context: 'CURRENT_USER_ID',
    });
    expect(component.bindings).toEqual({});
    wrapper.unmount();
  });
  it.each([
    ['name', 'STRING', 'CURRENT_USER_NAME', '当前用户名称'],
    ['name', 'STRING', 'CURRENT_ORG_NAME', '当前组织名称'],
    ['name', 'STRING', 'CURRENT_TENANT_ID', '当前租户'],
    ['org', 'ORGANIZATION', 'CURRENT_ORG_ID', '我的组织'],
  ] as const)('可信上下文 %s 只在兼容字段上提供并保存', async (name, type, value, label) => {
    const design = reactive(newReportDesign('可信条件'));
    const dataset = addDataset(design, 'users');
    dataset.fields.push({ source: 'users', name, aggregation: 'NONE' });
    dataset.filters.push({ source: 'users', name, operator: 'EQ', parameter: 'condition1' });
    const component = addComponent(design, dataset.id); component.bindings.condition1 = 'old';
    const contextCatalog: ReportSourceCatalog = { sources: [{ id: 'users', title: '用户', fields: [
      { id: name, title: '字段', type },
    ] }], relations: [] };
    const wrapper = mount(ReportDesignEditor, { props: { legacyDatasetEditor: true, modelValue: design, catalog: contextCatalog }, global: { stubs } });
    const selector = wrapper.findAll('select').find((item) => item.text().includes(label));
    expect(selector).toBeDefined();
    await selector!.setValue(value);
    expect(dataset.filters[0]).toMatchObject({ source: 'users', name, operator: 'EQ', context: value });
    expect(component.bindings).toEqual({});
    wrapper.unmount();
  });
  it('通过报表数据集独立创建，再关联到新增图表并配置页面条件', async () => {
    const design=reactive(newReportDesign('用户分析'));
    const wrapper=mount(ReportDesignEditor,{props:{legacyDatasetEditor:true,modelValue:design,catalog},global:{stubs}});
    await wrapper.get('button[aria-label="添加数据集"]').trigger('click');
    await wrapper.findAll('[data-report-dataset] button').find(item=>item.text()==='添加字段')!.trigger('click');
    await wrapper.findAll('[data-report-dataset] button').find(item=>item.text()==='添加筛选')!.trigger('click');
    (wrapper.vm as any).closeDataset(true);await flushPromises();
    (wrapper.vm as any).beginAddChart();await flushPromises();
    await wrapper.get('[data-visual-kind="TABLE"]').trigger('click');
    design.components[0]!.selectedFields=[design.datasets[0]!.fields[0]!.fieldId!];
    (wrapper.vm as any).closeChart(true);await flushPromises();
    const choice=datasetParameterChoices(design.datasets[0]!,catalog)[0]!;const parameter=addParameter(design);parameter.title='姓名';
    expect(bindDatasetParameter(design,choice,parameter,true)).toBe(true);
    expect(design.datasets[0]?.fields[0]).toMatchObject({source:'users',name:'name',aggregation:'NONE'});
    expect(design.components[0]?.dataset).toBe(design.datasets[0]?.id);expect(design.components[0]?.bindings[choice.localKey]).toBe(parameter.key);
    await flushPromises();expect(wrapper.get('[aria-label="页面筛选条件预览"]').text()).toContain('姓名');wrapper.unmount();
  });

  it('历史背景图片仍可预览，修改颜色保留旧图片及内边距，图表可单独透明或恢复默认', async () => {
    const design = reactive(newReportDesign('旧背景'));
    const image = 'data:image/png;base64,YWJj';
    design.background = {mode:'IMAGE', image, imageFit:'COVER', padding:18};
    const chart = addComponent(design,'');
    chart.tone = 'LAVENDER';
    const wrapper = mount(ReportDesignEditor,{props:{modelValue:design,catalog},global:{stubs}});
    try {
      expect(wrapper.get('.design-canvas').attributes('style')).toContain('data:image/png');
      const report = wrapper.get('[aria-label="报表背景色模式"]');
      report.getComponent(GradientPicker).vm.$emit('confirm',{value:{name:'单色',angle:0,transparency:0,colors:[{color:'#334455',weight:1}]},presets:[]});
      await flushPromises();
      expect(design.background).toMatchObject({color:'#334455',mode:'GRADIENT',image,imageFit:'COVER',padding:18});
      expect(wrapper.get('.design-canvas').attributes('style')).not.toContain('data:image/png');
      (wrapper.vm as unknown as {openChart:(id:string)=>void}).openChart(chart.id);
      await flushPromises();
      await wrapper.get('.theme-editor .overview button').trigger('click');
      const control = wrapper.get('[aria-label="图表背景模式"]');
      control.getComponent(GradientPicker).vm.$emit('confirm',{value:{name:'透明',angle:0,transparency:100,colors:[{color:'#334455',weight:1}]},presets:[]});
      await flushPromises();
      expect(chart.background).toEqual({color:'#00000000'});
      expect(chart.tone).toBeUndefined();
      await control.get('input[type="checkbox"]').setValue(false);
      expect(chart.background).toBeUndefined();
      expect(chart.tone).toBe('INHERIT');
    } finally { wrapper.unmount(); }
  });
});
