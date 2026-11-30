import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';

import type { ReportSourceCatalog } from '../../../api/report-definition-management-service';
import { addComponent, addDataset, newReportDesign } from '../report-design';
import ReportProjectionEditor from '../report-projection-editor.vue';

describe('图表字段选择', () => {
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
    await wrapper.get('input[type="checkbox"]').setValue(true);
    expect(component.selectedFields).toEqual(['', 'metric']);
    await wrapper.get('select').setValue('category');
    expect(component.selectedFields).toEqual(['category', 'metric']);
    wrapper.unmount();
  });
});
