import type { ReportRuntimePage, ReportRuntimeResult } from '../report-runtime';

import { describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';

import { createReportRuntime, datasetPreviewPage } from '../report-runtime';

const page: ReportRuntimePage = {
  title: '组织分析',
  layout: 'GRID',
  background: {},
  parameters: [
    {
      key: 'org',
      title: '组织',
      type: 'ORGANIZATION',
      required: true,
      requiredForAll: true,
    },
  ],
  components: ['first', 'second'].map((id) => ({
    id,
    title: id,
    type: 'TABLE',
    columns: ['名称'],
    position: { x: 0, y: 0, width: 6, height: 4 },
  })),
};

it('单数据集预览保留整页必填和绑定参数，裁剪无关布局且不改原页面', () => {
  const source: ReportRuntimePage = {
    ...page,
    parameters: [...page.parameters,
      { ...page.parameters[0]!, key: 'unrelated', requiredForAll: false },
      { ...page.parameters[0]!, key: 'bound', required: false, requiredForAll: false }],
    layoutRows: [{ type: 'HORIZONTAL', id: 'row', children: [
      { type: 'VERTICAL', id: 'other', children: [{ type: 'CHART', componentId: 'second' }] },
      { type: 'CHART', componentId: 'first', weight: 3 },
    ] }],
  };
  const original = JSON.stringify(source);
  const result = datasetPreviewPage(source, [{ id: 'first', bindings: { orgId: 'bound' } }]);
  expect(result.components.map((item) => item.id)).toEqual(['first']);
  expect(result.parameters.map((item) => item.key)).toEqual(['org', 'bound']);
  expect(result.layoutRows).toEqual([{ type: 'HORIZONTAL', id: 'row',
    children: [{ type: 'CHART', componentId: 'first', weight: 3 }] }]);
  expect(JSON.stringify(source)).toBe(original);
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('报表运行时共享参数', () => {
  it('旧版报表重新查询遇到撤权时移除已显示结果，其他组件仍可使用', async () => {
    const historical: ReportRuntimePage = { ...page, parameters: [], components: page.components.map(c => ({
      ...c, parameterKeys: undefined, outputFieldIds: undefined,
    })) };
    let revoked=false;
    const query=vi.fn(async (id:string)=>{
      if(revoked && id==='first')throw {status:403};
      return {rows:[[id]],hasMore:false};
    });
    const runtime=createReportRuntime(historical,query);
    await runtime.refresh({});
    expect(runtime.state.components.first?.result?.rows).toEqual([['first']]);
    revoked=true;
    await runtime.refresh({});
    expect(runtime.state.components.first?.result).toBeNull();
    expect(runtime.state.components.first?.error).toBe(true);
    expect(runtime.state.components.second?.result?.rows).toEqual([['second']]);
  });
  it('查询期间字段授权变化时不按旧列标题展示结果', async () => {
    const controlled: ReportRuntimePage = { ...page, parameters: [], components: [
      { ...page.components[0]!, parameterKeys: [], outputFieldIds: ['field-0'] },
    ] };
    const query = vi.fn(async () => ({ rows: [['新列数据']], hasMore: false, outputFieldIds: ['field-1'] }));
    const runtime = createReportRuntime(controlled, query);
    await runtime.refresh({});
    expect(runtime.state.components.first?.versionMismatch).toBe(true);
    expect(runtime.state.components.first?.result).toBeNull();
  });
  it('图表输出权限不足时不查询该图表，其他组件仍可查询', async () => {
    const restricted: ReportRuntimePage = { ...page, parameters: [], components: [
      { ...page.components[0]!, type: 'LINE', outputRestricted: true, parameterKeys: [] },
      { ...page.components[1]!, parameterKeys: [] },
    ] };
    const query = vi.fn(async () => ({ rows: [], hasMore: false }));
    const runtime = createReportRuntime(restricted, query);
    await runtime.refresh({});
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith('second', {});
  });
  it('可见列变化立即清除旧数据，撤权后到达的响应不能恢复图表',async()=>{
    const controlled=reactive<ReportRuntimePage>({...page,parameters:[],components:[{...page.components[0]!,parameterKeys:[],outputFieldIds:['field-0']}]});
    let finish!:(result:ReportRuntimeResult)=>void;
    const query=vi.fn().mockResolvedValueOnce({rows:[['旧数据']],hasMore:false,outputFieldIds:['field-0']})
      .mockImplementationOnce(()=>new Promise<ReportRuntimeResult>(resolve=>finish=resolve));
    const runtime=createReportRuntime(controlled,query);await runtime.refresh({});
    expect(runtime.state.components.first?.result?.rows).toEqual([['旧数据']]);
    controlled.components[0]!.outputFieldIds=['field-1'];
    expect(runtime.state.components.first?.result).toBeNull();
    const pending=runtime.refresh({});controlled.components[0]!.outputRestricted=true;
    finish({rows:[['不应展示']],hasMore:false,outputFieldIds:['field-1']});await pending;
    expect(runtime.state.components.first?.result).toBeNull();runtime.dispose();
  });
  it('点击只传分类原值，不增减展示字段；清除后查询与导出恢复原选择', async () => {
    const format = {kind:'PLAIN' as const};
    const base = {dimensions:['day','area'],metrics:['amount']};
    const fixed: ReportRuntimePage = {...page, parameters:[],components:[{
      ...page.components[0]!,type:'LINE',parameterKeys:[],chartSelection:{
        fixedDisplay:true,filterableDimensions:['area'],multiDimension:true,allowMetricSelection:false,
        dimensions:base.dimensions.map(id=>({id,title:id,format})), metrics:[{id:'amount',title:'访问量',format}],
        defaultDimensions:base.dimensions,defaultMetrics:base.metrics,
      },
    }]};
    const query = vi.fn(async()=>({rows:[],hasMore:false,outputFieldIds:['day','area','amount']}));
    const runtime = createReportRuntime(fixed,query);
    await runtime.refresh({}); query.mockClear();
    await runtime.changeSelection('first',{...base,filterField:'amount',filterValue:'20'});
    await runtime.changeSelection('first',{...base,dimensions:[]});
    await runtime.changeSelection('first',{...base,dimensions:['area','day']});
    await runtime.changeSelection('first',{...base,dimensions:['area','area']});
    await runtime.changeSelection('first',{...base,metrics:['day']});
    expect(query).not.toHaveBeenCalled();
    await runtime.changeSelection('first',{...base,dimensions:['area']});
    expect(query).toHaveBeenLastCalledWith('first',{},{dimensions:['area'],metrics:['amount']});
    const click = {...base,filterField:'area',filterValue:'广东'};
    await runtime.changeSelection('first',click);
    expect(query).toHaveBeenLastCalledWith('first',{},click);
    expect(runtime.requestSelection('first')).toEqual(click);
    await runtime.changeSelection('first',base);
    expect(query).toHaveBeenLastCalledWith('first',{},base);
    runtime.dispose();
  });
  it('切换维度和指标仅重新查询所属图表，并拒绝无效选择', async () => {
    const format = { kind: 'PLAIN' as const };
    const interactive: ReportRuntimePage = { ...page, parameters: [], components: [
      { ...page.components[0]!, type: 'LINE', parameterKeys: [], chartSelection: {
        multiDimension: true,
        dimensions: [{ id: 'day', title: '日期', format }, { id: 'user', title: '用户', format }],
        metrics: [{ id: 'sum', title: '金额', format }, { id: 'count', title: '数量', format }],
        defaultDimensions: ['day'], defaultMetrics: ['sum'], requiredFields: ['sum'],
      } },
      { ...page.components[1]!, parameterKeys: [] },
    ] };
    const query = vi.fn(async () => ({ rows: [], hasMore: false }));
    const runtime = createReportRuntime(interactive, query);
    expect(runtime.state.selections.first?.dimensions).toEqual(['day','user']);
    expect(interactive.components[0]!.chartSelection!.defaultDimensions).toEqual(['day']);
    await runtime.refresh({}); query.mockClear();
    await runtime.changeSelection('first', { dimensions: ['day', 'user'], metrics: ['sum', 'count'] });
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith('first', {}, { dimensions: ['day', 'user'], metrics: ['sum', 'count'] });
    await runtime.changeSelection('first', { dimensions: ['unknown'], metrics: ['sum'] });
    await runtime.changeSelection('first', { dimensions: ['day'], metrics: ['count'] });
    expect(query).toHaveBeenCalledTimes(1);
  });
  it('补齐起点的零秒，查看者可修改或清除', async () => {
    const local: ReportRuntimePage = { ...page, parameters: [], components: [
      { ...page.components[0]!, parameterKeys: [], localParameters: [{ key: 'start', type: 'DATETIME', required: false, requiredForAll: false, defaultValue: '2026-01-01T00:00' }] },
    ] };
    const query = vi.fn(async () => ({ rows: [], hasMore: false }));
    const runtime = createReportRuntime(local, query);
    await runtime.refresh({});
    expect(query).toHaveBeenLastCalledWith('first', { start: '2026-01-01T00:00:00' });
    await runtime.changeLocalParameter('first', 'start', '');
    expect(query).toHaveBeenLastCalledWith('first', {});
  });
  it('图表条件上下文默认值仅初始化一次，允许修改和清除', async () => {
    const local: ReportRuntimePage = { ...page, parameters: [], components: [
      { ...page.components[0]!, parameterKeys: [], localParameters: [{ key: 'user', type: 'TEXT', required: false, requiredForAll: false, defaultValue: 'actor-1' }] },
    ] };
    const query = vi.fn(async () => ({ rows: [], hasMore: false }));
    const runtime = createReportRuntime(local, query);
    await runtime.refresh({});
    expect(query).toHaveBeenLastCalledWith('first', { user: 'actor-1' });
    await runtime.changeLocalParameter('first', 'user', 'actor-2');
    expect(query).toHaveBeenLastCalledWith('first', { user: 'actor-2' });
    await runtime.changeLocalParameter('first', 'user', '');
    expect(query).toHaveBeenLastCalledWith('first', {});
  });
  it('装饰性图表在刷新时不查询数据', async () => {
    const decoration: ReportRuntimePage = { ...page, parameters: [], components: [{ id: 'decor', title: '标题', type: 'DECORATION', columns: [], position: { x: 0, y: 0, width: 6, height: 2 }, decoration: { direction: 'HORIZONTAL', align: 'CENTER', gap: 8, items: [{ type: 'TEXT', value: '标题' }] }, parameterKeys: [] }] };
    const query = vi.fn(async () => ({ rows: [], hasMore: false }));
    const runtime = createReportRuntime(decoration, query);
    await runtime.refresh({});
    await runtime.refreshComponent('decor');
    expect(query).not.toHaveBeenCalled();
  });
  it('清空整页强制值时清除全部结果，恢复后继续按各自绑定刷新', async () => {
    const scoped: ReportRuntimePage = { ...page,
      parameters: [...page.parameters, { key: 'region', type: 'TEXT', required: false, requiredForAll: false }],
      components: [{ ...page.components[0]!, parameterKeys: ['region'] }, { ...page.components[1]!, parameterKeys: [] }],
    };
    const query = vi.fn(async (id: string, values: Readonly<Record<string, string>>) => ({ rows: [[id, values.org || '']], hasMore: false }));
    const runtime = createReportRuntime(scoped, query);
    await runtime.refresh({ org: 'a', region: '东' });
    await runtime.changeParameter({ region: '东' }, 'org');
    expect(runtime.state.missingRequired).toBe(true);
    expect(runtime.state.components.first?.result).toBeNull();
    expect(runtime.state.components.second?.result).toBeNull();
    query.mockClear();
    await runtime.changeParameter({ org: 'b', region: '东' }, 'org');
    await runtime.refreshComponent('second');
    await runtime.changeParameter({ org: 'b', region: '西' }, 'region');
    expect(query.mock.calls).toEqual([
      ['first', { org: 'b', region: '东' }], ['second', { org: 'b' }],
      ['second', { org: 'b' }], ['first', { org: 'b', region: '西' }],
    ]);
  });
  it('旧组件无依赖清单时保留全部页面条件，同页新组件仍按绑定提交', async () => {
    const mixed: ReportRuntimePage = { ...page,
      parameters: [...page.parameters, { key: 'region', type: 'TEXT', required: false, requiredForAll: false }],
      components: [page.components[0]!, { ...page.components[1]!, parameterKeys: [] }],
    };
    const query = vi.fn(async () => ({ rows: [], hasMore: false }));
    const runtime = createReportRuntime(mixed, query);
    await runtime.refresh({ org: 'a', region: '北' });
    expect(query).toHaveBeenCalledWith('first', { org: 'a', region: '北' });
    expect(query).toHaveBeenCalledWith('second', { org: 'a' });
  });
  it('必填页面条件只阻止绑定的图表，填写后只刷新该图表', async () => {
    const selective: ReportRuntimePage = { ...page,
      parameters: [{ key: 'name', type: 'TEXT', required: true, requiredForAll: false }],
      components: [{ ...page.components[0]!, parameterKeys: ['name'] }, { ...page.components[1]!, parameterKeys: [] }] };
    const query = vi.fn(async (id: string, params: Readonly<Record<string, string>>) => ({ rows: [[id, params.name || '']], hasMore: false }));
    const runtime = createReportRuntime(selective, query);
    await runtime.refresh({});
    expect(runtime.state.components.first?.missingRequired).toBe(true);
    expect(runtime.state.components.second?.result?.rows).toEqual([['second', '']]);
    expect(query.mock.calls.map(([id]) => id)).toEqual(['second']);
    query.mockClear();
    await runtime.changeParameter({ name: '新值' }, 'name');
    expect(query.mock.calls.map(([id]) => id)).toEqual(['first']);
    expect(runtime.state.components.first?.result?.rows).toEqual([['first', '新值']]);
  });
  it('页面条件变化只刷新绑定图表，并丢弃旧请求结果', async () => {
    const selective: ReportRuntimePage = { ...page, parameters: [{ key: 'name', type: 'TEXT', required: false, requiredForAll: false }],
      components: [{ ...page.components[0]!, parameterKeys: ['name'] }, { ...page.components[1]!, parameterKeys: [] }] };
    const pending = deferred<ReportRuntimeResult>();
    const query = vi.fn((id: string, params: Readonly<Record<string, string>>) => params.name === '旧' ? pending.promise : Promise.resolve({ rows: [[id, params.name || '']], hasMore: false }));
    const runtime = createReportRuntime(selective, query);
    await runtime.refresh({}); query.mockClear();
    const old = runtime.changeParameter({ name: '旧' }, 'name');
    await runtime.changeParameter({ name: '新' }, 'name');
    pending.resolve({ rows: [['过期']], hasMore: false }); await old;
    expect(query.mock.calls.map(([id]) => id)).toEqual(['first', 'first']);
    expect(runtime.state.components.first?.result?.rows).toEqual([['first', '新']]);
    expect(runtime.state.components.second?.result?.rows).toEqual([['second', '']]);
  });

  it('图表独立条件只传给所属图表，且必填缺失不影响其他图表', async () => {
    const local: ReportRuntimePage = { ...page, parameters: [], components: [
      { ...page.components[0]!, parameterKeys: [], localParameters: [{ key: 'local1', type: 'TEXT', required: true, requiredForAll: false }] },
      { ...page.components[1]!, parameterKeys: [], localParameters: [] },
    ] };
    const query = vi.fn(async (id: string, params: Readonly<Record<string, string>>) => ({ rows: [[id, params.local1 || '']], hasMore: false }));
    const runtime = createReportRuntime(local, query);
    await runtime.refresh({});
    expect(runtime.state.components.first?.missingRequired).toBe(true);
    expect(runtime.state.components.second?.result?.rows).toEqual([['second', '']]);
    query.mockClear(); await runtime.changeLocalParameter('first', 'local1', '值');
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith('first', { local1: '值' });
    expect(runtime.state.components.second?.result?.rows).toEqual([['second', '']]);
  });
  it('单组件刷新仅查询该组件，且旧参数结果不会覆盖新页面', async () => {
    let resolveOld!: (value: { rows: unknown[][]; hasMore: boolean }) => void;
    let delayed = false;
    const query = vi.fn(async (id: string) => delayed && id === 'first'
      ? await new Promise<{ rows: unknown[][]; hasMore: boolean }>((resolve) => { resolveOld = resolve; })
      : { rows: [[id]], hasMore: false });
    const runtime = createReportRuntime(page, query);
    await runtime.refresh({ org: 'org-1' });
    query.mockClear();
    delayed = true;
    const old = runtime.refreshComponent('first');
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[0]).toBe('first');
    delayed = false;
    await runtime.refresh({ org: 'org-2' });
    resolveOld({ rows: [['旧结果']], hasMore: false });
    await old;
    expect(runtime.state.components.first?.result?.rows).toEqual([['first']]);
    expect(runtime.state.components.second?.result?.rows).toEqual([['second']]);
    runtime.dispose();
  });
  it('页面和查询结果的设计快照不一致或缺失时不展示结果', async () => {
    const versioned = { ...page, snapshotId: 'page-version' };
    const query = vi.fn(async (id: string) => ({ rows: [[id]], hasMore: false,
      snapshotId: id === 'first' ? 'page-version' : 'new-version' }));
    const runtime = createReportRuntime(versioned, query);
    await runtime.refresh({ org: 'org' });
    expect(runtime.state.components.first?.result?.rows).toEqual([['first']]);
    expect(runtime.state.components.second?.result).toBeNull();
    expect(runtime.state.components.second?.versionMismatch).toBe(true);
    const missing = createReportRuntime(versioned, async () => ({ rows: [['旧接口']], hasMore: false }));
    await missing.refresh({ org: 'org' });
    expect(missing.state.components.first?.result).toBeNull();
    expect(missing.state.components.first?.versionMismatch).toBe(true);
  });
  it('组织和时间范围变更时所有组件只展示对应条件的结果', async () => {
    const combinedPage = {
      ...page,
      parameters: [
        ...page.parameters,
        { key: 'period', title: '时间范围', type: 'DATE_RANGE' as const, required: true, requiredForAll: true },
      ],
    };
    const old = deferred<ReportRuntimeResult>();
    const query = vi.fn((id: string, params: Readonly<Record<string, string>>) =>
      params.org === 'old'
        ? old.promise
        : Promise.resolve({ rows: [[id, params.org, params.period]], hasMore: false }),
    );
    const runtime = createReportRuntime(combinedPage, query);
    const previous = runtime.refresh({ org: 'old', period: '2026-01-01/2026-01-31' });
    await runtime.refresh({ org: 'new', period: '2026-02-01/2026-02-28' });
    old.resolve({ rows: [['过期数据']], hasMore: false });
    await previous;
    for (const id of ['first', 'second']) {
      expect(runtime.state.components[id]?.result?.rows).toEqual([[id, 'new', '2026-02-01/2026-02-28']]);
    }
    expect(query.mock.calls.filter(([, params]) => params.org === 'new').map(([, params]) => params)).toEqual([
      { org: 'new', period: '2026-02-01/2026-02-28' },
      { org: 'new', period: '2026-02-01/2026-02-28' },
    ]);
  });

  it('条件变更清空旧值，迟到响应不能覆盖新组织的数据', async () => {
    const old = deferred<ReportRuntimeResult>();
    const query = vi.fn(
      (id: string, params: Readonly<Record<string, string>>) =>
        params.org === 'old'
          ? old.promise
          : Promise.resolve({ rows: [[id, params.org]], hasMore: false }),
    );
    const runtime = createReportRuntime(page, query);
    const pending = runtime.refresh({ org: 'old', tenantId: 'forged' });
    expect(runtime.state.components.first?.loading).toBe(true);
    await runtime.refresh({ org: 'new' });
    expect(runtime.state.components.first?.result?.rows).toEqual([
      ['first', 'new'],
    ]);
    expect(query.mock.calls[0]?.[1]).toEqual({ org: 'old' });
    old.resolve({ rows: [['旧数据']], hasMore: false });
    await pending;
    expect(runtime.state.components.first?.result?.rows).toEqual([
      ['first', 'new'],
    ]);
    expect(query).toHaveBeenCalledTimes(4);
  });

  it('缺少必填条件或销毁时清空结果并丢弃在途响应', async () => {
    const delayed = deferred<ReportRuntimeResult>();
    const query = vi.fn(() => delayed.promise);
    const runtime = createReportRuntime(page, query);
    const pending = runtime.refresh({ org: 'one' });
    await runtime.refresh({});
    expect(runtime.state.missingRequired).toBe(true);
    expect(runtime.state.components.first?.result).toBeNull();
    runtime.dispose();
    delayed.resolve({ rows: [['过期']], hasMore: false });
    await pending;
    expect(runtime.state.components.first?.result).toBeNull();
    expect(runtime.state.parameters).toEqual({});
  });

  it('组件失败不保留上一次结果，也不妨碍其他组件', async () => {
    let fail = false;
    const runtime = createReportRuntime(page, async (id) => {
      if (fail && id === 'first') throw new Error('无权访问');
      return { rows: [[id]], hasMore: false };
    });
    await runtime.refresh({ org: 'one' });
    fail = true;
    await runtime.refresh({ org: 'two' });
    expect(runtime.state.components.first).toEqual({
      error: true,
      versionMismatch: false,
      loading: false,
      result: null,
    });
    expect(runtime.state.components.second?.result?.rows).toEqual([['second']]);
  });

  it('旧条件请求迟到失败不会覆盖新条件的结果和状态', async () => {
    let rejectOld!: (error: Error) => void;
    const old = new Promise<ReportRuntimeResult>((_, reject) => { rejectOld = reject; });
    const runtime = createReportRuntime(page, async (id, params) => params.org === 'old'
      ? old : { rows: [[id, params.org]], hasMore: false });
    const previous = runtime.refresh({ org: 'old' });
    await runtime.refresh({ org: 'new' });
    rejectOld(new Error('旧请求失败'));
    await previous;
    for (const id of ['first', 'second']) {
      expect(runtime.state.components[id]).toEqual({ error: false, versionMismatch: false, loading: false,
        result: { rows: [[id, 'new']], hasMore: false } });
    }
  });

  it('两个外部组件不争用目录，本地组件无需等待，失败后继续且丢弃旧批次', async () => {
    const mixed: ReportRuntimePage = { ...page, components: [
      ...page.components.map((component) => ({ ...component, serialQuery: true })),
      { ...page.components[0]!, id: 'local', serialQuery: false },
    ] };
    const pending = deferred<ReportRuntimeResult>();
    const calls: string[] = [];
    const runtime = createReportRuntime(mixed, async (id, input) => {
      calls.push(id + input.org);
      if (id === 'first' && input.org === 'old') return pending.promise;
      if (id === 'first') throw new Error('目录不可用');
      return { rows: [[id, input.org]], hasMore: false };
    });
    const old = runtime.refresh({ org: 'old' });
    expect(calls).toEqual(['firstold', 'localold']);
    const next = runtime.refresh({ org: 'new' });
    expect(calls).toEqual(['firstold', 'localold', 'localnew']);
    pending.resolve({ rows: [], hasMore: false });
    await Promise.all([old, next]);
    expect(calls).toEqual(['firstold', 'localold', 'localnew', 'firstnew', 'secondnew']);
    expect(runtime.state.components.first?.error).toBe(true);
    expect(runtime.state.components.second?.result?.rows).toEqual([['second', 'new']]);
  });
  it('限制并发并在条件变化后停止旧批次尚未发出的请求', async () => {
    const many = {
      ...page,
      components: Array.from({ length: 9 }, (_, index) => ({
        ...page.components[0],
        id: `component${index}`,
        title: `component${index}`,
        type: 'TABLE' as const,
        columns: ['名称'],
        position: { x: 0, y: 0, width: 6, height: 4 },
      })),
    };
    const delayed = deferred<ReportRuntimeResult>();
    const query = vi.fn(
      (_: string, params: Readonly<Record<string, string>>) =>
        params.org === 'old'
          ? delayed.promise
          : Promise.resolve({ rows: [], hasMore: false }),
    );
    const runtime = createReportRuntime(many, query);
    const pending = runtime.refresh({ org: 'old' });
    expect(query).toHaveBeenCalledTimes(4);
    const next = runtime.refresh({ org: 'new' });
    expect(query).toHaveBeenCalledTimes(4);
    expect(runtime.state.components.component0?.result).toBeNull();
    delayed.resolve({ rows: [], hasMore: false });
    await pending;
    await next;
    expect(
      query.mock.calls.filter((call) => call[1].org === 'old'),
    ).toHaveLength(4);
    expect(
      query.mock.calls.filter((call) => call[1].org === 'new'),
    ).toHaveLength(9);
  });
});

it('分页不改变其他组件，参数变化回到第一页并忽略取消后的结果',async()=>{
  const read=vi.fn(async (input:import('../report-runtime').SliceInput)=>({
    result:{rows:[[input.pageIndex]],hasMore:true},total:201,pageIndex:input.pageIndex,pageSize:input.pageSize,elapsedMs:10,reused:false,diagnostics:[],
  }));
  const runtime=createReportRuntime(page,vi.fn(),{read,cancel:vi.fn(async()=>true)});
  await runtime.refresh({org:'a'});
  expect(read.mock.calls[0]![0]).toMatchObject({pageIndex:1,pageSize:10});
  await runtime.turn('first',3,20);
  expect(runtime.state.components.first?.result?.rows).toEqual([[3]]);
  expect(runtime.state.components.second?.result?.rows).toEqual([[1]]);
  await runtime.refresh({org:'b'});
  expect(runtime.state.components.first?.result?.rows).toEqual([[1]]);
  expect(read.mock.calls[0]![0].refreshId).toBe(read.mock.calls[1]![0].refreshId);
  const pending=runtime.turn('first',2,20);
  runtime.cancel('first');await pending;
  expect(runtime.state.components.first?.cancelled).toBe(true);
  expect(runtime.state.components.first?.result).toBeNull();
});

it('提示只显示受控原因，不暴露内部文本',async()=>{
 const {reportHint}=await import('../report-errors');
 expect(reportHint({response:{data:{msg:'交叉表过大，请缩小筛选范围或减少行列维度'}}})).toContain('减少维度');
 expect(reportHint({response:{status:408}})).toContain('超时');
 expect(reportHint({msg:'外部数据集查询不可用：内部连接地址'})).toBeUndefined();
 expect(reportHint(Error('内部堆栈'))).toBeUndefined();
 expect(reportHint(Error('统计依赖字段不可见，请核对授权'))).toContain('权限');
 expect(reportHint(Error('数据库统计执行失败，请检查来源、匹配条件和字段类型：敏感信息'))).toBeUndefined();
});

it('表头排序只改变所属组件，分页刷新和文件请求复用同一字段标识', async () => {
  const source: ReportRuntimePage = { ...page, parameters: [], components: page.components.map(component => ({
    ...component, outputFieldIds: ['field-0'], sortableFields: ['field-0'],
  })) };
  const read = vi.fn(async (input: any) => ({ result: { rows: [['值']], hasMore: false, outputFieldIds: ['field-0'] },
    total: 101, pageIndex: input.pageIndex, pageSize: input.pageSize, elapsedMs: 1, reused: false, diagnostics: [] }));
  const runtime = createReportRuntime(source, vi.fn(), { read, cancel: vi.fn(async () => {}) });
  await runtime.refresh({});
  read.mockClear();
  await runtime.changeSort('first', { sortBy: 'field-0', sortDirection: 'DESC' });
  expect(read).toHaveBeenCalledTimes(1);
  expect(read.mock.calls[0]![0]).toMatchObject({ componentId: 'first', pageIndex: 1,
    selection: { dimensions: [], metrics: [], sortBy: 'field-0', sortDirection: 'DESC' } });
  await runtime.turn('first', 2, 20);
  expect(read.mock.lastCall![0]).toMatchObject({ pageIndex: 2, selection: { sortBy: 'field-0', sortDirection: 'DESC' } });
  expect(runtime.requestSelection('first')).toEqual({ dimensions: [], metrics: [], sortBy: 'field-0', sortDirection: 'DESC' });
  expect(runtime.requestSelection('second')).toBeUndefined();
  read.mockRejectedValueOnce(new Error('排序失败'));
  await runtime.changeSort('first', { sortBy: 'field-0', sortDirection: 'ASC' });
  expect(runtime.state.components.first?.result?.stats?.pageIndex).toBe(2);
  expect(runtime.state.components.first?.loading).toBe(false);
  expect(runtime.requestSelection('first')?.sortDirection).toBe('DESC');
  await runtime.changeSort('first', { sortBy: 'field-0', sortDirection: 'ASC' });
  expect(read.mock.lastCall![0]).toMatchObject({ pageIndex: 1, pageSize: 20, selection: { sortDirection: 'ASC' } });
  const calls = read.mock.calls.length;
  await runtime.changeSort('first', { sortBy: 'hidden', sortDirection: 'ASC' });
  expect(read).toHaveBeenCalledTimes(calls);
  await runtime.refreshComponent('first');
  expect(read.mock.lastCall![0].selection.sortBy).toBe('field-0');
  read.mockRejectedValueOnce({ response: { status: 403 } });
  await runtime.changeSort('first', { sortBy: 'field-0', sortDirection: 'DESC' });
  expect(runtime.state.components.first?.result).toBeNull();
  expect(runtime.state.components.first?.loading).toBe(false);
  expect(runtime.requestSelection('first')).toBeUndefined();
  runtime.dispose();
});

it('旧页面缺少排序能力声明时不根据列标识猜测排序', async () => {
  const source: ReportRuntimePage = { ...page, parameters: [], components: [{ ...page.components[0]!, outputFieldIds: ['field-0'] }] };
  const query = vi.fn(async () => ({ rows: [['值']], hasMore: false, outputFieldIds: ['field-0'] }));
  const runtime = createReportRuntime(source, query);
  await runtime.refresh({});
  query.mockClear();
  await runtime.changeSort('first', { sortBy: 'field-0', sortDirection: 'DESC' });
  expect(query).not.toHaveBeenCalled();
  expect(runtime.requestSelection('first')).toBeUndefined();
  runtime.dispose();
});

it('同一授权上下文中已知撤权不因刷新或翻页重新取数',async()=>{
  const read=vi.fn(async()=>{throw {status:403}});
  const runtime=createReportRuntime({...page,parameters:[],components:[page.components[0]!]},vi.fn(),{read,cancel:vi.fn()});
  await runtime.refresh({});
  await runtime.refreshComponent('first');
  await runtime.turn('first',2,10);
  await runtime.refresh({});
  expect(read).toHaveBeenCalledTimes(1);
  expect(runtime.state.components.first?.restricted).toBe(true);
  runtime.dispose();
});
