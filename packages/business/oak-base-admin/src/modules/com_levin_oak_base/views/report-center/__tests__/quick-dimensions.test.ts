import { it, expect } from 'vitest';
import { newReportDesign } from '../report-design';
import { editCharts } from '../quick-edit';
import { describeSources } from '../quick-chart';
import type { ReportSourceCatalog } from '../../../api/report-definition-management-service';
const catalog: ReportSourceCatalog = {
  sources: [
    {
      id: 'events',
      title: '记录',
      fields: [
        { id: 'id', title: '编号', type: 'STRING' },
        { id: 'time', title: '发生时间', type: 'DATETIME' },
        { id: 'status', title: '状态', type: 'STRING' },
        { id: 'amount', title: '金额', type: 'DECIMAL' },
        { id: 'org', title: '所属部门', type: 'STRING' },
      ],
    },
    {
      id: 'orgs',
      title: '部门',
      fields: [
        { id: 'id', title: '编号', type: 'STRING' },
        { id: 'name', title: '名称', type: 'STRING' },
      ],
    },
  ],
  relations: [
    {
      id: 'link',
      leftSource: 'events',
      rightSource: 'orgs',
      leftField: 'org',
      rightField: 'id',
      multipliesLeft: false,
    },
  ],
};
const spec = {
  title: '统计',
  type: 'TABLE',
  source: 'events',
  join: ['link'],
  group: ['orgs.name', 'status'],
  metrics: [
    ['UNIQUE', 'id'],
    ['AVG', 'amount'],
  ],
  dateRange: ['time', '2026-12-01', '2026-12-07'],
  where: ['status', 'NE', 'x'],
  having: ['COUNT', 'id', 'GE', '2'],
};
const create = (s: object) =>
  editCharts(newReportDesign('统计'), catalog, JSON.stringify(s));
const patch = (design: ReturnType<typeof create>, changes: object) =>
  editCharts(
    design,
    catalog,
    JSON.stringify({ operation: 'update', source: '统计', changes }),
  );
