import type { WorkflowTaskView } from './types';

// 摘要没有批量资格。只允许已经打开核对过、有原单修订的低风险单人任务。
export function mayBatch(task: WorkflowTaskView) {
  return (
    task.status === 'Todo' &&
    task.batchApproval === true &&
    !!task.businessRevision &&
    !!task.processInstanceId &&
    !!task.businessId &&
    !task.businessBasisChanged &&
    !task.operationBlockedReason &&
    !task.verificationTypes?.length &&
    !task.formItems?.length &&
    task.actions?.some(
      (a) =>
        a.code === 'approve' &&
        !a.requiredFields?.length &&
        !a.editableFields?.length,
    ) === true
  );
}
export function sameApproval(before: WorkflowTaskView, now: WorkflowTaskView) {
  return (
    mayBatch(before) &&
    mayBatch(now) &&
    before.taskId === now.taskId &&
    before.processInstanceId === now.processInstanceId &&
    before.tenantId === now.tenantId &&
    before.orgId === now.orgId &&
    before.businessType === now.businessType &&
    before.businessId === now.businessId &&
    before.businessRevision === now.businessRevision
  );
}
