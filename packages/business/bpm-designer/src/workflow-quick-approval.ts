import type { WorkflowStateValue } from './workflow-state-graph';
import type {
  WorkflowTaskGraph,
  WorkflowTaskNode,
} from './workflow-task-graph';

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
  return buildApprovalPlan(source, {
    steps: users.map((id) => ({ kind: 'person', ids: [id] })),
    approved,
    rejected,
    mode,
    readableFields,
    submitted,
  });
}

export interface ApprovalStep {
  ids: string[];
  kind:
    | 'all'
    | 'any'
    | 'departmentHead'
    | 'manager'
    | 'org'
    | 'person'
    | 'role'
    | 'staffCover';
  level?: number;
}
export interface ApprovalPlan {
  approved?: WorkflowStateValue;
  mode?: 'linked' | 'update';
  readableFields?: string[];
  rejected?: WorkflowStateValue;
  steps: ApprovalStep[];
  submitted?: WorkflowStateValue;
}

// 部门和角色只保存授权目录提供的稳定标识。实际成员由服务端在办理时确定。
export function buildApprovalPlan(
  source: WorkflowTaskGraph,
  plan: ApprovalPlan,
): WorkflowTaskGraph {
  const {
    steps,
    approved,
    rejected,
    submitted,
    mode = 'update',
    readableFields = [],
  } = plan;
  if (!canBuildQuickApproval(source))
    throw new Error('已有流程不能直接覆盖，请在复杂流程设计中修改。');
  if (steps.length === 0 || steps.length > 10)
    throw new Error('请安排 1 至 10 个审批步骤。');
  const people = new Set<string>();
  for (const [index, step] of steps.entries()) {
    const { kind, ids } = step;
    const label = `第${index + 1}步`;
    if (
      ![
        'all',
        'any',
        'departmentHead',
        'manager',
        'org',
        'person',
        'role',
        'staffCover',
      ].includes(kind) ||
      ids.some((id) => !id.trim())
    )
      throw new Error(`${label}请重新选择审批人。`);
    if (kind === 'manager' || kind === 'departmentHead') {
      const level = step.level ?? 1;
      if (ids.length > 0 || !Number.isInteger(level) || level < 1 || level > 10)
        throw new Error(`${label}请指定一到十级的审批层级，不需要另外选人。`);
      continue;
    }
    if (kind === 'role' || kind === 'org') {
      const prefix = `${kind}:`;
      if (
        ids.length !== 1 ||
        !ids[0]?.startsWith(prefix) ||
        !ids[0].slice(prefix.length).trim()
      )
        throw new Error(
          `${label}请选择一个${kind === 'role' ? '角色' : '部门'}。`,
        );
      continue;
    }
    if (
      kind === 'person' || kind === 'staffCover'
        ? ids.length !== 1
        : ids.length < 2 || ids.length > 10
    )
      throw new Error(
        label +
          (kind === 'person' || kind === 'staffCover'
            ? '请选择一位审批人。'
            : '请选择 2 至 10 位不同的审批人。'),
      );
    for (const id of ids) {
      if (people.has(id))
        throw new Error(`${label}有重复的审批人，请重新选择。`);
      people.add(id);
    }
  }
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
  const rejectionTarget = steps.length > 1 ? 'merge_rejections' : 'declined';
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
  const approvals = steps.map(({ kind, ids, level }, index) => {
    // 只提交查找方式。上级、负责人及接手人在实际办理时由服务端核验。
    let rule: WorkflowTaskNode['approverResolver'];
    if (kind === 'manager' || kind === 'departmentHead')
      rule = { key: kind, parameters: { level: level ?? 1 } };
    if (kind === 'staffCover')
      rule = { key: kind, parameters: { userId: ids[0] ?? '' } };
    const nodeId = `review_${index + 1}`;
    const group = kind === 'org' || kind === 'role';
    const voters = kind === 'all' ? ids : ids.slice(0, 1);
    const votes = (rule ? [''] : voters).map((userId) => ({
      nodeId,
      ...(group || rule ? {} : { userId }),
      action: 'approve' as const,
    }));
    return { nodeId, votes, group, kind, ids, rule };
  });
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
  approvals.forEach(({ nodeId, group, kind, ids, rule }, i) => {
    const gateway = `decision_${i + 1}`;
    graph.nodes.push(
      {
        id: nodeId,
        name: `第${i + 1}级审批`,
        type: 'userTask',
        candidateUsers: group || rule ? [] : [...ids],
        ...(rule ? { approverResolver: rule } : {}),
        candidateGroups: group ? [...ids] : [],
        multiApprovalMode: (
          {
            manager: 'NONE',
            departmentHead: 'NONE',
            staffCover: 'NONE',
            all: 'ALL',
            any: 'ANY',
            person: 'NONE',
            role: 'NONE',
            org: 'NONE',
          } as const
        )[kind],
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
    if (steps.length > 1) {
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
        steps: approvals.flatMap((step) => step.votes),
        expectNodeId: 'end',
      },
      ...approvals.map((step, i) => ({
        name: `第${i + 1}级驳回`,
        variables: {},
        expectNodeId: 'rejected',
        steps: [
          ...approvals
            .slice(0, i)
            .flatMap((previous) => previous.votes.map((vote) => ({ ...vote }))),
          { ...step.votes[0], action: 'reject' as const },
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
    steps: [] as ApprovalStep[],
    readableFields: [] as string[],
    linked: false,
    submitted: undefined as undefined | WorkflowStateValue,
    approved: undefined as undefined | WorkflowStateValue,
    rejected: undefined as undefined | WorkflowStateValue,
  };
  if (canBuildQuickApproval(graph)) return { ...blank, source: graph };
  const steps = graph.nodes
    .filter((n) => n.type === 'userTask')
    .map((node): ApprovalStep => {
      const rule = node.approverResolver;
      if (rule?.key === 'staffCover')
        return { kind: rule.key, ids: [rule.parameters.userId] };
      if (rule)
        return { kind: rule.key, ids: [], level: rule.parameters.level };
      const groups = node.candidateGroups ?? [];
      if (groups.length > 0)
        return {
          kind: groups[0]?.startsWith('role:') ? 'role' : 'org',
          ids: [...groups],
        };
      let kind: ApprovalStep['kind'] = 'person';
      if (node.multiApprovalMode === 'ALL') kind = 'all';
      if (node.multiApprovalMode === 'ANY') kind = 'any';
      return { kind, ids: [...(node.candidateUsers ?? [])] };
    });
  const users = steps.flatMap((step) =>
    step.kind === 'person' || step.kind === 'staffCover' ? step.ids : [],
  );
  if (
    steps.length === 0 ||
    steps.length > 10 ||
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
    const rebuilt = buildApprovalPlan(source, {
      steps,
      approved,
      rejected,
      mode: linked ? 'linked' : 'update',
      readableFields,
      submitted,
    });
    if (definitionFingerprint(rebuilt) === definitionFingerprint(graph))
      return {
        users,
        steps,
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
