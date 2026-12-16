import { expect, it } from 'vitest';

import { planReport } from '../agent-report-design';

const catalog = {
  sources: [
    {
      id: 'users',
      title: '用户',
      fields: [
        { id: 'id', title: '用户ID', type: 'STRING' as const },
        { id: 'date', title: '日期', type: 'DATE' as const },
      ],
    },
  ],
  relations: [],
};
const args = {
  name: '用户数',
  fields: 'id:COUNT',
  source: 'users',
  chart: 'METRIC',
};
it('生成统计卡片并定向修改，不改变原始草稿', () => {
  const { design } = planReport(args, catalog);
  expect(design.components[0]).not.toHaveProperty('titleFontScale');
  Object.assign(design.components[0] ?? {}, { titleFontScale: 1.25 });
  const next = planReport(
    { componentId: 'component1', title: '新标题' },
    catalog,
    {
      name: '用户数',
      reportId: '1',
      definitionVersion: 1,
      optimisticLock: 1,
      draft: design,
    },
  );
  expect(next.component?.title).toBe('新标题');
  expect(next.component?.titleFontScale).toBe(1.25);
  expect(design.components[0]?.title).toBe('用户数');
  expect(next.design.datasets).toEqual(design.datasets);
});
it('支持按日汇总和可选日期范围', () => {
  const { design } = planReport(
    {
      ...args,
      fields: 'date:NONE:DAY:ASC,id:COUNT',
      chart: 'LINE',
      dateField: 'date',
    },
    catalog,
  );
  expect(design.datasets[0]?.filters).toHaveLength(2);
});
it.each(['x', 'id:SQL', 'id:SUM', 'id:COUNT:DAY'])(
  '拒绝错误字段 %s',
  (fields) => expect(() => planReport({ ...args, fields }, catalog)).toThrow(),
);
