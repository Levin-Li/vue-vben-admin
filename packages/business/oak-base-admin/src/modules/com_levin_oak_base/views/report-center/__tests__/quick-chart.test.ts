import { it, expect } from 'vitest';
import { newReportDesign } from '../report-design';
import { buildCharts, describeSources, previewSummary } from '../quick-chart';
const catalog: any = {
  sources: [
    {
      id: 'orders',
      title: '订单',
      fields: [
        { id: 'id', title: '编号', type: 'STRING' },
        { id: 'price', title: '金额', type: 'DECIMAL' },
        { id: 'time', title: '时间', type: 'DATETIME' },
        { id: 'kind', title: '类型', type: 'STRING' },
      ],
    },
    {
      id: 'partners',
      title: '伙伴',
      fields: [{ id: 'label', title: '名称', type: 'STRING' }],
    },
  ],
  relations: [
    {
      id: 'partner',
      leftSource: 'orders',
      rightSource: 'partners',
      leftField: 'owner',
      rightField: 'id',
      multipliesLeft: false,
    },
  ],
};
const query = {
  title: '金额分组',
  source: '订单',
  group: 'partners.label',
  join: ['partner'],
  metric: ['AVG', 'price'],
  where: [
    'AND',
    ['time', 'GE', '2026-01-01'],
    [
      'OR',
      ['kind', 'EQ', '普通'],
      ['AND', ['price', 'GT', '30'], ['kind', 'EQ', '大额']],
    ],
  ],
  having: ['COUNT', 'id', 'GE', '2'],
};
it('同一工作副本增量制图，保留嵌套分组与独立的汇总筛选', () => {
  const start = newReportDesign('汇总');
  const created = buildCharts(start, catalog, JSON.stringify(query));
  expect(start.datasets).toHaveLength(0);
  const data = created.datasets[0]!;
  expect(data.filters.map((f) => f.groupPath)).toEqual([
    undefined,
    'O1',
    'O1/A2',
    'O1/A2',
  ]);
  expect(data.filters[0]?.literal).toBe('2026-01-01T00:00:00');
  expect(data.having?.[0]?.fieldId).toBe(data.fields[2]?.fieldId);
  expect(created.components[0]?.selectedFields).toHaveLength(2);
  expect(
    buildCharts(created, catalog, JSON.stringify({ ...query, title: '第二张' }))
      .components,
  ).toHaveLength(2);
  expect(() => buildCharts(created, catalog, JSON.stringify(query))).toThrow();
});
it('拒绝越界字段、伪造权限、非法条件和租户来源', () => {
  for (const patch of [
    { group: 'secret' },
    { scopeConditions: [] },
    { source: 'tenants' },
    { where: ['price', 'SQL', '1'] },
    { join: [] },
    { where: [] },
  ])
    expect(() =>
      buildCharts(
        newReportDesign('测试'),
        catalog,
        JSON.stringify({ ...query, ...patch }),
      ),
    ).toThrow();
  expect(describeSources(catalog, '订单')).toContain('partner');
});
it('不把部分、未授权或空内容判为通过', () => {
  expect(
    previewSummary({ rows: [], hasMore: false }, ['名称', '数量']),
  ).toContain('空结果');
  expect(
    previewSummary({ rows: [['甲', 2]], hasMore: true }, ['名称', '数量']),
  ).toContain('部分');
  expect(() => previewSummary({ rows: [['甲']] }, ['名称', '数量'])).toThrow();
});

it('自然日上界包含当天最后一秒，精确时间保持原有边界', () => {
  const date = (end: string) =>
    buildCharts(
      newReportDesign('汇总'),
      catalog,
      JSON.stringify({ ...query, where: ['time', 'LE', end] }),
    ).datasets[0]!.filters[0];
  expect(date('2024-02-29')).toMatchObject({
    operator: 'LT',
    literal: '2024-03-01T00:00:00',
  });
  expect(date('2026-12-31')).toMatchObject({
    operator: 'LT',
    literal: '2027-01-01T00:00:00',
  });
  expect(date('2026-12-07T18:00:00')).toMatchObject({
    operator: 'LE',
    literal: '2026-12-07T18:00:00',
  });
  expect(() => date('2026-02-29')).toThrow();
});

it('自然日范围与 OR 分组同时使用仍为交集，末日下一天零点不计入', () => {
  const d = buildCharts(
    newReportDesign('汇总'),
    catalog,
    JSON.stringify({
      ...query,
      dateRange: ['time', '2026-06-01', '2026-06-30'],
      where: ['OR', ['price', 'GE', '30'], ['kind', 'EQ', '数字']],
    }),
  ).datasets[0]!;
  expect(d.filterMatch).toBe('ALL');
  expect(d.filters[1]).toMatchObject({
    operator: 'LT',
    literal: '2026-07-01T00:00:00',
  });
  expect(d.filters.slice(2).map((f) => f.groupPath)).toEqual(['O1', 'O1']);
});

