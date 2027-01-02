import { mount } from '@vue/test-utils';
import { it, expect } from 'vitest';
import Card from '../report-design-preview-card.vue';
import { addComponent, addDataset, newReportDesign } from '../report-design';
import { newRule } from '../report-formats';
import type {
  ReportComponent,
  ReportSourceCatalog,
} from '../../../api/report-definition-management-service';

function preview(
  mode: ReportComponent['plotMode'],
  type: ReportComponent['type'] = 'BAR',
) {
  const design = newReportDesign('销售分析');
  const dataset = addDataset(design, 'sales');
  const names = ['渠道', '收入', '成本'];
  const catalog: ReportSourceCatalog = {
    sources: [
      {
        id: 'sales',
        title: '销售',
        fields: names.map((title, i) => ({
          id: 'f' + i,
          title,
          type: i ? 'DECIMAL' : 'STRING',
        })),
      },
    ],
    relations: [],
  };
  names.forEach((title, i) =>
    dataset.fields.push({
      source: 'sales',
      name: 'f' + i,
      fieldId: 'f' + i,
      title,
      aggregation: i ? 'SUM' : 'NONE',
    }),
  );
  const component = addComponent(design, dataset.id);
  component.type = type;
  component.plotMode = mode;
  component.selectedFields =
    mode === 'GAUGE' || type === 'PIE' ? ['f0', 'f1'] : ['f0', 'f1', 'f2'];
  component.formatRules = [newRule('f1', 'NUMBER')];
  const wrapper = mount(Card, {
    props: { component, catalog, dataset },
    global: {
      stubs: {
        ReportChart: {
          name: 'ChartSample',
          props: ['rows', 'paints', 'cells', 'columns'],
          template: '<div/>',
        },
      },
    },
  });
  const props = wrapper.getComponent({ name: 'ChartSample' }).props();
  wrapper.unmount();
  return props;
}
it('仪表盘和地图使用合法示例并保留条件样式', () => {
  const gauge = preview('GAUGE');
  expect(gauge.rows).toEqual([['示例甲', 72]]);
  expect(gauge.paints[0][1].bold).toBe(true);
  expect(preview('MAP').rows[0]).toEqual(['示例甲', 116.4, 39.9]);
});
it('饼图和百分比堆叠使用固定示例占比，不请求业务数据', () => {
  expect(
    preview(undefined, 'PIE').cells.map(
      (c: { percent1: string }) => c.percent1,
    ),
  ).toEqual(['20', '30', '50']);
  expect(preview('PERCENT').cells[0]).toMatchObject({
    percent1: '40',
    percent2: '60',
  });
});

it.each(['LINE', 'BAR', 'PIE', 'TABLE', 'METRIC'] as const)('未关联的 %s 仅在设计画布展示带蒙版的样本', async type => {
  const component = { ...addComponent(newReportDesign('示意'), ''), type };
  const before = JSON.stringify(component);
  const wrapper = mount(Card, {
    props: { component, live: true, catalog: { sources: [], relations: [] } },
    global: { stubs: { ReportChart: true, MetricReading: true } },
  });
  try {
    expect(wrapper.get('.design-sample-mask').text()).toBe('未关联数据');
    expect(wrapper.find(type === 'TABLE' ? 'tbody tr' : type === 'METRIC' ? 'metric-reading-stub' : 'report-chart-stub').exists()).toBe(true);
    expect(JSON.stringify(component)).toBe(before);
    await wrapper.setProps({ component: { ...component, dataset: 'bound' } });
    expect(wrapper.find('.design-sample-mask').exists()).toBe(false);
    expect(wrapper.text()).toContain('请选择报表数据和展示字段');
  } finally { wrapper.unmount(); }
});
