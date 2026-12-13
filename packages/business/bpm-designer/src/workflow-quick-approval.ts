import type { WorkflowStateValue } from './workflow-state-graph';
import type { WorkflowTaskGraph } from './workflow-task-graph';

import { definitionFingerprint } from './definition-model';
import { cloneTaskGraph, layoutTaskGraph } from './workflow-task-graph';

// 只替换标准的开始到结束连线，保留开始条件、变量、绑定和版本上下文。
export function canBuildQuickApproval(graph: WorkflowTaskGraph) {
  const edge = graph.edges[0];
  return (
    graph.schemaVersion === 5 &&
    graph.nodes.length === 2 &&
    graph.nodes.some((n) => n.id === 'start' && n.type === 'start') &&
    graph.nodes.some(
      (n) => n.id === 'end' && n.type === 'end' && n.outcome === 'Approved',
    ) &&
    graph.edges.length === 1 &&
    edge?.source === 'start' &&
    edge.target === 'end' &&
    !edge.condition &&
    !edge.metadata &&
    !edge.default &&
    !graph.simulationPolicy?.cases.length
  );
}

export function buildQuickApproval(
  source: WorkflowTaskGraph,
  users: string[],
  approved: undefined | WorkflowStateValue,
  rejected: undefined | WorkflowStateValue,
  mode: 'linked' | 'update' = 'update',
  readableFields: string[] = [],
  submitted?: WorkflowStateValue,
): WorkflowTaskGraph {
  if (!canBuildQuickApproval(source))
    throw new Error('只能在空白任务图上生成审批。');
  if (
    users.length === 0 ||
    users.length > 10 ||
    users.some((id) => !id.trim()) ||
    new Set(users).size !== users.length
  )
    throw new Error('请选择 1 至 10 位不同审批人。');
  const mapping = source.businessBinding.stateMapping;
  if (
    mode !== 'linked' &&
    (approved === rejected ||
      ![approved, rejected].every((value) =>
        mapping.some((item) => item.value === value),
      ))
  )
    throw new Error('请选择两个不同的业务状态。');
  const graph = cloneTaskGraph(source);
  const linked = mode === 'linked';
  const rejectionTarget = users.length > 1 ? 'merge_rejections' : 'declined';
  graph.edges = [];
  const connect = (from: string, to: string, name: string) => {
    const edge = {
      id: `flow_${graph.edges.length + 1}`,
      source: from,
      target: to,
      name,
    };
    graph.edges.push(edge);
    return edge;
  };
  // 串行每级各自分路，任一级驳回都汇入同一个状态更新任务。
  const approvals = users.map((userId, index) => ({
    nodeId: `review_${index + 1}`,
    userId,
    action: 'approve' as const,
  }));
  // 送审是独立业务动作，不把任何人工节点隐式映射成业务状态。
  if (submitted === undefined) {
    connect('start', 'review_1', '提交审批');
  } else {
    if (
      linked ||
      submitted === approved ||
      submitted === rejected ||
      !mapping.some((option) => option.value === submitted)
    )
      throw new Error(
        '送审状态必须为独立的已声明状态，且不能用于仅记录结果的流程。',
      );
    graph.nodes.push({
      id: 'submitted',
      name: '更新送审状态',
      type: 'serviceTask',
      operation: 'updateBoundState',
      targetState: submitted,
    });
    connect('start', 'submitted', '提交审批');
    connect('submitted', 'review_1', '开始办理');
  }
  approvals.forEach(({ nodeId, userId }, i) => {
    const gateway = `decision_${i + 1}`;
    graph.nodes.push(
      {
        id: nodeId,
        name: `第${i + 1}级审批`,
        type: 'userTask',
        candidateUsers: [userId],
        candidateGroups: [],
        multiApprovalMode: 'NONE',
        actions: ['approve', 'reject'],
        ...(readableFields.length > 0
          ? { readableFields: [...new Set(readableFields)] }
          : {}),
      },
      {
        id: gateway,
        name: `第${i + 1}级结果`,
        type: 'exclusiveGateway',
      },
    );
    connect(nodeId, gateway, '审批结果');
    Object.assign(
      connect(gateway, linked ? 'rejected' : rejectionTarget, '驳回'),
      {
        condition: {
          eq: [{ variable: `taskResult_${nodeId}` }, { literal: 'Rejected' }],
        },
      },
    );
    Object.assign(
      connect(
        gateway,
        approvals[i + 1]?.nodeId ?? (linked ? 'end' : 'accepted'),
        '通过',
      ),
      { default: true },
    );
  });
  graph.nodes.push({
    id: 'rejected',
    type: 'end',
    name: '审批驳回',
    outcome: 'Rejected',
  });
  // 只记录流程结果时直接到达终点，不生成任何业务写入节点。
  if (!linked) {
    graph.nodes.push(
      {
        id: 'accepted',
        type: 'serviceTask',
        name: '更新通过状态',
        operation: 'updateBoundState',
        targetState: approved,
      },
      {
        id: 'declined',
        type: 'serviceTask',
        name: '更新驳回状态',
        operation: 'updateBoundState',
        targetState: rejected,
      },
    );
    if (users.length > 1) {
      graph.nodes.push({
        id: 'merge_rejections',
        name: '汇总驳回',
        type: 'exclusiveGateway',
      });
      connect('merge_rejections', 'declined', '驳回处理');
    }
    connect('accepted', 'end', '通过');
    connect('declined', 'rejected', '驳回');
  }
  // 每个用例独立可编辑，后续手工调整不会串改其它样本。
  graph.simulationPolicy = {
    cases: [
      {
        name: '全部通过',
        variables: {},
        steps: approvals,
        expectNodeId: 'end',
      },
      ...approvals.map((step, i) => ({
        name: `第${i + 1}级驳回`,
        variables: {},
        expectNodeId: 'rejected',
        steps: [
          ...approvals.slice(0, i).map((item) => ({ ...item })),
          { ...step, action: 'reject' as const },
        ],
      })),
    ],
  };
  return layoutTaskGraph(graph);
}