it('多维多指标，排序指向实际指标，隐藏汇总条件不进入展示列', () => {
  const plan = create({
    ...spec,
    sort: [
      { field: 'metric2', direction: 'DESC' },
      { field: 'orgs.name', direction: 'ASC' },
    ],
    limit: 10,
  });
  expect(plan.components[0]?.selectedFields).toEqual([
    'field1',
    'field2',
    'field3',
    'field4',
  ]);
  const d = plan.datasets[0]!;
  expect(d.having?.[0]?.fieldId).toBe('field5');
  expect(d.fields[3]).toMatchObject({ sort: 'DESC', sortPriority: 1 });
  expect(d.fields[0]).toMatchObject({ sort: 'ASC', sortPriority: 2 });
  expect(d.limit).toBe(10);
  expect(() => create({ ...spec, limit: 3 })).toThrow(/排序/);
  expect(() =>
    create({ ...spec, sort: [{ field: 'metric', direction: 'DESC' }] }),
  ).toThrow(/sort/);
  expect(() => create({ ...spec, type: 'PIE' })).toThrow(/饼图/);
});
it('真实时间粒度、组合维度、旧协议及按需发现', () => {
  for (const grain of ['DAY', 'WEEK', 'MONTH', 'QUARTER', 'YEAR']) {
    const x = create({
      ...spec,
      group: [{ field: 'time', grain }, 'status'],
      type: 'BAR',
    });
    expect(x.datasets[0]!.fields[0]!.grain).toBe(grain);
    expect(x.components[0]!.chartSelection?.defaultDimensions).toEqual([
      'field1',
      'field2',
    ]);
  }
  expect(
    create({
      source: 'events',
      title: '旧',
      group: 'time',
      grain: 'DAY',
      metric: ['COUNT', 'id'],
    }).datasets[0]!.fields[0]!.grain,
  ).toBe('DAY');
  expect(describeSources(catalog, 'events time')).toContain('DAY');
  expect(() =>
    create({ ...spec, group: { field: 'status', grain: 'DAY' } }),
  ).toThrow(/group/);
  expect(() =>
    create([
      { ...spec, group: ['status', 'missing'] },
      { ...spec, group: { field: 'time', grain: 'xyz' } },
    ]),
  ).toThrow(/第1项.*group.*第2项.*group/s);
});
it('增改删除单个条件不丢失原时间范围、分组、关联和 having', () => {
  const a = create(spec);
  const b = patch(a, {
    addWhere: ['amount', 'GT', 0],
    sort: [{ field: 'metric1', direction: 'ASC' }],
  });
  const c = patch(b, {
    replaceFilter: { index: 3, condition: ['amount', 'GE', 5] },
  });
  expect(c.datasets[0]!.filters[3]!.literal).toBe('5');
  const d = patch(c, { removeFilter: 3, group: 'status', sort: null });
  expect(d.datasets[0]!.filters).toEqual(a.datasets[0]!.filters);
  expect(d.datasets[0]!.relations).toEqual(['link']);
  expect(d.datasets[0]!.having?.[0]?.fieldId).toBe('field4');
  expect(d.components[0]!.selectedFields).toEqual([
    'field1',
    'field2',
    'field3',
  ]);
  expect(
    patch(b, { where: ['amount', 'GT', 2] }).datasets[0]!.filters.slice(0, 2),
  ).toEqual(a.datasets[0]!.filters.slice(0, 2));
  expect(
    patch(b, {
      dateRange: ['time', '2026-12-02', '2026-12-05'],
    }).datasets[0]!.filters.slice(2),
  ).toEqual(b.datasets[0]!.filters.slice(2));
});
it('交叉表仅使用明确选择的行维度与列维度，独立于普通明细表', () => {
  const chart = create({ ...spec, pivotRows: 1 }).components[0]!;
  expect(chart.pivot).toMatchObject({
    rowIds: ['field1'],
    columnIds: ['field2'],
    metricIds: ['field3', 'field4'],
  });
  expect(() => create({ ...spec, pivotRows: 2 })).toThrow(/pivotRows/);
  expect(() => create({ ...spec, plotMode: 'STACK' })).toThrow(/plotMode/);
});
it('移除分组重新绑定既有指标排序，修改显示类型保留同一查询', () => {
  const original = create({
    ...spec,
    sort: [{ field: 'metric2', direction: 'DESC' }],
    limit: 3,
  });
  const smaller = patch(original, { group: 'status' });
  expect(smaller.datasets[0]?.fields[2]).toMatchObject({
    aggregation: 'AVG',
    sort: 'DESC',
  });
  expect(smaller.datasets[0]?.limit).toBe(3);
  const bar = patch(original, { type: 'BAR' });
  expect(bar.components[0]?.chartSelection?.defaultDimensions).toEqual([
    'field1',
    'field2',
  ]);
  const table = patch(bar, { type: 'TABLE' });
  expect(table.components[0]?.chartSelection).toBeUndefined();
  expect(table.datasets[0]).toEqual(original.datasets[0]);
});
it('追加条件保留原有或分支，拒绝歧义、未知粒度、无效区间及禁用来源', () => {
  const x = create({
    ...spec,
    dateRange: undefined,
    where: ['OR', ['status', 'EQ', 'a'], ['status', 'EQ', 'b']],
  });
  const y = patch(x, { addWhere: ['amount', 'GE', 0] });
  expect(y.datasets[0]?.filterMatch).toBe('ALL');
  expect(y.datasets[0]?.filters.map((f) => f.groupPath)).toEqual([
    'O1',
    'O1',
    undefined,
  ]);
  expect(() =>
    create({
      ...spec,
      metrics: [
        ['AVG', 'amount'],
        ['SUM', 'amount'],
      ],
      sort: [{ field: 'amount', direction: 'DESC' }],
    }),
  ).toThrow(/sort/);
  expect(() => create({ ...spec, group: 'time', grain: 'HOUR' })).toThrow(
    /grain/,
  );
  expect(() =>
    create({ ...spec, dateRange: ['time', '2026-12-08', '2026-12-01'] }),
  ).toThrow(/日期/);
  expect(() => create({ ...spec, group: ['time', 'time'] })).toThrow(/重复/);
  expect(() => patch(x, { removeFilter: 22 })).toThrow(/下标/);
  expect(() =>
    patch(x, { sort: [{ field: 'metric1', direction: 'near' }] }),
  ).toThrow(/sort/);
  expect(() => create({ ...spec, source: 'tenants' })).toThrow();
});
it('换分组不允许隐式更换原排序字段；显式清除限榜、排序、时间粒度不影响其他条件', () => {
  const original = create({
    ...spec,
    group: 'time',
    grain: 'MONTH',
    sort: [{ field: 'time', direction: 'ASC', nulls: 'LAST' }],
    limit: 1,
  });
  expect(() => patch(original, { group: 'status' })).toThrow(/排序/);
  expect(() => patch(original, { sort: null })).toThrow(/排序/);
  const next = patch(original, { grain: null, limit: null, sort: null });
  expect(next.datasets[0]!.fields[0]?.grain).toBeUndefined();
  expect(next.datasets[0]!.limit).toBeUndefined();
  expect(next.datasets[0]!.filters).toEqual(original.datasets[0]!.filters);
});
it('日期范围跨年按整天处理，增量修改保留已有口径，失败批次不污染原设计', () => {
  const original = create({
    ...spec,
    group: 'time',
    grain: 'DAY',
    dateRange: ['time', '2024-02-29', '2024-12-31'],
  });
  expect(original.datasets[0]?.filters[1]?.literal).toBe('2025-01-01T00:00:00');
  const old = JSON.stringify(original);
  expect(() =>
    editCharts(
      original,
      catalog,
      JSON.stringify([
        {
          operation: 'update',
          source: '统计',
          changes: { addWhere: ['org', 'EQ', 'demo'] },
        },
        { operation: 'update', source: '统计', changes: { removeFilter: 100 } },
      ]),
    ),
  ).toThrow(/第2项/);
  expect(JSON.stringify(original)).toBe(old);
});
