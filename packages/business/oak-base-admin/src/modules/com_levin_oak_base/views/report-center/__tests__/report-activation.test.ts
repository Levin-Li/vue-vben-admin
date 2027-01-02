import { mount } from '@vue/test-utils';
import { Badge } from 'ant-design-vue';
import ActivationButton from '../report-activation-button.vue';
import { expect, it } from 'vitest';
import type { ReportFormula } from '../../../api/report-definition-management-service';
import {
  evaluateRule,
  simulatedExpression,
  ruleSize,
} from '../report-activation';
import {
  conditionRowsFromExpression,
  conditionExpressionFromRows,
  expressionParameters,
} from '../report-query-expression';
import { simulationPlan } from '../report-simulation';

const variables = [
  { id: 'minimum', page: true, type: 'NUMBER', title: '最低金额' },
  { id: 'CURRENT_ORG_NAME', title: '当前组织', type: 'STRING' },
];
const param = { op: 'PARAM', name: 'minimum', value: 'NUMBER' };
const rule = {
  op: 'AND',
  args: [
    { op: 'NOT_NULL', args: [param] },
    {
      op: 'OR',
      args: ['销售部', '财务部'].map((value) => ({
        op: 'EQ',
        args: [
          { op: 'ENV', name: 'CURRENT_ORG_NAME' },
          { op: 'TEXT', value },
        ],
      })),
    },
  ],
};
const positive = {
  op: 'GE',
  args: [{ op: 'FIELD', name: 'sales:amount' }, param],
};
const leaf = { ...positive, enabledWhen: rule };
it('仅请求和环境规则参与，0 和 false 有值，保留十进制精度', () => {
  const samples = { 'PARAM:minimum': '0', 'ENV:CURRENT_ORG_NAME': '财务部' };
  expect(evaluateRule(rule, variables, samples)).toBe(true);
  expect(
    evaluateRule(rule, variables, { ...samples, 'PARAM:minimum': '' }),
  ).toBe(false);
  expect(
    evaluateRule(rule, variables, {
      ...samples,
      'ENV:CURRENT_ORG_NAME': '其他',
    }),
  ).toBe(false);
  expect(
    evaluateRule(
      { op: 'NOT_NULL', args: [{ op: 'PARAM', name: 'flag' }] },
      [{ id: 'flag', title: '开关', page: true, type: 'BOOLEAN' }],
      { 'PARAM:flag': 'false' },
    ),
  ).toBe(true);
  expect(
    evaluateRule(
      { op: 'GT', args: [param, { op: 'TEXT', value: '9007199254740992.01' }] },
      variables,
      { 'PARAM:minimum': '9007199254740992.02' },
    ),
  ).toBe(true);
});
it('组和单条的生效规则在编辑、编码、回读及 SQL 取反中独立保留', () => {
  const expression: ReportFormula = {
    op: 'NOT',
    enabledWhen: rule,
    args: [
      {
        op: 'OR',
        args: [leaf, { op: 'AND', args: [positive], enabledWhen: rule }],
      },
    ],
  };
  const restored = conditionExpressionFromRows(
    conditionRowsFromExpression(expression),
  );
  expect(restored).toEqual(expression);
  expect(ruleSize(restored.enabledWhen)).toBe(3);
  expect(
    simulatedExpression({ op: 'NOT', args: [leaf] }, variables),
  ).toBeUndefined();
  expect(
    simulatedExpression(
      {
        op: 'CASE',
        args: [
          leaf,
          { op: 'NUMBER', value: '1' },
          { op: 'NUMBER', value: '2' },
        ],
      },
      variables,
    ),
  ).toEqual({ op: 'NUMBER', value: '2' });
});
it('仅作用于生效条件的参数也进入绑定；模拟不残留失效分支和孤立占位符', () => {
  const dataset = {
    id: 'd',
    root: 'sales',
    relations: [],
    filters: [],
    fields: [{ source: 'sales', name: 'amount', aggregation: 'NONE' as const }],
    whereExpression: {
      op: 'AND',
      args: [
        {
          op: 'GT',
          args: [
            { op: 'FIELD', name: 'sales:amount' },
            { op: 'NUMBER', value: '28' },
          ],
          enabledWhen: rule,
        },
      ],
    },
  };
  expect(expressionParameters(dataset)).toEqual(['minimum']);
  const plan = simulationPlan(
    dataset,
    {
      sources: [
        {
          id: 'sales',
          title: '销售',
          fields: [{ id: 'amount', title: '金额', type: 'DECIMAL' }],
        },
      ],
      relations: [],
    },
    variables,
  );
  expect(plan.sql).not.toContain('WHERE');
  expect(plan.args).toEqual([]);
});

it('时间范围按所选端点比较，整日与具体时刻的精度不同',()=>{
  const variables=[{id:'t',title:'时间',type:'DATETIME_RANGE',page:true}];
  const samples={'PARAM:t':'2028-02-29T12:30/2028-03-01T13:00:00.000001'};
  const start={op:'PARAM',name:'t',value:'DATETIME_RANGE:START'};
  const end={...start,value:'DATETIME_RANGE:END'};
  const day={op:'TEXT',value:'2028-02-29'};
  const time={op:'TEXT',value:'2028-03-01T13:00:00'};
  expect(evaluateRule({op:'EQ',args:[start,day]},variables,samples)).toBe(true);
  expect(evaluateRule({op:'GE',args:[start,day]},variables,samples)).toBe(true);
  expect(evaluateRule({op:'LE',args:[end,day]},variables,samples)).toBe(false);
  expect(evaluateRule({op:'GT',args:[end,time]},variables,samples)).toBe(true);
  expect(evaluateRule({op:'BETWEEN',args:[end,day,time]},variables,samples)).toBe(false);
  expect(evaluateRule({op:'NOT_BETWEEN',args:[end,day,time]},variables,samples)).toBe(true);
  expect(evaluateRule({op:'GE',args:[start,day]},variables,{'PARAM:t':''})).toBe(false);
  expect(()=>evaluateRule({op:'GE',args:[{...start,value:'DATETIME_RANGE'},day]},variables,samples)).toThrow();
  expect(()=>evaluateRule({op:'BETWEEN',args:[end,time,day]},variables,samples)).toThrow();
});

it('生效条件显示文字与叶子条数，零条仍显示，禁用时不可点击', async () => {
  const wrapper = mount(ActivationButton,{props:{node:{},label:'条件组',variables}});
  try {
    expect(wrapper.get('button').text()).toContain('生效条件');
    expect(wrapper.getComponent(Badge).props('showZero')).toBe(true);
    expect(wrapper.getComponent(Badge).props('count')).toBe(0);
    await wrapper.setProps({node:{enabledWhen:rule as ReportFormula},disabled:true});
    expect(wrapper.getComponent(Badge).props('count')).toBe(3);
    expect(wrapper.get('button').attributes('disabled')).toBeDefined();
  } finally {wrapper.unmount();}
});
