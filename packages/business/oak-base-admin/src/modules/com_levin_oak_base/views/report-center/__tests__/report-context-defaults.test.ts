import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';
import { addComponent, addDataset, addParameter, newReportDesign, validateReportDesign } from '../report-design';
import ReportFilterManager from '../report-filter-manager.vue';
import ReportChartFilterEditor from '../report-chart-filter-editor.vue';

const stubs = {
  ASelect: { props: ['value', 'options'], emits: ['change'], template: '<select :value="value" @change="$emit(\'change\', $event.target.value)"><option v-for="item in options" :key="item.value" :value="item.value">{{ item.label }}</option></select>' },
  AInput: { template: '<input />' }, AButton: { template: '<button><slot /></button>' },
  ASwitch: { template: '<span />' }, ATooltip: { template: '<span><slot /></span>' },
  APopconfirm: { template: '<span><slot /></span>' }, AModal: { template: '<div />' },
};

describe('筛选条件上下文默认值', () => {
  it('当前组织 ID 允许 TEXT 或 ORGANIZATION 默认值，不允许数字默认值', () => {
    const design = newReportDesign('测试'); design.layoutRows = [];
    const parameter = addParameter(design); parameter.defaultContext = 'CURRENT_ORG_ID';
    const catalog = { sources: [], relations: [] };
    parameter.type = 'TEXT'; expect(validateReportDesign(design, catalog)).not.toContain(`筛选条件 ${parameter.title || parameter.key} 的默认值类型不匹配`);
    parameter.type = 'ORGANIZATION'; expect(validateReportDesign(design, catalog)).not.toContain(`筛选条件 ${parameter.title || parameter.key} 的默认值类型不匹配`);
    parameter.type = 'NUMBER'; expect(validateReportDesign(design, catalog)).toContain(`筛选条件 ${parameter.title || parameter.key} 的默认值类型不匹配`);
  });
  it('可选当前用户或租户并可恢复为无默认值', async () => {
    const design = reactive(newReportDesign('测试'));
    const parameter = addParameter(design);
    parameter.type = 'TEXT';
    const wrapper = mount(ReportFilterManager, { props: { design, catalog: { sources: [], relations: [] } }, global: { stubs } });
    const select = wrapper.get('select[aria-label="筛选条件默认值"]');
    await select.setValue('CURRENT_USER_ID');
    expect(parameter.defaultContext).toBe('CURRENT_USER_ID');
    await select.setValue('CURRENT_USER_NAME');
    expect(parameter.defaultContext).toBe('CURRENT_USER_NAME');
    for (const key of ['CURRENT_USER_LOGIN_NAME', 'CURRENT_USER_NICKNAME', 'CURRENT_USER_EMAIL', 'CURRENT_USER_TELEPHONE']) {
      await select.setValue(key); expect(parameter.defaultContext).toBe(key);
    }
    await select.setValue('CURRENT_ORG_NAME');
    expect(parameter.defaultContext).toBe('CURRENT_ORG_NAME');
    await select.setValue('CURRENT_TENANT_ID');
    expect(parameter.defaultContext).toBe('CURRENT_TENANT_ID');
    await select.setValue('CURRENT_ORG_ID');
    expect(parameter.defaultContext).toBe('CURRENT_ORG_ID');
    await select.setValue('');
    expect(parameter.defaultContext).toBeUndefined();
    wrapper.unmount();
  });
  it('图表自己的筛选条件可配置同样的初始值', async () => {
    const design = reactive(newReportDesign('测试'));
    const dataset = addDataset(design, 'users');
    dataset.filters.push({ source: 'users', name: 'name', operator: 'EQ', parameter: 'who' });
    const chart = addComponent(design, dataset.id);
    const parameter = addParameter(design);
    parameter.type = 'TEXT'; parameter.owner = chart.id;
    chart.bindings.who = parameter.key;
    const wrapper = mount(ReportChartFilterEditor, { props: { design, component: chart, catalog: {
      relations: [], sources: [{ id: 'users', title: '用户', fields: [{ id: 'name', title: '名称', type: 'STRING' }] }],
    } }, global: { stubs } });
    const select = wrapper.get('select[aria-label="图表筛选默认值"]');
    await select.setValue('CURRENT_USER_ID');
    expect(parameter.defaultContext).toBe('CURRENT_USER_ID');
    for (const key of ['CURRENT_USER_LOGIN_NAME', 'CURRENT_USER_NICKNAME', 'CURRENT_USER_EMAIL', 'CURRENT_USER_TELEPHONE']) {
      await select.setValue(key); expect(parameter.defaultContext).toBe(key);
    }
    await select.setValue('CURRENT_ORG_ID');
    expect(parameter.defaultContext).toBe('CURRENT_ORG_ID');
    await select.setValue('');
    expect(parameter.defaultContext).toBeUndefined();
    wrapper.unmount();
  });
});