it('条件失败指出字段、运算和类型，固定值不进入诊断文本', () => {
  const secret = 'private-diagnostic-value';
  try {
    buildCharts(
      newReportDesign('测试'),
      catalog,
      JSON.stringify({ ...query, where: ['kind', 'GE', secret] }),
    );
    throw new Error('expected validation rejection');
  } catch (error) {
    const message = (error as Error).message;
    expect(message).toContain('orders.kind GE');
    expect(message).toContain('STRING');
    expect(message).not.toContain(secret);
  }
});

it('按字段、用途和类型检索，不把未命中伪装成全量目录', () => {
  expect(describeSources(catalog, 'orders missing')).toContain('未匹配');
  expect(describeSources(catalog, 'orders missing')).not.toContain('price=');
  expect(describeSources(catalog, 'orders type:DECIMAL')).toContain('price=');
  expect(describeSources(catalog, 'orders use:SUM')).not.toContain('kind=');
  expect(
    describeSources(
      {
        ...catalog,
        sources: [...catalog.sources, { ...catalog.sources[0], id: 'other' }],
      },
      '订单',
    ),
  ).toContain('匹配来源');
});
it('可续读枚举、字段及多条关联，不披露受限字段', () => {
  const fields = Array.from({ length: 30 }, (_, i) => ({
    id: 'k' + i,
    title: '维度' + i,
    type: 'STRING',
  }));
  const c: any = {
    sources: [
      {
        id: 'x',
        title: '样本',
        fields: [
          ...fields,
          { id: 'secret', title: '密码', type: 'STRING' },
          {
            id: 'mode',
            title: '模式',
            type: 'ENUM',
            choices: fields.map((f) => ({ label: f.title, value: f.id })),
          },
        ],
      },
    ],
    relations: [],
  };
  expect(describeSources(c, 'x #2')).toContain('k29=');
  expect(describeSources(c, 'x #2')).not.toContain('secret');
  expect(describeSources(c, 'x enum:mode #2')).toContain('维度29=k29');
  expect(
    describeSources(
      {
        ...catalog,
        relations: [{ ...catalog.relations[0], multipliesLeft: true }],
      },
      'orders',
    ),
  ).toContain('重复统计');
});

it('B32 测试用户按账号类别分组，保留创建期，名称和字段标识分别检查', () => {
  const users = {
    id: 'users', title: '用户', fields: [
      { id: 'id', title: '用户标识', type: 'STRING' },
      { id: 'createTime', title: '创建时间', type: 'DATETIME' },
      { id: 'category', title: '账号类别', type: 'ENUM', choices: [
        {value:'Staff', label:'正式员工'}, {value:'TmpStaff',label:'非正式员工'},
        {value:'OutsourcingStaff',label:'外包员工'},
      ] },
      { id: 'type', title: '用户类型', type: 'STRING' },
      { id: 'loginPassword', title: '登录参数', type: 'STRING' },
      { id: 'x', title: '银行账号', type: 'STRING' },
    ],
  };
  const source = { sources: [users], relations: [] } as any;
  const build = (group: string) => buildCharts(newReportDesign('用户统计'), source,
    JSON.stringify({title:'类别占比',type:'PIE',source:'users',group,metric:['UNIQUE','id'],
      dateRange:['createTime','2026-11-01','2026-11-30']}));
  expect(describeSources(source,'users 账号类别')).toContain('category=账号类别');
  const data = build('账号类别').datasets[0]!;
  expect(data.fields.map(f=>[f.name,f.aggregation])).toEqual([['category','NONE'],['id','UNIQUE']]);
  expect(data.filters.map(f=>f.literal)).toEqual(['2026-11-01T00:00:00','2026-12-01T00:00:00']);
  expect(previewSummary({rows:[['正式员工',10],['非正式员工',5],['外包员工',3]]},['账号类别','人数'])).toContain('正式员工');
  for (const id of ['loginPassword','x']) expect(()=>build(id)).toThrow(/敏感/);
});

it('平台规则同时约束字段检索、直接配置与关联键，不允许配置替代值检测', async()=>{
  const {initializeAgentSensitiveFields} = await import('@levin/admin-framework/framework-commons/shared/agent-field-policy');
  try {
    initializeAgentSensitiveFields(['owner*', '金额']);
    expect(describeSources(catalog,'orders relations')).not.toContain('partner→');
    expect(describeSources(catalog,'orders price')).not.toContain('price=金额');
    expect(()=>buildCharts(newReportDesign('受限'),catalog,JSON.stringify(query))).toThrow(/关联/);
    expect(()=>buildCharts(newReportDesign('受限'),catalog,JSON.stringify({
      title:'受限统计',source:'orders',group:'kind',metric:['SUM','price'],
    }))).toThrow(/敏感/);
    expect(()=>previewSummary({ rows:[['凭据内容',1]] },['说明','计数'])).toThrow(/分享/);
  } finally { initializeAgentSensitiveFields() }
});

it('快捷制图保存已授权动态模型及版本，保留原目录', () => {
  const source = { ...catalog.sources[0], modelKey: 'sales', modelVersion: 3 };
  const result = buildCharts(newReportDesign('月报'), { sources: [source], relations: [] },
    JSON.stringify({ title: '月报', source: 'orders', group: 'kind', metric: ['SUM','price'] }));
  expect(result.datasets[0]?.modelSources).toEqual([{ id: 'orders', key: 'sales', version: 3 }]);
});
