import { describe, expect, it, vi } from 'vitest';
import {
  combinationErrors,
  type ReportCombination,
} from '../report-combinations';
import {
  createReportRuntime,
  datasetPreviewPage,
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
  parameterKeys: [id],
});
const join: ReportCombination & { database: boolean } = {
  mode: 'LEFT',
  source: 'B',
  database: true,
  keys: [
    { left: 0, right: 0 },
    { left: 1, right: 1 },
  ],
  columns: [{ left: 2, right: 2, aggregate: 'SUM' }],
};
const result = (value: string) => ({
  rows: [['华南', 1, value]],
  hasMore: true,
  outputFieldIds: ['c0', 'c1', 'c2'],
});
const page = (): ReportRuntimePage => ({
  title: '经营分析',
  layout: 'GRID',
  background: {},
  components: [
    table('A'),
    { ...table('B'), queryOnly: true },
    { ...table('C'), queryOnly: true },
  ],
  parameters: ['A', 'B', 'C', 'other'].map((key) => ({
    key,
    type: 'TEXT',
    required: false,
    requiredForAll: false,
  })),
  combinations: { A: { ...join }, B: { ...join, source: 'C' } },
});

describe('数据库组合执行', () => {
  it('展示最终页，预览、局部刷新和翻页均不读取隐藏分支', async () => {
    const send = vi.fn(async (id: string) => result(id));
    const read = vi.fn(async ({ pageIndex, pageSize }) => ({
      pageIndex,
      pageSize,
      total: 1000000,
      result: result('后端第' + pageIndex + '页'),
      diagnostics: [],
      elapsedMs: 1,
      reused: false,
    }));
    const runtime = createReportRuntime(
      datasetPreviewPage(page(), [{ id: 'A', bindings: {} }]),
      send,
      { read, cancel: vi.fn() },
    );
    await runtime.refresh({ A: '1', B: '2', C: '3', other: '4' });
    expect(read).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0]?.[0]).toMatchObject({
      componentId: 'A',
      pageIndex: 1,
      pageSize: 50,
      parameters: { A: '1', B: '2', C: '3' },
    });
    expect(read.mock.calls[0]?.[0].parameters).not.toHaveProperty('other');
    await runtime.turn('A', 2, 100);
    expect(runtime.displayComponents.value.A?.result).toMatchObject({
      rows: [['华南', 1, '后端第2页']],
      stats: { total: 1000000 },
    });
    await runtime.refreshVisible(new Set(['A']));
    await runtime.refreshComponent('A');
    await runtime.refreshComponent('B');
    await runtime.turn('C', 1, 100);
    expect(read.mock.calls.map(([input]) => input.componentId)).toEqual([
      'A',
      'A',
      'A',
      'A',
    ]);
    expect(send).not.toHaveBeenCalled();
  });
  it('上游条件、私有参数及其必填状态影响下游，不泄漏给无关组件', async () => {
    const source = page();
    source.components[2]!.queryOnly = false;
    source.components[2]!.localParameters = [
      { key: 'region', type: 'TEXT', required: true, requiredForAll: false },
    ];
    source.components.push(table('other'));
    const send = vi.fn(
      async (id: string, _input: Readonly<Record<string, string>>) =>
        result(id),
    );
    const runtime = createReportRuntime(source, send);
    await runtime.refresh({});
    expect(runtime.state.components.A?.missingRequired).toBe(true);
    expect(send.mock.calls).toEqual([['other', {}]]);
    send.mockClear();
    await runtime.changeLocalParameter('C', 'region', '华南');
    expect(send.mock.calls).toEqual([
      ['A', { region: '华南' }],
      ['C', { region: '华南' }],
    ]);
    send.mockClear();
    await runtime.changeParameter({ C: '2026' }, 'C');
    expect(send.mock.calls).toEqual([
      ['A', { C: '2026', region: '华南' }],
      ['C', { C: '2026', region: '华南' }],
    ]);
    expect(runtime.componentParameters(source.components[0]!)).toEqual({
      C: '2026',
      region: '华南',
    });
  });
  it('拒绝旧服务器、缺失分支、循环和权限不完整，不展示原始结果', async () => {
    for (const modify of [
      (p: ReportRuntimePage) => {
        delete p.combinations!.A!.database;
      },
      (p: ReportRuntimePage) => {
        p.combinations!.B!.restricted = true;
      },
      (p: ReportRuntimePage) => {
        p.combinations!.B!.source = 'A';
      },
      (p: ReportRuntimePage) => {
        p.components.pop();
      },
      (p: ReportRuntimePage) => {
        p.components[2]!.outputRestricted = true;
      },
    ]) {
      const p = page();
      modify(p);
      const send = vi.fn(async (id: string) => result(id));
      const runtime = createReportRuntime(p, send);
      await runtime.refresh({});
      expect(send).not.toHaveBeenCalled();
      expect(runtime.displayComponents.value.A).toMatchObject({
        error: true,
        result: null,
      });
      expect(runtime.displayComponents.value.A?.hint).toBeTruthy();
    }
  });
  it('保留同源限榜语义，拒绝跨库、循环和列映射错误', () => {
    const design: any = {
      components: [{ ...table('A'), combine: join }, table('B')],
      datasets: [
        { id: 'A', fields: [{}, {}, {}] },
        {
          id: 'B',
          fields: [{}, {}, {}],
          limit: 10,
          dataSourceId: '__system__',
        },
      ],
    };
    expect(combinationErrors(design)).toEqual([]);
    design.datasets[1].dataSourceId = 'different';
    expect(combinationErrors(design).join('')).toContain('数据源');
    design.components[1].combine = { ...join, source: 'A' };
    expect(combinationErrors(design).join('')).toContain('循环');
    design.components[1].combine = {
      ...join,
      source: 'A',
      columns: [{ left: 4, right: 0 }],
    };
    expect(combinationErrors(design).join('')).toContain('列');
  });
});
