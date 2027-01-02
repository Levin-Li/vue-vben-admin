import { expect, it } from 'vitest';
import { resolvePeriod, capturePreset, resolvePreset } from '../report-presets';
import { createReportRuntime, type ReportRuntimePage } from '../report-runtime';
it('跨年、闰月、周一和最近月份以本地日历为准', () => {
  const now = new Date(2024, 2, 1, 16);
  expect(resolvePeriod({ kind: 'PREV_MONTH' }, 'DATE_RANGE', now)).toBe(
    '2024-02-01/2024-02-29',
  );
  expect(resolvePeriod({ kind: 'WEEK' }, 'DATE_RANGE', now)).toBe(
    '2024-02-26/2024-03-03',
  );
  expect(resolvePeriod({ kind: 'PREV_QUARTER' }, 'DATE_RANGE', now)).toBe(
    '2023-10-01/2023-12-31',
  );
  expect(resolvePeriod({ kind: 'DAYS', n: 2 }, 'DATETIME_RANGE', now)).toBe(
    '2024-02-29T00:00:00/2024-03-01T23:59:59',
  );
  expect(resolvePeriod({ kind: 'MONTHS', n: 2 }, 'DATE_RANGE', now)).toBe(
    '2024-02-01/2024-03-01',
  );
});
it('收藏排除联动值，版本变化或筛选撤销时拒绝整组应用', () => {
  const page: ReportRuntimePage = {
    snapshotId: '7',
    title: '名单',
    layout: 'GRID',
    background: {},
    parameters: [],
    components: [
      {
        id: 'people',
        type: 'TABLE',
        title: '人员',
        columns: ['姓名'],
        outputFieldIds: ['field-0'],
        position: { x: 0, y: 0, width: 4, height: 3 },
        localParameters: [
          { key: 'area', type: 'TEXT', required: false, requiredForAll: false },
        ],
      },
    ],
  };
  const rt = createReportRuntime(page, async () => ({
    rows: [],
    hasMore: false,
  }));
  rt.state.localParameters.people = { area: '华东' };
  rt.state.linked = {
    source: 'a',
    label: '联动',
    values: [{ target: 'people', key: 'area', previous: '华南' }],
  };
  const saved = capturePreset(page, rt.state, {}, false);
  expect(resolvePreset(page, saved).locals.people).toEqual({ area: '华南' });
  page.snapshotId = '8';
  expect(() => resolvePreset(page, saved)).toThrow();
  page.snapshotId = '7';
  page.components[0]!.localParameters = [];
  expect(() => resolvePreset(page, saved)).toThrow();
});

