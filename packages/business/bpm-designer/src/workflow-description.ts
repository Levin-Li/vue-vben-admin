import type {
  WorkflowCondition,
  WorkflowDesignerOptions,
  WorkflowOperand,
} from './types';
import type { ApprovalStep } from './workflow-quick-approval';
import type {
  WorkflowTaskGraph,
  WorkflowTaskNode,
} from './workflow-task-graph';

import { quickApprovalSettings } from './workflow-quick-approval';

// 人员和部门只从本次授权目录取显示名，说明不写进流程定义。
export function describeApprovalStep(
  step: ApprovalStep,
  options: WorkflowDesignerOptions,
) {
  if (step.kind === 'manager' || step.kind === 'departmentHead') {
    const level = step.level ?? 1;
    const cover = '，有生效的请假代办或离职交接时由有权办理的接手人审批';
    if (step.kind === 'manager')
      return (
        (level === 1
          ? '由申请人的直属上级审批'
          : `由申请人的第${level}级上级审批`) + cover
      );
    if (level === 1) return `由申请人所在部门负责人审批${cover}`;
    return (
      (level === 2
        ? '由申请人的上一级部门负责人审批'
        : `由申请人所在部门往上${level - 1}级的负责人审批`) + cover
    );
  }
  const group = step.kind === 'org' || step.kind === 'role';
  const names = step.ids.map(
    (id) =>
      (group ? options.groups : options.users)?.find(
        (item) => item.id === id || item.value === id,
      )?.label,
  );
  if (names.length === 0) return '待选择审批人';
  if (group) {
    const unit = step.kind === 'org' ? '部门' : '角色';
    return `由${
      names[0] ? `“${names[0]}”` : `所选${unit}`
    }中有权办理的一人审批`;
  }
  const who = names.map((name) => name || '指定人员').join('、');
  if (step.kind === 'staffCover')
    return `由${who}审批，有生效的请假代办或离职交接时由接手人办理`;
  if (step.kind === 'all') return `${who}会签，所有人同意才通过`;
  if (step.kind === 'any') return `${who}或签，以最先办理的意见为准`;
  return `由${who}审批`;
}

const operators = {
  eq: '等于',
  ne: '不等于',
  gt: '大于',
  gte: '大于或等于',
  lt: '小于',
  lte: '小于或等于',
  in: '属于',
} as const;

