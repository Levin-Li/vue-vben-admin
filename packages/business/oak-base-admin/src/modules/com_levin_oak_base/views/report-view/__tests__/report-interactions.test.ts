import { describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { createReportRuntime, type ReportRuntimePage } from '../report-runtime';

function design(): ReportRuntimePage {
  const common = {
    columns: ['区域'],
    position: { x: 0, y: 0, width: 4, height: 4 },
    parameterKeys: [],
  };
  const local = {
    key: 'area',
    type: 'TEXT' as const,
    title: '区域',
    required: true,
    requiredForAll: false,
  };
  return {
    layout: 'GRID',
    title: '统计',
    parameters: [],
    background: {},
    components: [
      {
        ...common,
        id: 'source',
        type: 'BAR',
        title: '区域统计',
        columns: ['区域', '总额'],
        outputFieldIds: ['field-2', 'field-0'],
        interactions: [
          { fieldId: 'field-2', target: 'detail', key: 'area', mode: 'DRILL' },
          { fieldId: 'field-2', target: 'other', key: 'zone', mode: 'LINK' },
        ],
      },
      {
        ...common,
        id: 'detail',
        type: 'TABLE',
        title: '明细',
        localParameters: [local],
      },
      {
        ...common,
        id: 'other',
        type: 'TABLE',
        title: '关联',
        localParameters: [
          { ...local, key: 'zone', required: false },
          { ...local, key: 'keep', required: false },
        ],
      },
    ],
  };
}
const source = {
  rows: [
    ['华东', 0],
    ['华南', 1],
  ],
  outputFieldIds: ['field-2', 'field-0'],
  hasMore: false,
};
const empty = { rows: [], hasMore: false };
describe('钻取和联动', () => {
  it('批量应用原始分组值，保留独立条件并恢复原筛选', async () => {
    const page = design();
    const query = vi.fn(async (id: string) =>
      id === 'source' ? source : empty,
    );
    const runtime = createReportRuntime(page, query);
    await runtime.refresh({});
    expect(runtime.state.components.detail?.missingRequired).toBe(true);
    await runtime.changeLocalParameter('other', 'zone', '原值');
    await runtime.changeLocalParameter('other', 'keep', '不变');
    query.mockClear();
    expect(runtime.interact('source', source.rows[0]!)).toBe(true);
    await flushPromises();
    expect(runtime.state.linked?.detail).toBe('detail');
    expect(query.mock.calls).toEqual([
      ['detail', { area: '华东' }],
      ['other', { zone: '华东', keep: '不变' }],
    ]);
    expect(runtime.componentParameters(page.components[1]!)).toEqual({
      area: '华东',
    });
    await runtime.clearLinks();
    expect(runtime.state.components.detail?.missingRequired).toBe(true);
    expect(runtime.state.localParameters.other).toEqual({
      zone: '原值',
      keep: '不变',
    });
  });
  it('目标受限、空值或维度缺失均不触发任何请求', async () => {
    const page = design();
    const query = vi.fn(async (id: string) =>
      id === 'source' ? source : empty,
    );
    const runtime = createReportRuntime(page, query);
    await runtime.refresh({});
    query.mockClear();
    expect(runtime.interact('source', [null, 1])).toBe(false);
    expect(runtime.interact('source', ['', 1])).toBe(false);
    page.components[2]!.outputRestricted = true;
    expect(runtime.interact('source', ['甲', 1])).toBe(false);
    expect(query).not.toHaveBeenCalled();
    expect(runtime.state.linked).toBeUndefined();
  });
  it('连续点击后较早的明细响应不能覆盖新结果', async () => {
    let finish!: (value: typeof empty) => void;
    const runtime = createReportRuntime(design(), async (id, params) => {
      if (id === 'source') return source;
      if (params.area === '华东')
        return new Promise<typeof empty>((resolve) => {
          finish = resolve;
        });
      return { hasMore: false, rows: [[params.area]] };
    });
    await runtime.refresh({});
    runtime.interact('source', source.rows[0]!);
    runtime.interact('source', source.rows[1]!);
    await flushPromises();
    finish(empty);
    await flushPromises();
    expect(runtime.state.components.detail?.result?.rows).toEqual([['华南']]);
  });
});

it('明细可继续钻取，拒绝循环，逐级返回并恢复独立筛选', async () => {
  const page = design();
  page.components[1]!.interactions = [
    { fieldId: 'child', key: 'zone', target: 'other', mode: 'DRILL' },
  ];
  page.components[2]!.interactions = [
    { fieldId: 'child', key: 'area', target: 'detail', mode: 'DRILL' },
  ];
  const runtime = createReportRuntime(page, async (id) =>
    id === 'source'
      ? source
      : { ...empty, rows: [['下级']], outputFieldIds: ['child'] },
  );
  await runtime.refresh({});
  await runtime.changeLocalParameter('other', 'zone', '初始');
  expect(runtime.interact('source', source.rows[0]!)).toBe(true);
  await flushPromises();
  expect(runtime.interact('detail', ['下级'])).toBe(true);
  await flushPromises();
  expect(runtime.state.history).toHaveLength(1);
  expect(runtime.state.localParameters.detail?.area).toBe('华东');
  expect(runtime.state.localParameters.other?.zone).toBe('下级');
  expect(runtime.interact('other', ['循环'])).toBe(false);
  await runtime.previousLevel();
  expect(runtime.state.linked?.detail).toBe('detail');
  expect(runtime.state.localParameters.other?.zone).toBe('华东');
  await runtime.clearLinks();
  expect(runtime.state.localParameters.other?.zone).toBe('初始');
  expect(runtime.state.localParameters.detail?.area).toBeUndefined();
});
