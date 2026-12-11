import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';

import type { ReportSourceCatalog } from '../../../api/report-definition-management-service';
import { addComponent, addDataset, newReportDesign } from '../report-design';
import ReportProjectionEditor from '../report-projection-editor.vue';
import { projectionOptions, validProjection } from '../report-projection';

describe('图表字段选择', () => {
  it('聚合数据集不把数值分组字段当指标，纯明细和旧图表仍兼容', () => {
    const design = newReportDesign('趋势');
    const dataset = addDataset(design, 'events');
    dataset.fields.push({ source: 'events', name: 'name', aggregation: 'NONE', fieldId: 'category' });
    dataset.fields.push({ source: 'events', name: 'amount', aggregation: 'NONE', fieldId: 'rawNumber' });
    dataset.fields.push({ source: 'events', name: 'amount', aggregation: 'SUM', fieldId: 'total' });
    const component = addComponent(design, dataset.id);
    component.type = 'LINE'; component.selectedFields = ['category', 'total'];
    component.chartSelection = { multiDimension: false, dimensionCandidates: ['category'], metricCandidates: ['rawNumber', 'total'], defaultDimensions: ['category'], defaultMetrics: ['total'] };
    const catalog: ReportSourceCatalog = { relations: [], sources: [{ id: 'events', title: '事件', fields: [
      { id: 'name', title: '名称', type: 'STRING' }, { id: 'amount', title: '金额', type: 'DECIMAL' },
    ] }] };
    expect(projectionOptions(dataset, catalog).find((item) => item.id === 'rawNumber')?.metric).toBe(false);
    expect(validProjection(component, dataset, catalog)).toBe(false);
    component.chartSelection.metricCandidates = ['total'];
    expect(validProjection(component, dataset, catalog)).toBe(true);
    delete component.chartSelection; component.selectedFields = ['category', 'rawNumber'];
    expect(validProjection(component, dataset, catalog)).toBe(true);
    dataset.fields.pop();
    component.chartSelection = { multiDimension: false, dimensionCandidates: ['category'], metricCandidates: ['rawNumber'], defaultDimensions: ['category'], defaultMetrics: ['rawNumber'] };
    expect(validProjection(component, dataset, catalog)).toBe(true);
  });
  it('外部数据集即使没有排行上限，也必须保留排序字段', () => {
    const design = newReportDesign('趋势'); const dataset = addDataset(design, 'events');
    dataset.dataSourceId = 'external1';
    dataset.fields.push({ source: 'events', name: 'name', aggregation: 'NONE', fieldId: 'category' });
    dataset.fields.push({ source: 'events', name: 'amount', aggregation: 'SUM', fieldId: 'total', sort: 'DESC' });
    const component = addComponent(design, dataset.id); component.type = 'TABLE'; component.selectedFields = ['category'];
    const catalog: ReportSourceCatalog = { relations: [], sources: [{ id: 'events', title: '事件', fields: [
      { id: 'name', title: '名称', type: 'STRING' }, { id: 'amount', title: '金额', type: 'DECIMAL' },
    ] }] };
    expect(validProjection(component, dataset, catalog)).toBe(false);
    component.selectedFields = ['category', 'total'];
    expect(validProjection(component, dataset, catalog)).toBe(true);
    dataset.dataSourceId = '__system__'; component.selectedFields = ['category'];
    expect(validProjection(component, dataset, catalog)).toBe(true);
  });
  it('允许先选择指标，再选择分类维度，保留先前指标', async () => {
    const design = reactive(newReportDesign('趋势'));
    const dataset = addDataset(design, 'events');
    dataset.fields.push({ source: 'events', name: 'name', aggregation: 'NONE', fieldId: 'category' });
    dataset.fields.push({ source: 'events', name: 'amount', aggregation: 'SUM', fieldId: 'metric' });
    const component = addComponent(design, dataset.id);
    component.type = 'LINE'; component.selectedFields = [];
    const catalog: ReportSourceCatalog = { relations: [], sources: [{ id: 'events', title: '事件', fields: [
      { id: 'name', title: '名称', type: 'STRING' }, { id: 'amount', title: '金额', type: 'DECIMAL' },
    ] }] };
    const wrapper = mount(ReportProjectionEditor, { props: { design, dataset, component, catalog }, global: { stubs: {
      ASelect: { props: ['value', 'options'], emits: ['change'], template: '<select :value="value" @change="$emit(\'change\', $event.target.value)"><option value="">选择</option><option v-for="item in options" :key="item.value" :value="item.value">{{ item.label }}</option></select>' },
    } } });
    await wrapper.findAll('input[type="checkbox"]').at(-1)!.setValue(true);
    expect(component.selectedFields).toEqual(['', 'metric']);
    await wrapper.get('select').setValue('category');
    expect(component.selectedFields).toEqual(['category', 'metric']);
    wrapper.unmount();
  });
});
