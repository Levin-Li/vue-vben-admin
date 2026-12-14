import { describe, expect, it } from 'vitest';

import {
  buildApprovalPlan,
  buildQuickApproval,
  canBuildQuickApproval,
  quickApprovalSettings,
} from './workflow-quick-approval';
import {
  createTaskGraph,
  insertTaskStep,
  validateTaskGraph,
} from './workflow-task-graph';

function blank() {
  return createTaskGraph(
    {
      businessEntityKey: 'example.Leave',
      stateField: 'state',
      stateType: 'integer',
      stateMapping: [
        { value: 0, label: '草稿' },
        { value: 1, label: '通过' },
      ],
    },
    'leave',
    '请假',
  );
}

describe('简易审批', () => {
  it.each([1, 2, 10])('生成 %i 级审批、逐级驳回和完整通过路径', (count) => {
    const source = blank();
    const users = Array.from({ length: count }, (_, i) => `u${i}`);
    const graph = buildQuickApproval(source, users, 1, 0);
    expect(source).toEqual(blank());
    expect(validateTaskGraph(graph)).toEqual([]);
    expect(
      graph.nodes
        .filter((n) => n.type === 'userTask')
        .flatMap((n) => n.candidateUsers),
    ).toEqual(users);
    expect(
      graph.nodes
        .filter((n) => n.type === 'serviceTask')
        .map((n) => n.targetState),
    ).toEqual([1, 0]);
    const cases = graph.simulationPolicy?.cases ?? [];
    expect(cases).toHaveLength(count + 1);
    for (const sample of cases) {
      const steps = sample.steps;
      expect(steps.map((s) => s.userId)).toEqual(users.slice(0, steps.length));
      expect(steps.at(-1)?.action).toBe(
        sample.expectNodeId === 'end' ? 'approve' : 'reject',
      );
    }
    expect(canBuildQuickApproval(graph)).toBe(false);
  });
  it('拒绝覆盖并行、手工用例和错类型映射', () => {
    const source = blank();
    expect(() => buildQuickApproval(source, ['a'], '1', 0)).toThrow();
    expect(() => buildQuickApproval(source, [], 1, 0)).toThrow();
    expect(() =>
      buildQuickApproval(
        insertTaskStep(source, 'flow_1', 'parallel'),
        ['a'],
        1,
        0,
      ),
    ).toThrow();
    source.simulationPolicy?.cases.push({ steps: [], variables: {} });
    expect(canBuildQuickApproval(source)).toBe(false);
  });
});

it('仅关联时保留绑定但不写业务状态', () => {
  const graph = buildQuickApproval(
    blank(),
    ['a', 'b'],
    undefined,
    undefined,
    'linked',
  );
  expect(validateTaskGraph(graph)).toEqual([]);
  expect(
    graph.nodes.some(
      (node) => node.type === 'serviceTask' || node.editableFields?.length,
    ),
  ).toBe(false);
  expect(graph.simulationPolicy?.cases).toHaveLength(3);
});
it('完整模板可无损返回，手工改过节点、坐标或用例时只开放复杂流程设计', () => {
  const graph = buildQuickApproval(blank(), ['a', 'b'], 1, 0);
  expect(quickApprovalSettings(graph)).toMatchObject({
    users: ['a', 'b'],
    approved: 1,
    rejected: 0,
  });
  const task = graph.nodes[2];
  const sample = graph.simulationPolicy?.cases[0];
  if (!task || !sample) throw new Error('缺少审批或用例');
  task.name = '会审';
  expect(quickApprovalSettings(graph)).toBeUndefined();
  task.name = '第1级审批';
  sample.name = '定制';
  expect(quickApprovalSettings(graph)).toBeUndefined();
});

it('仅展示勾选字段，各级可见范围不一致时保留复杂图', () => {
  const graph = buildQuickApproval(blank(), ['a', 'b'], 1, 0, 'update', [
    'reason',
  ]);
  const nodes = graph.nodes.filter((n) => n.type === 'userTask');
  expect(nodes.map((n) => n.readableFields)).toEqual([['reason'], ['reason']]);
  expect(nodes.every((n) => !n.editableFields)).toBe(true);
  expect(quickApprovalSettings(graph)?.readableFields).toEqual(['reason']);
  const first = nodes[0];
  if (!first) throw new Error('缺少首个审批节点');
  first.readableFields = [];
  expect(quickApprovalSettings(graph)).toBeUndefined();
});