// 从候选配置重建后比较完整协议，无法无损往返的复杂流程设计一律不降级。
export function quickApprovalSettings(graph: WorkflowTaskGraph) {
  const blank = {
    users: [] as string[],
    readableFields: [] as string[],
    linked: false,
    submitted: undefined as undefined | WorkflowStateValue,
    approved: undefined as undefined | WorkflowStateValue,
    rejected: undefined as undefined | WorkflowStateValue,
  };
  if (canBuildQuickApproval(graph)) return { ...blank, source: graph };
  const users = graph.nodes
    .filter((n) => n.type === 'userTask')
    .map((n) => n.candidateUsers?.[0] ?? '');
  if (
    users.length === 0 ||
    users.length > 10 ||
    !graph.nodes.some((n) => n.id === 'review_1')
  )
    return;
  const readableFields = [
    ...(graph.nodes.find((n) => n.type === 'userTask')?.readableFields ?? []),
  ];
  const source = cloneTaskGraph(graph);
  source.nodes = source.nodes.filter((n) => n.id === 'start' || n.id === 'end');
  source.edges = [
    { id: 'flow_1', source: 'start', target: 'end', name: '开始办理' },
  ];
  source.simulationPolicy = { cases: [] };
  const submitted = graph.nodes.find((n) => n.id === 'submitted')?.targetState;
  const approved = graph.nodes.find((n) => n.id === 'accepted')?.targetState;
  const rejected = graph.nodes.find((n) => n.id === 'declined')?.targetState;
  const linked = !graph.nodes.some((n) => n.type === 'serviceTask');
  try {
    const rebuilt = buildQuickApproval(
      source,
      users,
      approved,
      rejected,
      linked ? 'linked' : 'update',
      readableFields,
      submitted,
    );
    if (definitionFingerprint(rebuilt) === definitionFingerprint(graph))
      return {
        users,
        approved,
        rejected,
        linked,
        source,
        readableFields,
        submitted,
      };
  } catch {
    // 不完整或手工编辑中的复杂草稿继续使用复杂流程设计。
  }
  return undefined;
}
