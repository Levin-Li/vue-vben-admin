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
  it('日期范围识别并拒绝不兼容的页面条件', () => {
    const design = newReportDesign('筛选'); const dataset = addDataset(design, 'users');
    dataset.filters.push({ source: 'users', name: 'created', operator: 'GE', parameter: 'range1', boundary: 'START' });
    dataset.filters.push({ source: 'users', name: 'created', operator: 'LE', parameter: 'range1', boundary: 'END' });
    const options = datasetParameterChoices(dataset, catalog);
    expect(options).toHaveLength(1); expect(options[0]?.type).toBe('DATE_RANGE');
    expect(bindDatasetParameter(design, options[0]!, addParameter(design), true)).toBe(false);
  });
});