it('送审状态在首个审批任务前显式更新，且可无损还原', () => {
  const source = blank();
  source.businessBinding.stateMapping.push({ value: 2, label: '审核中' });
  const graph = buildQuickApproval(source, ['alice'], 1, 0, 'update', [], 2);
  expect(graph.nodes.find((n) => n.id === 'submitted')).toMatchObject({
    type: 'serviceTask',
    targetState: 2,
  });
  expect(graph.edges.find((e) => e.source === 'start')?.target).toBe(
    'submitted',
  );
  expect(graph.edges.find((e) => e.source === 'submitted')?.target).toBe(
    'review_1',
  );
  expect(quickApprovalSettings(graph)?.submitted).toBe(2);
  expect(() =>
    buildQuickApproval(source, ['alice'], 1, 0, 'linked', [], 2),
  ).toThrow();
  expect(() =>
    buildQuickApproval(source, ['alice'], 1, 0, 'update', [], 1),
  ).toThrow();
});

it('相邻两步不重复指定同一层级，不合并不同层级的人工办理', () => {
  const first = { kind: 'manager' as const, ids: [] };
  const plan = { approved: 1, rejected: 0, steps: [first, first] };
  expect(() => buildApprovalPlan(blank(), plan)).toThrow(/重复/);
  expect(
    buildApprovalPlan(blank(), {
      ...plan,
      steps: [first, { ...first, level: 2 }],
    }).nodes.filter((n) => n.type === 'userTask'),
  ).toHaveLength(2);
});

it('加审生成两侧场景，改过条件的复杂图不能降级', () => {
  const threshold = { field: 'amount', type: 'integer' as const, minimum: 100 };
  const plan = {
    threshold,
    approved: 1,
    rejected: 0,
    steps: ['a', 'b'].map((id) => ({ kind: 'person' as const, ids: [id] })),
  };
  const graph = buildApprovalPlan(blank(), plan);
  expect(validateTaskGraph(graph)).toEqual([]);
  expect(quickApprovalSettings(graph)?.threshold).toEqual(threshold);
  expect(graph.simulationPolicy?.cases.map((c) => c.steps.length)).toEqual([
    2, 1, 2, 1,
  ]);
  expect(() =>
    buildApprovalPlan(blank(), { ...plan, steps: plan.steps.slice(1) }),
  ).toThrow();
  const edge = graph.edges.find((e) => e.source === 'check_limit');
  if (!edge) throw new Error('缺少加审分支');
  edge.name = '自定分支';
  expect(quickApprovalSettings(graph)).toBeUndefined();
});

it('采购三档及类别条件可回编，重复同人必须明确逐步办理', () => {
  const steps = ['alice', 'bob', 'carol'].map((id, i) => ({
    kind: 'person' as const,
    ids: [id],
    ...(i
      ? {
          criteria: [
            {
              field: 'amount',
              type: 'integer' as const,
              value: i === 1 ? 10_000 : 100_000,
            },
          ],
        }
      : {}),
  }));
  const plan = { steps, approved: 1, rejected: 0 };
  const graph = buildApprovalPlan(blank(), plan);
  expect(quickApprovalSettings(graph)?.steps).toEqual(steps);
  expect(validateTaskGraph(graph)).toEqual([]);
  expect(
    graph.simulationPolicy?.cases
      .filter((c) => c.expectNodeId === 'end')
      .map((c) => c.steps.length)
      .toSorted(),
  ).toEqual([1, 2, 3]);
  const same = { kind: 'person' as const, ids: ['alice'] };
  expect(() =>
    buildApprovalPlan(blank(), { ...plan, steps: [same, same] }),
  ).toThrow(/重复/);
  const manual = buildApprovalPlan(blank(), {
    ...plan,
    steps: [
      same,
      { ...same, repeat: true, returnTo: 1, commentRequired: true },
    ],
  });
  expect(quickApprovalSettings(manual)?.steps[1]).toMatchObject({
    repeat: true,
    returnTo: 1,
    commentRequired: true,
  });
});
