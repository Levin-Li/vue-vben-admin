import type { ApprovalCriterion } from './workflow-approval-routes';
import type { WorkflowStateValue } from './workflow-state-graph';
import type {
  WorkflowTaskGraph,
  WorkflowTaskNode,
} from './workflow-task-graph';

import { definitionFingerprint } from './definition-model';
import { addApprovalRoutes } from './workflow-approval-routes';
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
    edge.id === 'flow_1' &&
    edge.name === '开始办理' &&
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
  batchApproval?: boolean;
  commentRequired?: boolean;
  criteria?: ApprovalCriterion[];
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
  repeat?: boolean;
  returnTo?: number;
}
export interface ApprovalThreshold {
  field: string;
  minimum: number;
  type: 'decimal' | 'integer';
}
export interface ApprovalPlan {
  approved?: WorkflowStateValue;
  mode?: 'linked' | 'update';
  readableFields?: string[];
  rejected?: WorkflowStateValue;
  steps: ApprovalStep[];
  submitted?: WorkflowStateValue;
  threshold?: ApprovalThreshold;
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
  const { threshold } = plan;
  if (
    threshold &&
    (steps.length < 2 ||
      !threshold.field ||
      source.variables?.approvalLimit ||
      !['decimal', 'integer'].includes(threshold.type) ||
      !Number.isSafeInteger(threshold.minimum) ||
      threshold.minimum < 1)
  )
    throw new Error('条件加审需要至少两步、一个可判断的数字字段和正整数门槛。');
  if (threshold && steps.some((step) => step.criteria?.length))
    throw new Error('请先清除末步门槛，改用分步条件。');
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
    const previous = steps[index - 1];
    if (
      previous?.kind === kind &&
      ((['departmentHead', 'manager'].includes(kind) &&
        (previous.level ?? 1) === (step.level ?? 1)) ||
        (['org', 'role'].includes(kind) &&
          ids[0] &&
          previous.ids[0] === ids[0]))
    )
      throw new Error(`${label}与上一步重复，请调整审批范围或删除这一步。`);
    if (step.batchApproval && (kind !== 'person' || step.returnTo))
      throw new Error(`${label}仅指定一人且不允许退回时可用批量审批。`);
    if (step.returnTo !== undefined) {
      const target = steps[step.returnTo - 1];
      if (
        !target ||
        step.returnTo > index ||
        kind !== 'person' ||
        target.kind !== 'person' ||
        target.criteria?.length
      )
        throw new Error(`${label}只能退回到必经的前置指定一人步骤。`);
    }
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
      if (
        people.has(id) &&
        !(
          kind === 'person' &&
          step.repeat &&
          previous?.kind === 'person' &&
          previous.ids[0] === id
        )
      )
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
        actions: steps[i]?.returnTo
          ? ['approve', 'reject', 'return']
          : ['approve', 'reject'],
        ...(steps[i]?.returnTo
          ? { returnTargets: [`review_${steps[i]?.returnTo}`] }
          : {}),
        ...(steps[i]?.commentRequired ? { commentRequired: true } : {}),
        ...(steps[i]?.batchApproval ? { batchApproval: true } : {}),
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
  if (threshold) {
    // 只有明确低于门槛才少走末级。缺值不能作为免审依据。
    const last = steps.length;
    graph.variables = {
      ...graph.variables,
      approvalLimit: {
        source: `business.${threshold.field}`,
        type: threshold.type,
        readAt: 'start',
      },
    };
    graph.nodes.push(
      { id: 'check_limit', name: '是否需要加审', type: 'exclusiveGateway' },
      { id: 'merge_limit', name: '汇总通过结果', type: 'exclusiveGateway' },
    );
    const entry = graph.edges.find((e) => e.target === `review_${last}`);
    const exit = graph.edges.find(
      (e) => e.source === `decision_${last}` && e.default,
    );
    if (!entry || !exit) throw new Error('缺少加审前后的审批步骤。');
    entry.target = 'check_limit';
    exit.target = 'merge_limit';
    Object.assign(connect('check_limit', 'merge_limit', '低于门槛'), {
      condition: {
        lt: [{ variable: 'approvalLimit' }, { literal: threshold.minimum }],
      },
    });
    Object.assign(connect('check_limit', `review_${last}`, '需要加审'), {
      default: true,
    });
    connect('merge_limit', linked ? 'end' : 'accepted', '通过');
    for (const sample of graph.simulationPolicy.cases)
      sample.variables = { approvalLimit: threshold.minimum };
    graph.simulationPolicy.cases.push({
      name: '未达门槛，前面各级通过',
      variables: { approvalLimit: threshold.minimum - 1 },
      steps: approvals
        .slice(0, -1)
        .flatMap((step) => step.votes.map((vote) => ({ ...vote }))),
      expectNodeId: 'end',
    });
  }
  addApprovalRoutes(graph, steps);
  return layoutTaskGraph(graph);
}

// 从候选配置重建后比较完整协议，无法无损往返的复杂流程设计一律不降级。
export function quickApprovalSettings(graph: WorkflowTaskGraph) {
  const blank = {
    threshold: undefined as ApprovalThreshold | undefined,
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
    for (const [i, step] of steps.entries()) {
      const node = graph.nodes.find((n) => n.id === `review_${i + 1}`);
      if (node?.returnTargets?.length)
        step.returnTo = Number(node.returnTargets[0]?.slice(7));
      if (node?.commentRequired) step.commentRequired = true;
      if (node?.batchApproval) step.batchApproval = true;
      if (
        step.kind === 'person' &&
        steps[i - 1]?.kind === 'person' &&
        step.ids[0] === steps[i - 1]?.ids[0]
      )
        step.repeat = true;
      const criteria = graph.edges.find((e) => e.id === `rule_${i + 1}_skip`)
        ?.metadata?.criteria;
      if (Array.isArray(criteria))
        step.criteria = criteria.map((rule) => ({ ...rule }));
    }
    const count = new Set(
      steps.flatMap((step) => step.criteria?.map((c) => c.field) ?? []),
    ).size;
    for (let i = 1; i <= count; i++)
      delete source.variables?.[`approvalRule_${i}`];
    let threshold: ApprovalThreshold | undefined;
    if (graph.nodes.some((node) => node.id === 'check_limit')) {
      const variable = source.variables?.approvalLimit;
      const minimum = graph.edges.find((edge) => edge.source === 'check_limit')
        ?.condition?.lt?.[1]?.literal;
      if (
        !variable ||
        (variable.type !== 'integer' && variable.type !== 'decimal') ||
        typeof minimum !== 'number'
      )
        return;
      threshold = {
        field: variable.source.slice('business.'.length),
        type: variable.type,
        minimum,
      };
      delete source.variables?.approvalLimit;
    }
    const rebuilt = buildApprovalPlan(source, {
      threshold,
      steps,
      approved,
      rejected,
      mode: linked ? 'linked' : 'update',
      readableFields,
      submitted,
    });
    if (definitionFingerprint(rebuilt) === definitionFingerprint(graph))
      return {
        threshold,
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
