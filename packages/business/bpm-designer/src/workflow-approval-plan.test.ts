import { describe, expect, it } from 'vitest';

import { describeWorkflow } from './workflow-description';
import {
  buildApprovalPlan,
  buildQuickApproval,
  quickApprovalSettings,
} from './workflow-quick-approval';
import {
  createTaskGraph,
  insertTaskStep,
  validateTaskGraph,
} from './workflow-task-graph';

const source = createTaskGraph(
  {
    businessEntityKey: 'order',
    stateField: 'status',
    stateType: 'integer',
    stateMapping: [
      { value: 0, label: '草稿' },
      { value: 1, label: '已通过' },
      { value: 2, label: '审核中' },
    ],
  },
  'order',
  '采购',
);
describe('审批安排与流程说明', () => {
  it('保留原来按顺序审批的使用方式', () => {
    const graph = buildApprovalPlan(source, {
      steps: [
        { kind: 'person', ids: ['alice'] },
        { kind: 'person', ids: ['bob'] },
      ],
      approved: 1,
      rejected: 0,
    });
    expect(graph).toEqual(buildQuickApproval(source, ['alice', 'bob'], 1, 0));
  });
  it('混合会签、部门、角色和或签，试跑包含每步驳回', () => {
    const steps = [
      { kind: 'all' as const, ids: ['a', 'b'] },
      { kind: 'org' as const, ids: ['org:dept'] },
      { kind: 'role' as const, ids: ['role:buyer'] },
      { kind: 'any' as const, ids: ['c', 'd'] },
    ];
    const graph = buildApprovalPlan(source, {
      steps,
      approved: 1,
      rejected: 0,
      submitted: 2,
    });
    expect(validateTaskGraph(graph)).toEqual([]);
    expect(quickApprovalSettings(graph)?.steps).toEqual(steps);
    expect(graph.simulationPolicy?.cases.map((c) => c.steps.length)).toEqual([
      5, 1, 3, 4, 5,
    ]);
    expect(graph.simulationPolicy?.cases[0]?.steps[2]).not.toHaveProperty(
      'userId',
    );
    const before = JSON.stringify(graph);
    const text = describeWorkflow(graph, {
      groups: [{ kind: 'org', value: 'org:dept', id: 'dept', label: '采购部' }],
    }).join(' ');
    expect(text).toContain('采购部');
    expect(text).toContain('会签');
    expect(text).toContain('审核中');
    expect(text).not.toContain('role:buyer');
    expect(JSON.stringify(graph)).toBe(before);
  });
  it('缺人、重复人员、错误角色和无效状态无法生成', () => {
    for (const ids of [['a'], ['a', 'a']])
      expect(() =>
        buildApprovalPlan(source, {
          steps: [{ kind: 'all', ids }],
          mode: 'linked',
        }),
      ).toThrow();
    expect(() =>
      buildApprovalPlan(source, {
        steps: [{ kind: 'role', ids: ['org:a'] }],
        mode: 'linked',
      }),
    ).toThrow();
  });
  it('复杂流程按实际条件和同时办理规则说明，保留金额边界', () => {
    const graph = insertTaskStep(source, 'flow_1', 'condition');
    graph.variables = {
      cost: { source: 'business.amount', readAt: 'start', type: 'integer' },
    };
    const gateway = graph.nodes.find((n) => n.type === 'exclusiveGateway');
    const edge = graph.edges.find(
      (e) => e.source === gateway?.id && !e.default,
    );
    if (!edge) throw new Error('缺少条件路线');
    edge.condition = { gte: [{ variable: 'cost' }, { literal: 10_000 }] };
    const summary = describeWorkflow(graph, {
      fields: [{ key: 'amount', label: '采购金额' }],
    }).join(' ');
    expect(summary).toContain('采购金额');
    expect(summary).toContain('10000');
    expect(summary).toContain('其他情况');
    expect(
      describeWorkflow(insertTaskStep(source, 'flow_1', 'parallel')).join(' '),
    ).toContain('同时办理');
  });
});

it('直属上级、部门负责人和交接安排由服务端确定，试跑不冒用真实员工', () => {
  const steps = [
    { kind: 'manager' as const, level: 1, ids: [] },
    { kind: 'departmentHead' as const, level: 2, ids: [] },
    { kind: 'staffCover' as const, ids: ['reviewer'] },
  ];
  const graph = buildApprovalPlan(source, { steps, mode: 'linked' });
  expect(validateTaskGraph(graph)).toEqual([]);
  expect(quickApprovalSettings(graph)?.steps).toEqual(steps);
  expect(graph.simulationPolicy?.cases[0]?.steps).toHaveLength(3);
  expect(
    graph.simulationPolicy?.cases[0]?.steps.some((item) => item.userId),
  ).toBe(false);
  const lines = describeWorkflow(graph).join('');
  expect(lines).toContain('直属上级');
  expect(lines).toContain('上一级部门负责人');
  expect(lines).toContain('代办');
  expect(lines).not.toContain('reviewer');
  expect(() =>
    buildApprovalPlan(source, {
      steps: [{ kind: 'manager', ids: [], level: 0 }],
      mode: 'linked',
    }),
  ).toThrow();
});
