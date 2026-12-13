import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import type { ReportSourceCatalog } from '../../../api/report-definition-management-service';
import { addComponent, addDataset, addParameter, newReportDesign } from '../report-design';
import { bindDatasetParameter, boundPageParameter, datasetParameterChoices } from '../report-filter-bindings';
import ReportFilterManager from '../report-filter-manager.vue';

const catalog: ReportSourceCatalog = { relations: [], sources: [{ id: 'users', title: '用户', fields: [
  { id: 'created', title: '创建时间', type: 'DATE' }, { id: 'name', title: '名称', type: 'STRING' },
] }] };

describe('页面筛选与数据集参数绑定', () => {
  it('权限失效后的迟到显示设置事件不能修改设计', async () => {
    const design = reactive(newReportDesign('只读筛选'));
    const wrapper = mount(ReportFilterManager, { props: { design, catalog } });
    const manager = wrapper.vm as unknown as { setFilterLayout: (key: 'label', value: string) => void };
    await wrapper.setProps({ disabled: true });
    manager.setFilterLayout('label', 'PLACEHOLDER');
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
  it('日期范围识别并拒绝不兼容的页面条件', () => {
    const design = newReportDesign('筛选'); const dataset = addDataset(design, 'users');
    dataset.filters.push({ source: 'users', name: 'created', operator: 'GE', parameter: 'range1', boundary: 'START' });
    dataset.filters.push({ source: 'users', name: 'created', operator: 'LE', parameter: 'range2', boundary: 'END' });
    const options = datasetParameterChoices(dataset, catalog);
    expect(options).toHaveLength(2); expect(options[0]?.type).toBe('DATE_RANGE');
    expect(bindDatasetParameter(design, options[0]!, addParameter(design), true)).toBe(false);
  });
});