it('动态周期的全部选项在跨年时按日历计算', () => {
  const dt = new Date(2026, 0, 1, 10);
  const expected = {
    TODAY: '2026-01-01/2026-01-01',
    YESTERDAY: '2025-12-31/2025-12-31',
    WEEK: '2025-12-29/2026-01-04',
    PREV_WEEK: '2025-12-22/2025-12-28',
    MONTH: '2026-01-01/2026-01-31',
    PREV_MONTH: '2025-12-01/2025-12-31',
    QUARTER: '2026-01-01/2026-03-31',
    PREV_QUARTER: '2025-10-01/2025-12-31',
    YEAR: '2026-01-01/2026-12-31',
    PREV_YEAR: '2025-01-01/2025-12-31',
    DAYS: '2025-12-31/2026-01-01',
    MONTHS: '2025-12-01/2026-01-01',
    MTD: '2026-01-01/2026-01-01',
  };
  for (const key of Object.keys(expected) as (keyof typeof expected)[])
    expect(resolvePeriod({ kind: key, n: 2 }, 'DATE_RANGE', dt)).toBe(
      expected[key],
    );
  expect(() => resolvePeriod({ kind: 'DAYS', n: 0 }, 'DATE', dt)).toThrow();
});
it('应用收藏的图表字段时检查所有可选项，拒绝撤权的字段和错误的透视布局', () => {
  const option = {
    id: 'group',
    title: '类别',
    format: { kind: 'PLAIN' as const },
  };
  const page: ReportRuntimePage = {
    snapshotId: '1',
    title: '统计',
    layout: 'GRID',
    background: {},
    parameters: [],
    components: [
      {
        id: 'chart',
        type: 'BAR',
        title: '类别',
        columns: ['类别', '人数'],
        position: { x: 0, y: 0, width: 4, height: 3 },
        chartSelection: {
          multiDimension: false,
          dimensions: [option],
          metrics: [
            { ...option, id: 'people' },
            { ...option, id: 'total' },
          ],
          defaultDimensions: ['group'],
          defaultMetrics: ['people'],
        },
      },
    ],
  };
  const rt = createReportRuntime(page, async () => ({
    rows: [],
    hasMore: false,
  }));
  rt.state.selections.chart!.metrics = ['total'];
  const saved = capturePreset(page, rt.state, {}, true);
  expect(resolvePreset(page, saved).selections.chart?.metrics).toEqual([
    'total',
  ]);
  expect(() =>
    resolvePreset(page, {
      ...saved,
      pivots: { chart: { rowIds: ['0'], columnIds: [], metricIds: ['1'] } },
    }),
  ).toThrow();
  page.components[0]!.chartSelection!.metrics.pop();
  expect(() => resolvePreset(page, saved)).toThrow();
});

it('浏览器收藏不包含固定日期，七天相对范围在应用时跨月滚动', async () => {
  const p: ReportRuntimePage = {title:'渠道', layout:'GRID', background:{}, snapshotId:'v1',components:[],
    parameters:[{key:'when',title:'时间',type:'DATE_RANGE',required:false,requiredForAll:false},
      {key:'channel',title:'渠道',type:'TEXT',required:false,requiredForAll:false}]};
  const runtime=createReportRuntime(p,async()=>({rows:[],hasMore:false}));
  await runtime.refresh({when:'2026-01-01/2026-01-07',channel:'线上'});
  const fixed=capturePreset(p,runtime.state,{},false,true);
  expect(fixed.values).toEqual({channel:'线上'});
  const saved=capturePreset(p,runtime.state,{when:{kind:'DAYS',n:7}},false,true);
  expect(JSON.stringify(saved)).not.toContain('2026-01-01');
  expect(resolvePreset(p,saved,new Date(2026,1,3)).shared.when).toBe('2026-01-28/2026-02-03');
  expect(resolvePreset(p,saved,new Date(2026,1,4)).shared.when).toBe('2026-01-29/2026-02-04');
  runtime.dispose();
});

it('固定指标收藏能恢复维度子集，不能调换顺序或改指标', async () => {
  const format = {kind: 'PLAIN' as const};
  const model: ReportRuntimePage = {title:'趋势',layout:'GRID',background:{},parameters:[],components:[{
    id:'visits',title:'访问量',columns:['时间','地区','访问量'],type:'LINE',position:{x:0,y:0,width:6,height:4},
    chartSelection:{
      multiDimension:true,fixedDisplay:true,allowMetricSelection:false,
      defaultDimensions:['day','area'],defaultMetrics:['count'],
      dimensions:[{id:'day',title:'时间',format},{id:'area',title:'地区',format}],metrics:[{id:'count',title:'访问量',format}],
    },
  }]};
  const rt = createReportRuntime(model,async()=>({rows:[],hasMore:false}));
  await rt.changeSelection('visits',{dimensions:['area'],metrics:['count']});
  const saved=capturePreset(model,rt.state,{},true);
  expect(resolvePreset(model,saved).selections.visits?.dimensions).toEqual(['area']);
  for(const bad of [{dimensions:['area','day'],metrics:['count']},{dimensions:[],metrics:['count']},{dimensions:['area'],metrics:['day']}])
    expect(()=>resolvePreset(model,{...saved,selections:{visits:bad}})).toThrow();
  rt.dispose();
});
