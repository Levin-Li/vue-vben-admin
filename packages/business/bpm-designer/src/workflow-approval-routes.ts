import type { WorkflowCondition } from './types';
import type { ApprovalStep } from './workflow-quick-approval';
import type { WorkflowTaskGraph } from './workflow-task-graph';

export interface ApprovalCriterion {
  field: string;
  type: 'decimal' | 'enum' | 'integer' | 'string';
  value?: number | string;
}
// 按实际连线还原标准条件分支。带抄送或提醒的图可能无法重建整份快捷设计，
// 不能据此把条件当作不存在，也不能只相信可编辑的 metadata。
export function approvalRouteCriteria(
  graph: WorkflowTaskGraph,
  nodeId: string,
) {
  const incoming = graph.edges.filter((e) => e.target === nodeId);
  const enter = incoming[0];
  if (incoming.length !== 1 || !enter?.default || enter.condition) return;
  const outgoing = graph.edges.filter((e) => e.source === enter.source);
  const skip = outgoing.find((e) => e.id === enter.source + '_skip');
  const conditions = skip?.condition?.all;
  const tests = conditions?.at(-1)?.not?.all;
  if (
    outgoing.length !== 2 ||
    !tests?.length ||
    !conditions ||
    conditions.length !== tests.length + 1
  )
    return;
  const result = [];
  for (const [i, test] of tests.entries()) {
    const operands = test.gte ?? test.eq;
    const alias = operands?.[0]?.variable;
    const value = operands?.[1]?.literal;
    const variable = alias && graph.variables?.[alias];
    if (
      !alias ||
      !variable ||
      variable.readAt !== 'start' ||
      !variable.source.startsWith('business.') ||
      conditions[i]?.exists?.variable !== alias ||
      operands?.length !== 2 ||
      (typeof value !== 'string' && typeof value !== 'number')
    )
      return;
    const numeric = variable.type === 'integer' || variable.type === 'decimal';
    if (
      numeric
        ? !test.gte || typeof value !== 'number'
        : !test.eq || typeof value !== 'string'
    )
      return;
    result.push({
      field: variable.source.slice('business.'.length),
      type: variable.type,
      operator: numeric ? 'gte' : 'eq',
      value,
    });
  }
  return result;
}
export type Example = Record<string, number | string | undefined>;
export function needsReview(step: ApprovalStep, data: Example) {
  return (step.criteria ?? []).every((rule) => {
    const v = data[rule.field];
    return typeof rule.value === 'number'
      ? typeof v === 'number' && v >= rule.value
      : v === rule.value;
  });
}

// 每个有条件的步骤独立分叉、汇合。条件不满足只绕过本步，其他步骤照常判断。
export function addApprovalRoutes(
  graph: WorkflowTaskGraph,
  steps: ApprovalStep[],
) {
  const cases = graph.simulationPolicy?.cases;
  const pass = cases?.[0];
  if (!cases || !pass || !steps.some((step) => step.criteria?.length)) return;
  const aliases = new Map<string, string>();
  const base: Example = Object.create(null);
  const variables = (graph.variables ??= {});
  const samples: Example[] = [];
  for (const [i, step] of steps.entries()) {
    const rules = step.criteria;
    if (!rules?.length) continue;
    if (
      i === 0 ||
      rules.length > 3 ||
      new Set(rules.map((r) => r.field)).size !== rules.length
    )
      throw new Error('首步必须审批。其余每步最多组合三个不同字段。');
    const id = i + 1;
    const matches: WorkflowCondition[] = [];
    const present: WorkflowCondition[] = [];
    const hit: Example = Object.create(null);
    const miss: Example = Object.create(null);
    for (const { field, type, value } of rules) {
      const numeric = type === 'integer' || type === 'decimal';
      if (
        !field ||
        !['decimal', 'enum', 'integer', 'string'].includes(type) ||
        (numeric
          ? typeof value !== 'number' ||
            !Number.isSafeInteger(value) ||
            value < 1
          : typeof value !== 'string' || !value.trim())
      )
        throw new Error(`请补齐第${id}步的条件，数字门槛使用正整数。`);
      const variable = aliases.get(field) ?? `approvalRule_${aliases.size + 1}`;
      if (
        variables[variable] &&
        (!aliases.has(field) || variables[variable]?.type !== type)
      )
        throw new Error('判断字段与已有变量冲突，请在复杂流程设计中核对。');
      aliases.set(field, variable);
      variables[variable] = {
        source: `business.${field}`,
        type,
        readAt: 'start',
      };
      matches.push({
        [numeric ? 'gte' : 'eq']: [{ variable }, { literal: value }],
      });
      present.push({ exists: { variable } });
      base[field] = hit[field] = value;
      const other = value === '其他' ? '另一项' : '其他';
      miss[field] = typeof value === 'number' ? value - 1 : other;
    }
    samples.push(hit, miss);
    const entry = graph.edges.find((e) => e.target === `review_${id}`);
    const exit = graph.edges.find(
      (e) => e.source === `decision_${id}` && e.default,
    );
    if (!entry || !exit) throw new Error('缺少审批步骤。');
    const check = `rule_${id}`;
    const join = `join_${id}`;
    const next = exit.target;
    entry.target = check;
    exit.target = join;
    graph.nodes.push(
      { id: check, name: `是否需要第${id}步`, type: 'exclusiveGateway' },
      { id: join, name: `第${id}步汇合`, type: 'exclusiveGateway' },
    );
    graph.edges.push(
      {
        id: `${check}_skip`,
        source: check,
        target: join,
        name: '条件不满足',
        condition: { all: [...present, { not: { all: matches } }] },
        metadata: {
          criteria: rules.map((rule) => ({ ...rule })),
        },
      },
      {
        id: `${check}_yes`,
        source: check,
        target: `review_${id}`,
        name: '需要审批',
        default: true,
      },
      { id: `${join}_next`, source: join, target: next, name: '继续办理' },
    );
  }
  // 共用同一字段值计算各步，避免多档金额生成彼此矛盾的试跑单据。
  const generated: typeof cases = [];
  const rejected = new Set<number>();
  const paths = new Set<string>();
  for (const sample of samples) {
    const data = { ...base, ...sample };
    const active = steps
      .map((step, i) => (needsReview(step, data) ? i : -1))
      .filter((i) => i >= 0);
    const key = active.join(',');
    if (paths.has(key)) continue;
    paths.add(key);
    const inputs = Object.fromEntries(
      [...aliases].map(([field, alias]) => [alias, data[field]]),
    );
    const votes: typeof pass.steps = [];
    for (const i of active) {
      const nodeId = `review_${i + 1}`;
      const reject = cases[i + 1]?.steps.at(-1);
      if (reject && !rejected.has(i)) {
        generated.push({
          name: `第${i + 1}步驳回`,
          variables: { ...inputs },
          steps: [...votes.map((v) => ({ ...v })), { ...reject }],
          expectNodeId: 'rejected',
        });
        rejected.add(i);
      }
      votes.push(
        ...pass.steps.filter((v) => v.nodeId === nodeId).map((v) => ({ ...v })),
      );
    }
    generated.push({
      name: `路线${paths.size}通过`,
      variables: inputs,
      steps: votes,
      expectNodeId: 'end',
    });
  }
  graph.simulationPolicy = { cases: generated };
}
