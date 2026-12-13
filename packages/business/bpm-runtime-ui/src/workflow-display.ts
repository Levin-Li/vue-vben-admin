import type { WorkflowInstanceView } from './types';

// 只使用已经授权的标题和定位信息，不把表单内容或意见提升到列表。
export function workflowTitle(row: {
  businessId?: string;
  businessTitle?: string;
  definitionName?: string;
  instanceId?: string;
  taskName?: string;
}) {
  const title = row.businessTitle?.trim();
  const id = row.businessId || row.instanceId;
  if (title && title !== id) return title;
  const label = row.definitionName || row.taskName || '业务申请';
  return id ? [label, id.slice(-8)].join(' · ') : label;
}

export function rejectionComments(
  detail: WorkflowInstanceView,
  expected: string,
) {
  if (detail.instanceId !== expected) throw new Error('流程实例已变化');
  return (detail.timeline ?? [])
    .filter((entry) => entry.action === 'reject')
    .map((entry) => entry.comment?.trim())
    .filter((text): text is string => !!text);
}
