import type { WorkflowTreeVersion } from '@levin/bpm-designer';

// 固定使用已登记的第一版申请契约，保留人工设置审批人及试跑发布门禁。
export function pluginApprovalDraft(): WorkflowTreeVersion {
  return {
    schemaVersion: 3,
    name: '插件配置审批',
    processKey: 'plugin-approval',
    purposeKey: 'plugin-approval',
    startPolicy: { mode: 'manual', priority: 0 },
    variables: {},
    businessBinding: {
      businessType: 'workflow-request',
      contractVersion: '1',
      identityField: 'id',
      titleField: 'title',
      applicantField: 'ownerId',
      summaryField: 'resultSummary',
    },
    outcomeActions: {
      Approved: [{ action: 'request.approve', parameters: {} }],
      Rejected: [{ action: 'request.reject', parameters: {} }],
    },
    flowTree: {
      id: 'start',
      type: 'start',
      name: '开始',
      nextEdgeId: 'start_review',
      nextTargetId: 'review',
      next: {
        id: 'review',
        name: '插件配置审批',
        type: 'userTask',
        actions: ['approve', 'reject'],
        allowSelfApproval: false,
        candidateUsers: [],
        candidateGroups: [],
        multiApprovalMode: 'NONE',
        readableFields: ['title', 'category', 'ownerId'],
        nextEdgeId: 'review_end',
        nextTargetId: 'end',
        next: { id: 'end', name: '通过结束', type: 'end', outcome: 'Approved' },
      },
    },
  };
}
