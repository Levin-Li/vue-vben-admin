import { describe, expect, it } from 'vitest';
import { buildExcelXlsx } from '@levin/admin-framework/framework-commons/shared/crud-file-export';
import { defaultAxes, pivotGrid, type PivotData } from '../report-pivot';
const titles = ['区域', '月份', '去重人数'];
function example(): PivotData {
  return {
    rowCount: 1,
    columnCount: 1,
    rowTotal: true,
    columnTotal: true,
    interactive: true,
    rowSubtotals: true,
    columnSubtotals: true,
    rowSort: 'ASC',
    columnSort: 'ASC',
    position: 'END',
    totalLabel: '总计',
    subtotalLabel: '小计',
    emptyText: '—',
    levels: [
      {
        axes: [0, 1],
        values: [
          [null, '1', 1],
          ['华南', '2', 1],
        ],
      },
      {
        axes: [0],
        values: [
          [null, 1],
          ['华南', 1],
        ],
      },
      {
        axes: [1],
        values: [
          ['1', 1],
          ['2', 1],
        ],
      },
      { axes: [], values: [[1]] },
    ],
  };
}
describe('交叉表', () => {
  it('真实空值、空交点和总计独立，使用数据库去重结果', () => {
    const grid = pivotGrid(example(), titles, undefined);
    expect(grid.body).toEqual([
      ['—', '1', '—', '1'],
      ['华南', '—', '1', '1'],
      ['总计', '1', '1', '1'],
    ]);
    expect(grid.merges).toEqual([{ r: 0, c: 0, rows: 2, cols: 1 }]);
  });
  it('旋转和折叠使用对应维度，固定布局不能切换', () => {
    const data = example();
    const axes = { rowIds: ['1', '0'], columnIds: [], metricIds: ['2'] };
    const grid = pivotGrid(data, titles, undefined, axes, new Set(['r["1"]']));
    expect(grid.body).toEqual([
      ['1', '小计', '1'],
      ['2', '华南', '1'],
      ['2', '小计', '1'],
      ['总计', '', '1'],
    ]);
    data.interactive = false;
    expect(() => pivotGrid(data, titles, undefined, axes)).toThrow(/刷新/);
  });
  it('合计前置、降序及精确十进制舍入', () => {
    const data = example();
    data.digits = 2;
    data.position = 'START';
    data.columnSort = 'DESC';
    data.levels[3]!.values = [['-9007199254740993.015']];
    const grid = pivotGrid(data, titles, undefined);
    expect(grid.headers[0]).toEqual(['区域', '总计', '2', '1']);
    expect(grid.body[0]![1]).toBe('-9007199254740993.02');
  });
  it('缺少层级、越权指标及动态列超限时拒绝展示', () => {
    const data = example();
    expect(() =>
      pivotGrid(data, titles, undefined, {
        ...defaultAxes(data, titles),
        metricIds: ['3'],
      }),
    ).toThrow();
    data.levels.pop();
    expect(() => pivotGrid(data, titles, undefined)).toThrow();
    data.levels[0]!.values = Array.from({ length: 160 }, (_, i) => [
      '华南',
      i,
      1,
    ]);
    expect(() => pivotGrid(data, titles, undefined)).toThrow(/过大/);
  });
  it('工作簿仅合并表头，拒绝越界与重叠', () => {
    const fields = titles.map((label, i) => ({
      key: String(i),
      type: 'text' as const,
      label,
    }));
    const input = {
      fields,
      records: [],
      getFieldHeader: () => '',
      formatCellValue: () => '',
      headerRows: [titles, titles],
    };
    const area = { r: 0, c: 0, rows: 2, cols: 1 };
    expect(() =>
      buildExcelXlsx({ ...input, headerMerges: [area, area] }),
    ).toThrow(/重叠/);
    expect(() =>
      buildExcelXlsx({ ...input, headerMerges: [{ ...area, rows: 3 }] }),
    ).toThrow(/范围/);
  });
});

it('钻取按原始维度取值，跳过合计缺失维度、空分组及无数据交点',()=>{
  const grid=pivotGrid(example(),titles,undefined);
  expect(grid.point(1,2,[0,1])?.slice(0,2)).toEqual(['华南','2']);
  expect(grid.point(1,1,[0])).toBeUndefined();
  expect(grid.point(0,1,[0])).toBeUndefined();
  expect(grid.point(1,3,[0,1])).toBeUndefined();
  expect(grid.point(1,3,[0])?.[0]).toBe('华南');
});

it('指标排序沿用服务端完整汇总层级顺序，保持总计位置', () => {
  const data = example();
  data.metricSorted = true;
  data.levels[1]!.values = [['华南', '9'], [null, '2']];
  data.levels[2]!.values = [['2', '9'], ['1', '2']];
  const grid = pivotGrid(data, titles, undefined);
  expect(grid.rowPaths).toEqual([['华南'], [null], []]);
  expect(grid.colPaths).toEqual([['2'], ['1'], []]);
  expect(grid.body.at(-1)?.[0]).toBe('总计');
});
