import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';

import type { ReportSourceCatalog } from '../../../api/report-definition-management-service';
import { addComponent, addDataset, newReportDesign } from '../report-design';
import ReportProjectionEditor from '../report-projection-editor.vue';
import { projectionError, projectionOptions, validProjection } from '../report-projection';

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
  it('外部固定表格可以隐藏排序列，交互图表只在排行时要求保留排序列', () => {
    const design = newReportDesign('趋势'); const dataset = addDataset(design, 'events');
    dataset.dataSourceId = 'external1';
    dataset.fields.push({ source: 'events', name: 'name', aggregation: 'NONE', fieldId: 'category' });
    dataset.fields.push({ source: 'events', name: 'amount', aggregation: 'SUM', fieldId: 'total', sort: 'DESC' });
    const component = addComponent(design, dataset.id); component.type = 'TABLE'; component.selectedFields = ['category'];
    const catalog: ReportSourceCatalog = { relations: [], sources: [{ id: 'events', title: '事件', fields: [
      { id: 'name', title: '名称', type: 'STRING' }, { id: 'amount', title: '金额', type: 'DECIMAL' },
    ] }] };
    dataset.limit = 5;
    expect(validProjection(component, dataset, catalog)).toBe(true);
    dataset.fields.push({ source: 'events', name: 'amount', aggregation: 'AVG', fieldId: 'average' });
    component.type = 'BAR'; component.selectedFields = ['category', 'average'];
    component.chartSelection = { multiDimension: false, dimensionCandidates: ['category'], metricCandidates: ['total', 'average'],
      defaultDimensions: ['category'], defaultMetrics: ['average'] };
    expect(validProjection(component, dataset, catalog)).toBe(false);
    delete dataset.limit;
    expect(validProjection(component, dataset, catalog)).toBe(true);
    expect(dataset.fields[1]?.sort).toBe('DESC');
  });
  it('全选仅使用可展示字段，区分同一字段的统计方式，清空不改数据集', async () => {
    const design = reactive(newReportDesign('选择表格字段'));
    const dataset = addDataset(design, 'orders');
    dataset.fields.push({ source: 'orders', name: 'amount', fieldId: 's', aggregation: 'SUM' },
      { source: 'orders', name: 'amount', fieldId: 'a', aggregation: 'AVG' },
      { source: 'orders', name: 'hidden', title: '不可见金额', fieldId: 'h', aggregation: 'COUNT' });
    const component = addComponent(design, dataset.id); component.selectedFields = ['h'];
    const catalog: ReportSourceCatalog = { relations: [], sources: [
      { id: 'orders', title: '订单', fields: [{ id: 'amount', title: '金额', type: 'DECIMAL' }] }] };
    const wrapper = mount(ReportProjectionEditor, { props: { design, dataset, component, catalog } });
    try {
      expect(wrapper.text()).toContain('金额（求和）');
      expect(wrapper.text()).toContain('金额（平均值）');
      expect(wrapper.text()).not.toContain('不可见金额');
      expect(validProjection(component, dataset, catalog)).toBe(false);
      await wrapper.get('[aria-label="全选展示字段"]').trigger('click');
      expect(component.selectedFields).toEqual(['s', 'a']);
      await wrapper.get('[aria-label="清空已选字段"]').trigger('click');
      expect(component.selectedFields).toEqual([]);
      expect(dataset.fields).toHaveLength(3);
    } finally { wrapper.unmount(); }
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
    expect(projectionError(component, dataset, catalog)).toContain('展示设置”中选择“分组字段');
    expect(projectionError(component, { ...dataset, fields: dataset.fields.slice(1) }, catalog)).toContain('分组 / 明细');
    component.selectedFields = ['category'];
    expect(projectionError(component, dataset, catalog)).toContain('勾选');
    expect(projectionError(component, { ...dataset, fields: dataset.fields.slice(0, 1) }, catalog)).toContain('输出字段');
    component.selectedFields = [];
    const wrapper = mount(ReportProjectionEditor, { props: { design, dataset, component, catalog }, global: { stubs: {
      ASelect: { props: ['value', 'options'], emits: ['change'], template: '<select :value="value" @change="$emit(\'change\', $event.target.value)"><option value="">选择</option><option v-for="item in options" :key="item.value" :value="item.value">{{ item.label }}</option></select>' },
    } } });
    await wrapper.findAll('input[type="checkbox"]').at(-1)!.setValue(true);
    expect(component.chartSelection?.defaultMetrics).toEqual(['metric']);
    await wrapper.get('[aria-label="分组字段"] input[type="checkbox"]').setValue(true);
    expect(component.selectedFields).toEqual(['category', 'metric']);
    wrapper.unmount();
  });
});

it('交叉表配置随行列移动同步展示顺序，可切回普通表格',async()=>{
  const design=reactive(newReportDesign('统计'));
  const dataset=addDataset(design,'events');
  dataset.fields.push({source:'events',name:'name',aggregation:'NONE',fieldId:'group'},
    {source:'events',name:'amount',aggregation:'NONE',fieldId:'amount'},
    {source:'events',name:'amount',aggregation:'SUM',fieldId:'total'});
  const component=reactive(addComponent(design,dataset.id));
  component.type='TABLE';
  const catalog:ReportSourceCatalog={relations:[],sources:[{id:'events',title:'事件',fields:[
    {id:'name',title:'名称',type:'STRING'},{id:'amount',title:'金额',type:'DECIMAL'}]}]};
  const wrapper=mount(ReportProjectionEditor,{props:{design,component,dataset,catalog}});
  await wrapper.find('input[type=checkbox]').setValue(true);
  expect(component.pivot?.columnIds).toEqual(['amount']);
  await wrapper.findAll('button').find(button=>button.text()==='转行')!.trigger('click');
  expect(component.pivot?.rowIds).toEqual(['group','amount']);
  expect(validProjection(component,dataset,catalog)).toBe(true);
  await wrapper.find('[aria-label=前移]').trigger('click');
  expect(component.selectedFields).toEqual(['amount','group','total']);
  await wrapper.find('input[type=checkbox]').setValue(false);
  expect(component.pivot).toBeUndefined();
  expect(wrapper.text()).toContain('表格显示列');
  expect(wrapper.text()).toContain('分组维度');
  expect(wrapper.find('select[aria-label="添加树表层级"]').exists()).toBe(false);
  expect(wrapper.find('[aria-label="搜索图表字段"]').exists()).toBe(false);
});
