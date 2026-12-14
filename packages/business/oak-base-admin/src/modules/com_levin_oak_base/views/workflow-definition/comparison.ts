import type {
  WorkflowDesignerOptions,
  WorkflowTaskGraph,
} from '@levin/bpm-designer';

import { describeWorkflow } from '@levin/bpm-designer';

// 同一流程内按稳定步骤标识比较，展示名称只用当前可读目录。
export function versionChanges(
  before: WorkflowTaskGraph,
  after: WorkflowTaskGraph,
  options: WorkflowDesignerOptions,
) {
  const changes: string[] = [];
  const differs = (a: unknown, b: unknown) =>
    JSON.stringify(a) !== JSON.stringify(b);
  if (differs(before.businessBinding, after.businessBinding))
    changes.push('关联原单、状态映射或业务版本已调整');
  for (const old of before.nodes)
    if (!after.nodes.some((n) => n.id === old.id))
      changes.push(`移除步骤 · ${old.name}`);
  for (const node of after.nodes) {
    const old = before.nodes.find((n) => n.id === node.id);
    if (!old) {
      changes.push(`新增步骤 · ${node.name}`);
      continue;
    }
    if (node.name !== old.name) changes.push(`${old.name} 改名为 ${node.name}`);
    const categories: Record<string, (keyof typeof node)[]> = {
      审批人或会签方式: [
        'candidateUsers',
        'candidateGroups',
        'approverResolver',
        'multiApprovalMode',
        'allowSelfApproval',
      ],
      可见或必填内容: [
        'readableFields',
        'requiredFields',
        'editableFields',
        'actionForms',
        'commentRequired',
      ],
      办理权限和退回: ['actions', 'returnTargets', 'batchApproval'],
      时限和通知: [
        'deadlineMinutes',
        'reminderMinutes',
        'deadlineEscalationUsers',
        'notifications',
        'copies',
      ],
      状态或审批结果: [
        'targetState',
        'fromStates',
        'fieldValues',
        'outcome',
        'operation',
      ],
      发起条件: ['startCondition'],
    };
    for (const [label, keys] of Object.entries(categories))
      if (keys.some((key) => differs(old[key], node[key])))
        changes.push(`${node.name} · ${label}有变化`);
  }
  if (
    differs(before.edges, after.edges) ||
    differs(before.variables, after.variables)
  )
    changes.push('审批顺序或判断条件有变化');
  const previous = describeWorkflow(before, options);
  const current = describeWorkflow(after, options);
  for (const line of previous)
    if (!current.includes(line)) changes.push(`原安排 · ${line}`);
  for (const line of current)
    if (!previous.includes(line)) changes.push(`新安排 · ${line}`);
  if (changes.length === 0)
    changes.push('未发现上述业务安排变化，请另核对布局、验证和试跑设置。');
  return changes;
}
