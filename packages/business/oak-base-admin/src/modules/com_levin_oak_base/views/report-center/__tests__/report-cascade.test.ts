import { expect, it } from 'vitest';
import { visibleChoices, resetChildren, cascadeIssue } from '../report-cascade';
import { newReportDesign } from '../report-design';
import { planReport } from '../../../agent-report-design';

const rules = [
  { parent: 'region', child: 'city', when: 'east', allow: ['A'] },
  { parent: 'city', child: 'street', when: 'A', allow: ['one'] },
];
const choices = [
  { value: 'A', label: '甲' },
  { value: 'B', label: '乙' },
];
const city = {
  key: 'city',
  type: 'ENUM' as const,
  choices,
  required: false,
  requiredForAll: false,
};
it('父值级联过滤且不扩大受权选项，变更后清空各层子值', () => {
  expect(visibleChoices(city, rules, { region: 'east' })).toEqual(
    choices.slice(0, 1),
  );
  expect(visibleChoices(city, rules, { region: 'west' })).toEqual([]);
  expect(
    visibleChoices(city, [{ ...rules[0]!, allow: ['secret'] }], {
      region: 'east',
    }),
  ).toEqual([]);
  expect(resetChildren('region', rules)).toEqual(['city', 'street']);
  const design = newReportDesign('级联');
  design.filterLayout = {
    direction: 'HORIZONTAL',
    label: 'TITLE',
    cascades: [
      ...rules,
      { parent: 'street', child: 'region', when: 'one', allow: ['east'] },
    ],
  };
  expect(
    cascadeIssue(
      design,
      new Map([
        ['region', ['east']],
        ['city', ['A']],
        ['street', ['one']],
      ]),
    ),
  ).toContain('循环');
});
it('助手只允许已绑定的公共枚举对，越界字段不允许保存', () => {
  const fields = [
    {
      id: 'region',
      title: '地区',
      type: 'ENUM' as const,
      choices: [{ value: 'east', label: '东' }],
    },
    { id: 'city', title: '市', type: 'ENUM' as const, choices },
  ];
  const catalog = {
    sources: [{ id: 'orders', title: '订单', fields }],
    relations: [],
  };
  const plan = (allow: string[]) =>
    planReport(
      {
        name: '订单',
        operations: JSON.stringify([
          {
            dataset: 'sales',
            set: {
              root: 'orders',
              fields: [
                { name: 'city', aggregation: 'COUNT', source: 'orders' },
              ],
              filters: fields.map((f) => ({
                name: f.id,
                source: 'orders',
                parameter: f.id,
                operator: 'EQ',
              })),
            },
          },
          ...fields.map((f) => ({
            parameter: f.id,
            set: { type: 'ENUM', title: f.title },
          })),
          {
            component: 'table',
            set: {
              title: '统计',
              dataset: 'sales',
              type: 'TABLE',
              bindings: { region: 'region', city: 'city' },
            },
          },
          {
            page: 'page',
            set: {
              filterLayout: {
                direction: 'HORIZONTAL',
                label: 'TITLE',
                cascades: [{ ...rules[0], allow }],
              },
            },
          },
        ]),
      },
      catalog,
    );
  expect(plan(['A']).design.filterLayout?.cascades).toHaveLength(1);
  expect(() => plan(['X'])).toThrow('级联');
});
