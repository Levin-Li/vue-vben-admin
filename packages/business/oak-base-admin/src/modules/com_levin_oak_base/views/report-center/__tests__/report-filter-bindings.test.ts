import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import type { ReportSourceCatalog } from '../../../api/report-definition-management-service';
import { addComponent, addDataset, addParameter, newReportDesign, validateReportDesign } from '../report-design';
import { bindDatasetParameter, boundPageParameter, datasetParameterChoices } from '../report-filter-bindings';
import ReportFilterManager from '../report-filter-manager.vue';

const catalog: ReportSourceCatalog = { relations: [], sources: [{ id: 'users', title: '用户', fields: [
  { id: 'created', title: '创建时间', type: 'DATE' }, { id: 'name', title: '名称', type: 'STRING' },
] }] };

describe('页面筛选与数据集参数绑定', () => {
  function managerFor(design: ReturnType<typeof newReportDesign>, source: ReportSourceCatalog) {
    const wrapper = mount(ReportFilterManager, { props: { design, catalog: source } });
    const manager = wrapper.vm as unknown as {
      chosen: string[]; choices: ReturnType<typeof datasetParameterChoices>; saveBinding: () => void;
      openBinding: (parameter?: typeof design.parameters[number]) => void;
      blocked: (choice: ReturnType<typeof datasetParameterChoices>[number]) => boolean;
      useOrganization: boolean;
    };
    return { wrapper, manager };
  }

  it.each([false, true])('本地组织和外部组织标识可在同一页面绑定，先勾选外部 %s', (externalFirst) => {
    const design = reactive(newReportDesign('组织联动'));
    const source: ReportSourceCatalog = { relations: [], sources: [{ id: 'users', title: '用户', fields: [
      { id: 'org', title: '所属组织', type: 'ORGANIZATION' }, { id: 'name', title: '名称', type: 'STRING' },
    ] }] };
    const remote = addDataset(design, 'users'); remote.dataSourceId = 'db';
    const local = addDataset(design, 'users'); local.dataSourceId = '__system__';
    for (const dataset of [remote, local]) {
      dataset.fields.push({ source: 'users', name: 'name', aggregation: 'NONE' });
      dataset.filters.push({ source: 'users', name: dataset === remote ? 'name' : 'org', operator: 'EQ', parameter: 'department' });
      addComponent(design, dataset.id);
    }
    const { manager, wrapper } = managerFor(design, source);
    try {
      const keys = [remote.id + ':department', local.id + ':department'];
      manager.openBinding();
      manager.chosen = [keys[externalFirst ? 0 : 1]!];
      expect(manager.blocked(manager.choices[externalFirst ? 1 : 0]!)).toBe(false);
      manager.chosen = keys;
      manager.saveBinding();
      expect(design.parameters[0]).toMatchObject({ type: 'ORGANIZATION', title: '所属组织' });
      expect(design.components.map(item => item.bindings.department)).toEqual(['parameter1', 'parameter1']);
      expect(validateReportDesign(design, source)).toEqual([]);
      manager.openBinding(design.parameters[0]);
      expect(manager.chosen).toEqual(keys);
      manager.saveBinding();
      expect(design.parameters).toHaveLength(1);
      remote.dataSourceId = '__system__';
      expect(validateReportDesign(design, source).some(issue => issue.includes('类型不匹配'))).toBe(true);
    } finally { wrapper.unmount(); }
  });

  it.each([false, true])('外部文本字段是否明确使用组织选择器 %s', (organization) => {
    const design = reactive(newReportDesign('外部筛选'));
    const dataset = addDataset(design, 'users'); dataset.dataSourceId = 'db';
    dataset.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'orgId' });
    const { manager, wrapper } = managerFor(design, catalog);
    try {
      manager.openBinding(); manager.chosen = [dataset.id + ':orgId'];
      manager.useOrganization = organization;
      manager.saveBinding();
      expect(design.parameters[0]?.type).toBe(organization ? 'ORGANIZATION' : 'TEXT');
    } finally { wrapper.unmount(); }
  });

  it('枚举选项忽略顺序但须核对值和名称，冲突时保留原设计', () => {
    const design = reactive(newReportDesign('状态'));
    const dataset = addDataset(design, 'users');
    const list = [{ value: 'a', label: '草稿' }, { value: 'b', label: '发布' }];
    const source: ReportSourceCatalog = { relations: [], sources: [{ id: 'users', title: '用户',
      fields: [list, [...list].reverse(), [list[0]!, { value: 'b', label: '删除' }]].map((choices, index) =>
        ({ id: 'status' + index, title: '状态', type: 'ENUM', choices })) }] };
    for (const field of source.sources[0]!.fields)
      dataset.filters.push({ source: 'users', name: field.id, operator: 'EQ', parameter: field.id });
    const { manager, wrapper } = managerFor(design, source);
    try {
      manager.openBinding(); manager.chosen = [dataset.id + ':status0'];
      expect(manager.blocked(manager.choices[1]!)).toBe(false);
      expect(manager.blocked(manager.choices[2]!)).toBe(true);
      const before = JSON.stringify(design);
      manager.chosen.push(dataset.id + ':status2'); manager.saveBinding();
      expect(JSON.stringify(design)).toBe(before);
    } finally { wrapper.unmount(); }
  });

  it('达到 32 个条件后只允许修改已有绑定', () => {
    const design = reactive(newReportDesign('上限'));
    const dataset = addDataset(design, 'users');
    dataset.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'name' });
    for (let index = 0; index < 32; index++) addParameter(design);
    const { manager, wrapper } = managerFor(design, catalog);
    try {
      manager.chosen = [dataset.id + ':name']; manager.saveBinding();
      expect(design.parameters).toHaveLength(32);
      expect(dataset.parameterBindings).toBeUndefined();
      manager.openBinding(design.parameters[0]); manager.chosen = [dataset.id + ':name']; manager.saveBinding();
      expect(dataset.parameterBindings).toEqual({ name: 'parameter1' });
    } finally { wrapper.unmount(); }
  });

  it('权限失效后不能从字段新增筛选，旧版标题设置不再显示', async () => {
    const design = reactive(newReportDesign('只读筛选'));
    const wrapper = mount(ReportFilterManager, { props: { design, catalog } });
    const manager = wrapper.vm as unknown as { addFieldFilter: () => void };
    await wrapper.setProps({ disabled: true });
    manager.addFieldFilter();
    expect(design.parameters).toEqual([]);
    expect(wrapper.text()).not.toContain('标题显示');
    expect(design.filterLayout).toBeUndefined();
    wrapper.unmount();
  });
  it('权限失效后已打开的绑定确认和迟到的删除、默认值事件不能修改设计', async () => {
    const design = reactive(newReportDesign('只读筛选')); const dataset = addDataset(design, 'users');
    dataset.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'condition1' });
    const parameter = addParameter(design); parameter.type = 'TEXT';
    const wrapper = mount(ReportFilterManager, { props: { design, catalog } });
    const manager = wrapper.vm as unknown as { openBinding: (value: typeof parameter) => void; toggle: (item: unknown, checked: boolean) => void;
      choices: unknown[]; saveBinding: () => void; remove: (value: typeof parameter) => void; setDefault: (value: typeof parameter, context: string) => void };
    manager.openBinding(parameter); manager.toggle(manager.choices[0], true);
    const before = JSON.stringify(design);
    await wrapper.setProps({ disabled: true });
    manager.saveBinding(); expect(JSON.stringify(design)).toBe(before);
    manager.remove(parameter); expect(JSON.stringify(design)).toBe(before);
    manager.setDefault(parameter, 'CURRENT_USER_NAME');
    expect(JSON.stringify(design)).toBe(before);
    wrapper.unmount();
  });
  it('按数据集独立目录识别同名字段，固定上下文不会成为页面输入', () => {
    const design = reactive(newReportDesign('跨源筛选'));
    const first = addDataset(design, 'users'); const second = addDataset(design, 'users'); second.dataSourceId = 'external';
    first.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'condition1' });
    first.filters.push({ source: 'users', name: 'name', operator: 'EQ', context: 'CURRENT_USER_NAME' });
    second.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'condition1' });
    const external: ReportSourceCatalog = { relations: [], sources: [{ id: 'users', title: '外部表', fields: [{ id: 'name', title: '数值列', type: 'INTEGER' }] }] };
    const wrapper = mount(ReportFilterManager, { props: { design, catalog, catalogForDataset: (dataset) => dataset.dataSourceId ? external : catalog } });
    const manager = wrapper.vm as unknown as { choices: Array<{ datasetId: string; localKey: string; type: string }> };
    expect(manager.choices).toEqual([expect.objectContaining({ datasetId: first.id, localKey: 'condition1', type: 'TEXT' }),
      expect.objectContaining({ datasetId: second.id, localKey: 'condition1', type: 'NUMBER' })]);
    wrapper.unmount();
  });
  it('修改一项历史绑定时仍回显其他已绑定参数', () => {
    const design = newReportDesign('筛选'); const dataset = addDataset(design, 'users');
    dataset.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'name' });
    dataset.filters.push({ source: 'users', name: 'created', operator: 'EQ', parameter: 'date' });
    const chart = addComponent(design, dataset.id); const name = addParameter(design); const date = addParameter(design);
    date.type = 'DATE'; chart.bindings = { name: name.key, date: date.key };
    const choices = datasetParameterChoices(dataset, catalog);
    expect(bindDatasetParameter(design, choices.find((item) => item.localKey === 'name')!, name, false)).toBe(true);
    expect(boundPageParameter(design, choices.find((item) => item.localKey === 'date')!)).toBe(date.key);
    expect(chart.bindings.date).toBe(date.key);
  });
  it('确认历史筛选的已选数据集后，新图表也获得明确的页面绑定', () => {
    const design = reactive(newReportDesign('筛选')); const dataset = addDataset(design, 'users');
    dataset.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'condition1' });
    const first = addComponent(design, dataset.id); const second = addComponent(design, dataset.id);
    const parameter = addParameter(design); parameter.requiredForAll = true; first.bindings.condition1 = parameter.key;
    const wrapper = mount(ReportFilterManager, { props: { design, catalog } });
    const manager = wrapper.vm as unknown as { openBinding: (value: typeof parameter) => void; saveBinding: () => void };
    manager.openBinding(parameter); manager.saveBinding();
    expect(dataset.parameterBindings?.condition1).toBe(parameter.key);
    expect(second.bindings.condition1).toBe(parameter.key);
    expect(parameter.requiredForAll).toBe(false);
    wrapper.unmount();
  });
  it('图表私有条件不被识别为页面条件，已有图表的历史绑定仍可回显', () => {
    const design = newReportDesign('筛选'); const dataset = addDataset(design, 'users');
    dataset.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'condition1' });
    const chart = addComponent(design, dataset.id); const parameter = addParameter(design);
    parameter.owner = chart.id; chart.bindings.condition1 = parameter.key;
    const option = datasetParameterChoices(dataset, catalog)[0]!;
    expect(boundPageParameter(design, option)).toBeUndefined();
    delete parameter.owner; dataset.parameterBindings = {};
    expect(boundPageParameter(design, option)).toBe(parameter.key);
    delete chart.bindings.condition1;
    expect(boundPageParameter(design, option)).toBeUndefined();
    chart.bindings.condition1 = parameter.key;
    delete dataset.parameterBindings;
    expect(boundPageParameter(design, option)).toBe(parameter.key);
  });
  it('只绑定用户选择的数据集，不按内部同名参数自动联动', () => {
    const design = newReportDesign('筛选');
    const first = addDataset(design, 'users'); const second = addDataset(design, 'users');
    first.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'condition1' });
    second.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'condition1' });
    const one = addComponent(design, first.id); const two = addComponent(design, second.id);
    const parameter = addParameter(design); parameter.title = '名称';
    const option = datasetParameterChoices(first, catalog)[0]!;
    expect(bindDatasetParameter(design, option, parameter, true)).toBe(true);
    expect(one.bindings.condition1).toBe(parameter.key);
    expect(two.bindings.condition1).toBeUndefined();
    expect(boundPageParameter(design, datasetParameterChoices(second, catalog)[0]!)).toBeUndefined();
    expect(bindDatasetParameter(design, option, parameter, false)).toBe(true);
    expect(one.bindings.condition1).toBeUndefined();
  });
  it('时间范围两端分别选择，不能跨数据集拼接，未加入组件时也能完成绑定', () => {
    const design = reactive(newReportDesign('日期'));
    for (const id of ['a', 'b']) {
      const dataset = addDataset(design, 'users');
      dataset.id = id;
      dataset.filters.push({ source: 'users', name: 'created', operator: 'GE', parameter: 'from', boundary: 'START' },
        { source: 'users', name: 'created', operator: 'LE', parameter: 'to', boundary: 'END' });
    }
    const wrapper = mount(ReportFilterManager, { props: { design, catalog } });
    const manager = wrapper.vm as unknown as { chosen: string[]; saveBinding: () => void };
    expect(datasetParameterChoices(design.datasets[0]!, catalog).map((item) => item.label))
      .toEqual(['用户 / 创建时间（范围开始）', '用户 / 创建时间（范围结束）']);
    manager.chosen = ['a:from', 'b:to'];
    manager.saveBinding();
    expect(design.parameters).toEqual([]);
    manager.chosen = ['a:from', 'a:to'];
    manager.saveBinding();
    expect(design.parameters[0]).toMatchObject({ title: '创建时间范围', type: 'DATE_RANGE' });
    expect(design.datasets[0]?.parameterBindings).toEqual({ from: 'parameter1', to: 'parameter1' });
    expect(design.datasets[1]?.parameterBindings).toBeUndefined();
    wrapper.unmount();
  });
  it('日期范围已被占用时置灰添加筛选，可从原绑定调整，缺一端时不能完成', async () => {
    const design = reactive(newReportDesign('筛选'));
    const dataset = addDataset(design, 'users');
    dataset.filters.push({source:'users',name:'created',operator:'GE',parameter:'from',boundary:'START'},
      {source:'users',name:'created',operator:'LE',parameter:'to',boundary:'END'});
    const {wrapper, manager} = managerFor(design, catalog);
    try {
      const add = wrapper.get('.filter-add-actions button:last-child');
      expect(add.attributes('disabled')).toBeUndefined();
      await add.trigger('click');
      await wrapper.vm.$nextTick();
      const modal = wrapper.getComponent({name:'AModal'});
      expect(modal.props('okButtonProps').disabled).toBe(true);
      manager.chosen = [dataset.id + ':from'];
      await wrapper.vm.$nextTick();
      expect(modal.props('okButtonProps').disabled).toBe(true);
      manager.chosen.push(dataset.id + ':to');
      await wrapper.vm.$nextTick();
      expect(modal.props('okButtonProps').disabled).toBe(false);
      manager.saveBinding();
      await wrapper.vm.$nextTick();
      expect(add.attributes('disabled')).toBeDefined();
      expect(wrapper.text()).toContain('已全部绑定');
      expect(wrapper.get('.filter-actions button').attributes('disabled')).toBeUndefined();
    } finally { wrapper.unmount(); }
  });

  it('日期范围识别并拒绝不兼容的页面条件', () => {
    const design = newReportDesign('筛选'); const dataset = addDataset(design, 'users');
    dataset.filters.push({ source: 'users', name: 'created', operator: 'GE', parameter: 'range1', boundary: 'START' });
    dataset.filters.push({ source: 'users', name: 'created', operator: 'LE', parameter: 'range2', boundary: 'END' });
    const options = datasetParameterChoices(dataset, catalog);
    expect(options).toHaveLength(2); expect(options[0]?.type).toBe('DATE_RANGE');
    expect(bindDatasetParameter(design, options[0]!, addParameter(design), true)).toBe(false);
  });
});
