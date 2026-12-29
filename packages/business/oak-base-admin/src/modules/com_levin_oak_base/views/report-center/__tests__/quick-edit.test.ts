import { it, expect } from 'vitest';
import { newReportDesign } from '../report-design';
import { editCharts } from '../quick-edit';
import type { ReportSourceCatalog } from '../../../api/report-definition-management-service';

const catalog: ReportSourceCatalog = {
  sources: [
    {
      id: 'readings',
      title: '水位',
      fields: [
        { id: 'station', title: '站点', type: 'STRING' },
        { id: 'zone', title: '分区', type: 'STRING' },
        { id: 'level', title: '高度', type: 'DECIMAL' },
        { id: 'id', title: '编号', type: 'STRING' },
      ],
    },
  ],
  relations: [],
};
const create = {
  source: 'readings',
  title: '概览',
  group: 'station',
  metric: ['AVG', 'level'],
  where: ['level', 'GT', '2'],
  having: ['COUNT', 'id', 'GE', '2'],
};
const run = (data: unknown, design = newReportDesign('观测')) =>
  editCharts(design, catalog, JSON.stringify(data));
it('复制修改隔离原查询，复用原有筛选和统计后筛选', () => {
  const a = run(create);
  const b = run(
    {
      operation: 'duplicate',
      source: 'component1',
      changes: { group: 'zone', title: '分区概览', metric: ['MAX', 'level'] },
    },
    a,
  );
  expect(a.components).toHaveLength(1);
  expect(b.datasets).toHaveLength(2);
  expect(b.datasets[0]).toEqual(a.datasets[0]);
  expect(b.datasets[1]?.fields[0]?.name).toBe('zone');
  expect(b.datasets[1]?.fields[1]?.aggregation).toBe('MAX');
  expect(b.datasets[1]?.filters).toEqual(a.datasets[0]?.filters);
  expect(b.datasets[1]?.having).toEqual(a.datasets[0]?.having);
});
it('批量失败定位条目，不修改输入，不接受跨权限属性', () => {
  const a = run(create),
    before = JSON.stringify(a);
  expect(() =>
    run(
      [
        {
          operation: 'update',
          source: 'component1',
          changes: { title: '新标题' },
        },
        {
          operation: 'update',
          source: 'component1',
          changes: { metric: ['SUM', 'zone'] },
        },
      ],
      a,
    ),
  ).toThrow(/第2项.*COUNT/);
  expect(() =>
    run(
      {
        operation: 'update',
        source: 'component1',
        changes: { scopeConditions: [] },
      },
      a,
    ),
  ).toThrow();
  expect(JSON.stringify(a)).toBe(before);
});
it('引用与布局复用原操作，不允许连带修改其它图或删除被引用的数据集', () => {
  const a = run(create);
  const b = run(
    {
      operation: 'reference',
      source: 'dataset1',
      changes: { title: '趋势', type: 'LINE', columns: 2 },
    },
    a,
  );
  expect(b.datasets).toHaveLength(1);
  expect(b.components[1]?.position.width).toBe(6);
  expect(() =>
    run({ operation: 'deleteDataset', source: 'dataset1' }, b),
  ).toThrow(/引用/);
  const c = run(
    {
      operation: 'update',
      source: 'component2',
      changes: { where: ['level', 'GT', '7'] },
    },
    b,
  );
  expect(c.datasets[0]?.filters[0]?.literal).toBe('2');
  expect(c.datasets[1]?.filters[0]?.literal).toBe('7');
  const d = run(
    [
      { operation: 'delete', source: 'component2' },
      { operation: 'deleteDataset', source: 'dataset2' },
    ],
    c,
  );
  expect(d.components).toHaveLength(1);
  expect(d.datasets).toHaveLength(1);
});
it('复制受控共享数据只保留绑定，不改写共享定义', () => {
  const a = run(create);
  Object.assign(a.datasets[0]!, {
    sharedDatasetId: 's',
    sharedDatasetVersion: 3,
  });
  expect(
    run(
      {
        operation: 'reference',
        source: 'dataset1',
        changes: { title: '图二' },
      },
      a,
    ).components[1]?.dataset,
  ).toBe('dataset1');
  expect(() =>
    run(
      { operation: 'update', source: 'component1', changes: { group: 'zone' } },
      a,
    ),
  ).toThrow(/共享/);
});

it('无效网格边界、冲突和改变关联权限都不能更新设计', () => {
  const design = run(create);
  const edit = (changes: unknown) =>
    run({ operation: 'update', source: 'component1', changes }, design);
  expect(() => edit({ position: { x: 11, width: 2 } })).toThrow(/网格/);
  expect(() => edit({ position: { height: 0 } })).toThrow(/尺寸/);
  expect(() => edit({ join: ['injected'] })).toThrow(/属性/);
  expect(design.components[0]?.position.x).toBe(0);
});
