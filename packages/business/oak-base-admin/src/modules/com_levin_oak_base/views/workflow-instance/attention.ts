// 只给出排查建议。可用操作始终来自详情接口和当前账号权限。
const reasons = [
  {
    value: 'Handover',
    label: '交接待核对',
    advice:
      '上次未能核对审批安排。请核对接手人、请假时间和单据权限。由人事或后台管理员修正安排，等待系统重试后刷新处理情况，确认待办归属。',
  },
  {
    value: 'Overdue',
    label: '审批已超期',
    advice: '仍有审批步骤超过办理期限。请联系当前审批人，了解未完成的原因。',
  },
  {
    value: 'Changed',
    label: '业务资料已变化',
    advice:
      '审批期间原单已变化。请业务负责人和申请人核对差异，按当前允许的操作撤回并重新提交，无法撤回时联系流程管理员。',
  },
  {
    value: 'Failed',
    label: '业务处理失败',
    advice:
      '审批后的业务操作未成功。请业务负责人核对原单据和处理记录，避免重复提交。由有恢复权限的管理员排除原因后按可用操作重试，再刷新核对结果。',
  },
  {
    value: 'Suspended',
    label: '流程已挂起',
    advice:
      '流程暂停办理。请流程负责人核对挂起原因，由有权限的管理员确认能否恢复，刷新后再检查待办。',
  },
];

export const attentionOptions = [
  { label: '所有需关注的流程', value: 'Any' },
  ...reasons.map(({ label, value }) => ({ label, value })),
];

export function attentionDetails(values: unknown) {
  return Array.isArray(values)
    ? reasons.filter(({ value }) => values.includes(value))
    : [];
}
