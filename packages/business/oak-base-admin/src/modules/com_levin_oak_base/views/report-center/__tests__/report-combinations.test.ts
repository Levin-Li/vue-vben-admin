import { describe, expect, it, vi } from 'vitest';
import {
  combinationErrors,
  combinationView,
  combineRows,
  type ReportCombination,
} from '../report-combinations';
import {
  createReportRuntime,
  type ReportRuntimePage,
} from '../../report-view/report-runtime';

const table = (id: string) => ({
  id,
  title: id,
  type: 'TABLE' as const,
  position: { x: 0, y: 0, width: 12, height: 4 },
  dataset: id,
  columns: ['地区', '月份', '金额'],
  outputFieldIds: ['c0', 'c1', 'c2'],
});
const join: ReportCombination = {
  mode: 'LEFT',
  source: 'B',
  keys: [
    { left: 0, right: 0 },
    { left: 1, right: 1 },
  ],
  columns: [{ left: 2, right: 2, aggregate: 'SUM' }],
};
const result = (rows: unknown[][]) => ({
  rows,
  hasMore: false,
  outputFieldIds: ['c0', 'c1', 'c2'],
});
const page = () =>
  ({
    title: '经营分析',
    layout: 'GRID',
    background: {},
    components: ['A', 'B', 'C'].map(table),
    parameters: [],
    combinations: { A: join, B: { ...join, source: 'C' } },
  }) as ReportRuntimePage;

describe('有界表格组合', () => {
  it('复合键、空值、十进制预汇总与内关联', () => {
    const left = result([
      ['华南', 1, 0],
      ['华南', 2, 0],
      [null, 1, 0],
    ]);
    const right = result([
      ['华南', 1, '0.1'],
      ['华南', 1, '0.2'],
      [null, 1, '40'],
    ]);
    expect(combineRows(left, right, join, 3, 3)).toEqual([
      ['华南', 1, '0.3'],
      ['华南', 2, null],
      [null, 1, null],
    ]);
    expect(combineRows(left, right, { ...join, mode: 'INNER' }, 3, 3)).toEqual([
      ['华南', 1, '0.3'],
    ]);
    expect(() =>
      combineRows(
        left,
        right,
        { ...join, columns: [{ left: 2, right: 2 }] },
        3,
        3,
      ),
    ).toThrow('匹配到多行');
    expect(left.rows[0]?.[2]).toBe(0);
  });
  it('联合按映射追加，去重模式保留不同类型', () => {
    const left = result([['a', 1]]),
      right = result([
        [1, 'a'],
        ['1', 'a'],
      ]);
    const spec: ReportCombination = {
      mode: 'UNION',
      source: 'B',
      keys: [],
      columns: [
        { left: 0, right: 1 },
        { left: 1, right: 0 },
      ],
    };
    expect(combineRows(left, right, spec, 2, 2)).toEqual([
      ['a', 1],
      ['a', '1'],
    ]);
    expect(
      combineRows(left, right, { ...spec, mode: 'UNION_ALL' }, 2, 2),
    ).toHaveLength(3);
    expect(() =>
      combineRows(
        result(Array.from({ length: 1999 }, () => ['a', 1])),
        right,
        { ...spec, mode: 'UNION_ALL' },
        2,
        2,
      ),
    ).toThrow();
  });
  it('按授权可见的组织路径展开并拒绝环', () => {
    const spec: ReportCombination = {
      mode: 'DESCENDANTS',
      source: 'B',
      keys: [{ left: 0, right: 0 }],
      columns: [],
      tree: { parent: 1, root: 'a' },
    };
    const left = result([['a'], ['c'], ['outside']]);
    expect(
      combineRows(
        left,
        result([
          ['a', null],
          ['b', 'a'],
          ['c', 'b'],
        ]),
        spec,
        1,
        2,
      ),
    ).toEqual([['a'], ['c']]);
    expect(() =>
      combineRows(
        left,
        result([
          ['a', 'b'],
          ['b', 'a'],
        ]),
        spec,
        1,
        2,
      ),
    ).toThrow('循环');
    expect(() => combineRows(left, result([['b', 'a']]), spec, 1, 2)).toThrow(
      '根组织',
    );
  });
  it('多层合并复用每张表的原查询，局部刷新包含依赖，不覆盖基础输出', async () => {
    const send = vi.fn(async (id: string) =>
      result([['华南', 1, id === 'C' ? 8 : 1]]),
    );
    const runtime = createReportRuntime(page(), send);
    await runtime.refresh({});
    expect(send).toHaveBeenCalledTimes(3);
    expect(runtime.displayComponents.value.A?.result?.rows).toEqual([
      ['华南', 1, '8'],
    ]);
    expect(runtime.state.components.A?.result?.rows).toEqual([['华南', 1, 1]]);
    await runtime.refreshVisible(new Set(['A']));
    expect(send).toHaveBeenCalledTimes(6);
    runtime.dispose();
  });
  it('不合并分页截断、未授权、循环及不同版本数据', () => {
    const raw = Object.fromEntries(
      ['A', 'B', 'C'].map((id) => [
        id,
        {
          result: result([[id, 1, 1]]),
          loading: false,
          error: false,
          versionMismatch: false,
        },
      ]),
    );
    raw.C!.result.hasMore = true;
    const config = page();
    expect(combinationView(config, raw).A?.result).toBeNull();
    raw.C!.result.hasMore = false;
    config.combinations!.B!.restricted = true;
    expect(combinationView(config, raw).A?.result).toBeNull();
    config.combinations!.B!.source = 'A';
    expect(combinationView(config, raw).A?.result).toBeNull();
    expect(() =>
      combineRows({ ...result([]), snapshotId: 'v2' }, result([]), join, 3, 3),
    ).toThrow('版本');
    expect(
      combinationErrors({
        components: [
          { ...table('A'), combine: join },
          { ...table('B'), combine: { ...join, source: 'A' } },
        ],
        datasets: [],
      } as any).join(''),
    ).toContain('循环');
  });
});
