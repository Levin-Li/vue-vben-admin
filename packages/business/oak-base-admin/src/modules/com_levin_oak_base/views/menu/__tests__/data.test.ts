import { describe, expect, it } from 'vitest';

import { useColumns } from '../data';

describe('menu table columns', () => {
  it('places localized view and source path columns at the end of data columns', () => {
    const columns = useColumns() || [];
    const fields = columns.map((column) => column.field);
    expect(columns.find((column) => column.field === 'name')?.title).toBe('菜单标签');
    expect(columns).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'viewPath',
          slots: { default: 'delayedPath' },
          title: '视图路径',
          width: 200,
        }),
        expect.objectContaining({
          field: 'sourceFilePath',
          slots: { default: 'delayedPath' },
          title: '源码文件路径',
          width: 200,
        }),
      ]),
    );
    expect(fields.slice(-3)).toEqual([
      'viewPath',
      'sourceFilePath',
      'operation',
    ]);
  });
});

it('字号放大时按设计尺寸换算所有列宽，窄容器不固定左右列', () => {
  const baseline = useColumns()!;
  const large = useColumns((value) => Math.round(value * 1.5), false)!;
  expect(large).toHaveLength(baseline.length);
  baseline.forEach((column, index) => {
    const next = large[index]!;
    expect(next.fixed).toBeUndefined();
    if (typeof column.width === 'number') expect(next.width).toBe(Math.round(column.width * 1.5));
    if (typeof column.minWidth === 'number') expect(next.minWidth).toBe(Math.round(column.minWidth * 1.5));
  });
  expect(baseline[0]?.fixed).toBe('left');
  expect(baseline.at(-1)?.fixed).toBe('right');
});
