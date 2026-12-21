import { expect, it } from 'vitest';
import { planReport } from '../../../agent-report-design';
import { metricError } from '../report-metrics';
import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import Editor from '../report-metric-editor.vue';
const catalog = {
  sources: [
    {
      id: 'sales',
      title: '销售',
      fields: ['revenue', 'cost'].map((id) => ({
        id,
        title: id,
        type: 'DECIMAL' as const,
      })),
    },
  ],
  relations: [],
};
const operations = [
  {
    dataset: 'd',
    set: {
      root: 'sales',
      fields: ['revenue', 'cost'].map((name) => ({
        fieldId: name,
        source: 'sales',
        name,
        aggregation: 'SUM',
      })),
    },
  },
  { component: 'c', set: { dataset: 'd', type: 'TABLE' } },
];
const args = { name: '报表', operations: JSON.stringify(operations) };
it('人工利润与助手利润率共享公式，禁止循环和失效依赖', async () => {
  const design = reactive(planReport(args, catalog).design);
  const dataset = design.datasets[0]!;
  const wrapper = mount(Editor, { props: { design, dataset, catalog } });
  await wrapper.get('input').setValue('利润');
  await wrapper.get('[aria-label="第一个指标"]').setValue('revenue');
  await wrapper.get('[aria-label="第二个指标"]').setValue('cost');
  await wrapper.get('button').trigger('click');
  expect(dataset.fields[2]?.formula?.op).toBe('SUB');
  const current = {
    reportId: '1',
    name: '报表',
    definitionVersion: 1,
    optimisticLock: 0,
    draft: JSON.parse(JSON.stringify(design)),
  };
  const steps = [
    {
      dataset: 'd',
      field: 'rate',
      set: { name: 'revenue', aggregation: 'CALC' },
    },
    {
      page: 'page',
      set: {
        metricLinks: [
          ...design.metricLinks!,
          {
            dataset: 'd',
            target: 'rate',
            left: 'derived1',
            right: 'revenue',
            op: 'RATE',
          },
        ],
      },
    },
  ];
  const next = planReport(
    { operations: JSON.stringify(steps) },
    catalog,
    current,
  ).design;
  expect(next.datasets[0]!.fields[3]?.formula?.op).toBe('ROUND');
  expect(metricError(next)).toBe('');
  next.metricLinks![0]!.left = 'rate';
  expect(metricError(next)).toContain('循环');
  next.metricLinks![0]!.left = 'missing';
  expect(metricError(next)).toContain('重新选择');
});