// 顺序来自真实连线。每一步最多解释一次，重复进入和汇合都引用同一步。
export function describeWorkflow(
  graph: WorkflowTaskGraph,
  options: WorkflowDesignerOptions = {},
): string[] {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const binding = graph.businessBinding;
  const fields = options.stateBusinessObjects?.find(
    (item) => item.entityKey === binding.businessEntityKey,
  )?.fields;
  const fieldLabel = (key: string) =>
    fields?.find((field) => field.key === key)?.title ||
    options.fields?.find((field) => field.key === key)?.label ||
    '指定内容';
  const state = (value: unknown) =>
    binding.stateMapping.find((item) => item.value === value)?.label ||
    '待选择';
  const result = (variable: string) =>
    variable.startsWith('taskResult_')
      ? nodes.get(variable.slice('taskResult_'.length))
      : undefined;
  const fieldKey = (variable: string) =>
    graph.variables?.[variable]?.source.replace(/^business\./, '') ?? '';
  function operand(item: WorkflowOperand, variable: string): string {
    if (item.variable) {
      const review = result(item.variable);
      return review
        ? `${review.name}的审批结果`
        : fieldLabel(fieldKey(item.variable));
    }
    const value = item.literal;
    if (Array.isArray(value))
      return value.map((literal) => operand({ literal }, variable)).join('、');
    if (result(variable))
      return (
        (
          { Approved: '通过', Rejected: '驳回', Pending: '待处理' } as Record<
            string,
            string
          >
        )[String(value)] ?? '指定结果'
      );
    const key = fieldKey(variable);
    if (key === binding.stateField) return state(value);
    const choices = fields?.find((field) => field.key === key)?.options;
    if (choices?.length)
      return (
        choices.find((entry) => entry.value === value)?.label ?? '指定选项'
      );
    if (typeof value === 'boolean') return value ? '是' : '否';
    return typeof value === 'string' || typeof value === 'number'
      ? String(value)
      : '指定值';
  }
  function condition(rule?: WorkflowCondition): string {
    if (!rule) return '条件待设置';
    if (rule.all || rule.any)
      return (rule.all ?? rule.any ?? [])
        .map((part) => `（${condition(part)}）`)
        .join(rule.all ? '且' : '或');
    if (rule.not) return `不满足（${condition(rule.not)}）`;
    const unary = rule.exists ?? rule.isNull;
    if (unary) return operand(unary, '') + (rule.exists ? '已填写' : '为空');
    for (const key of Object.keys(operators) as (keyof typeof operators)[]) {
      const args = rule[key];
      if (!args?.[0] || !args[1]) continue;
      const variable = args[0].variable || args[1].variable || '';
      return (
        operand(args[0], variable) + operators[key] + operand(args[1], variable)
      );
    }
    return '按已配置的业务规则判断';
  }
  const start = graph.nodes.find((node) => node.type === 'start');
  if (!start) return ['请先设置开始步骤。'];
  const lines: string[] = [];
  if (start.startCondition)
    lines.push(`申请条件：${condition(start.startCondition)}。`);
  const quick = quickApprovalSettings(graph);
  if (quick?.steps.length) {
    if (quick.submitted !== undefined)
      lines.push(`提交后，单据变为“${state(quick.submitted)}”。`);
    quick.steps.forEach((step, index) => {
      if (step.criteria?.length)
        lines.push(
          `同时满足以下条件时办理：${step.criteria
            .map(
              (c) =>
                fieldLabel(c.field) +
                (typeof c.value === 'number' ? '达到' : '等于') +
                c.value,
            )
            .join('、')}。`,
        );
      if (step.returnTo) lines.push(`允许退回第${step.returnTo}步重新办理。`);
      if (step.commentRequired) lines.push('本步必须填写意见。');
      if (quick.threshold && index === quick.steps.length - 1)
        lines.push(
          `仅当提交时的${fieldLabel(quick.threshold.field)}达到 ${quick.threshold.minimum} 时，增加最后一步审批。`,
        );
      lines.push(`第${index + 1}步，${describeApprovalStep(step, options)}。`);
    });
    if (quick.readableFields.length > 0)
      lines.push(
        `审批人可在权限范围内查看${quick.readableFields
          .map((key) => fieldLabel(key))
          .join('、')}。`,
      );
    lines.push(
      quick.linked
        ? '只记录审批结果，任一步驳回即结束，不修改原单据。'
        : `全部通过后，单据变为“${state(
            quick.approved,
          )}”；任一步驳回即结束，单据变为“${state(quick.rejected)}”。`,
    );
    return lines;
  }
  const pending = [start];
  const seen = new Set<string>();
  const label = (id: string) => nodes.get(id)?.name || '待设置步骤';
  const methods = {
    ALL: '会签，所有人同意才通过',
    ANY: '或签，以最先办理的意见为准',
    NONE: '一人办理',
    SEQUENTIAL: '按顺序办理',
  };
  function task(node: WorkflowTaskNode) {
    if (node.approverResolver) {
      const rule = node.approverResolver;
      return describeApprovalStep(
        rule.key === 'staffCover'
          ? { kind: rule.key, ids: [rule.parameters.userId] }
          : { kind: rule.key, level: rule.parameters.level, ids: [] },
        options,
      );
    }
    const people = (node.candidateUsers ?? []).map(
      (id) =>
        options.users?.find((user) => user.id === id || user.value === id)
          ?.label || '指定人员',
    );
    const groups = (node.candidateGroups ?? []).map(
      (id) =>
        options.groups?.find((group) => group.value === id || group.id === id)
          ?.label || '指定范围',
    );
    const who = [...people, ...groups].join('、') || '待安排人员';
    const visible = (node.readableFields ?? []).map((key) => fieldLabel(key));
    return `${who}，${
      methods[node.multiApprovalMode ?? 'NONE']
    }${visible.length > 0 ? `，按权限查看${visible.join('、')}` : ''}`;
  }
  for (const node of pending) {
    if (seen.has(node.id)) continue;
    seen.add(node.id);
    const edges = graph.edges.filter((edge) => edge.source === node.id);
    for (const edge of edges) {
      const next = nodes.get(edge.target);
      if (next && !seen.has(next.id)) pending.push(next);
    }
    const target = edges.map((edge) => label(edge.target)).join('、');
    const next = target ? `，随后进入“${target}”` : '，下一步待设置';
    if (node.type === 'exclusiveGateway' && edges.length > 1) {
      const routes = edges
        .filter((edge) => !edge.default)
        .map(
          (edge) => `${condition(edge.condition)}时进入“${label(edge.target)}”`,
        );
      const other = edges.find((edge) => edge.default);
      if (other) routes.push(`其他情况进入“${label(other.target)}”`);
      lines.push(
        `${node.name}：仅走满足条件的一路，多条同时满足会停止本次办理。${routes.join('；')}。`,
      );
    } else if (node.type === 'parallelGateway' && node.joinId)
      lines.push(
        `同时办理：${target}。全部办完后在“${label(node.joinId)}”继续。`,
      );
    else
      switch (node.type) {
        case 'end': {
          lines.push(`${node.name}：办理结束。`);
          break;
        }
        case 'serviceTask': {
          const guard = node.fromStates?.length
            ? `原状态须为${node.fromStates.map((v) => state(v)).join('或')}，`
            : '';
          const action =
            node.operation === 'updateBoundFields'
              ? `回写${Object.keys(node.fieldValues ?? {})
                  .map((k) => fieldLabel(k))
                  .join('、')}`
              : `单据变为“${state(node.targetState)}”`;
          lines.push(`${node.name}：${guard}${action}${next}。`);
          break;
        }
        case 'userTask': {
          lines.push(`${node.name}：${task(node)}${next}。`);
          break;
        }
        default: {
          lines.push(`${node.name + next}。`);
        }
      }
  }
  if (seen.size < graph.nodes.length)
    lines.push('还有步骤未连接到主流程，请检查。');
  return lines;
}
