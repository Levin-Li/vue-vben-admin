import { expect, it } from 'vitest';
import { planReport } from '../agent-report-design';

const catalog = {
  relations: [],
  sources: [
    {
      id: 'sales',
      title: '销售',
      fields: [{ id: 'amount', title: '收入', type: 'DECIMAL' as const }],
    },
  ],
};
const { design } = planReport(
  { name: '经营', source: 'sales', fields: 'amount:SUM', chart: 'METRIC' },
  catalog,
);
const current = {
  draft: design,
  name: '经营',
  reportId: 'example',
  definitionVersion: 1,
  optimisticLock: 0,
};
const plan = (...operations: object[]) =>
  planReport({ operations: JSON.stringify(operations) }, catalog, current);
it('助手按标识复制数据集、复制组件、重排及移除，原稿不变', () => {
  const next = plan(
    { dataset: 'dataset1', copyAs: 'second' },
    { component: 'component1', copyAs: 'detail' },
    { component: 'detail', set: { dataset: 'second', type: 'TABLE' } },
    { component: 'detail', moveTo: 0 },
  );
  expect(next.design.components.map((c) => c.id)).toEqual([
    'detail',
    'component1',
  ]);
  expect(next.design.datasets[1]?.fields).toEqual(design.datasets[0]?.fields);
  expect(
    plan(
      { component: 'component1', copyAs: 'detail' },
      { component: 'component1', remove: true },
    ).design.components[0]?.id,
  ).toBe('detail');
  expect(design.components).toHaveLength(1);
});
it('结构操作拒绝无效引用、重名和删除仍被绑定的数据集', () => {
  for (const op of [
    { dataset: 'dataset1', remove: true },
    { component: 'component1', copyAs: 'component1' },
    { component: 'component1', moveTo: 5 },
    { component: 'missing', remove: true },
    { dataset: 'dataset1', copyAs: '__proto__' },
    { component: 'component1', remove: true, set: { title: '覆盖' } },
  ])
    expect(() => plan(op)).toThrow();
});

// 复制带私有筛选的组件时，副本不能写回原筛选。
it('复制生成独立私有筛选并保持原数据集', () => {
  const draft = structuredClone(design);
  draft.parameters.push({
    key: 'privateAmount',
    title: '金额',
    owner: 'component1',
    type: 'NUMBER',
    required: false,
    requiredForAll: false,
  });
  draft.components[0]!.bindings.minimum = 'privateAmount';
  draft.datasets[0]!.filters.push({
    name: 'amount',
    source: 'sales',
    operator: 'GE',
    parameter: 'minimum',
  });
  const next = planReport(
    {
      operations: JSON.stringify([{ component: 'component1', copyAs: 'copy' }]),
    },
    catalog,
    { ...current, draft },
  ).design;
  expect(next.components[1]?.bindings.minimum).not.toBe('privateAmount');
  expect(
    next.parameters.find((p) => p.key === next.components[1]?.bindings.minimum)
      ?.owner,
  ).toBe('copy');
  expect(next.components[0]?.bindings.minimum).toBe('privateAmount');
});
