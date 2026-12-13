// 只给出排查建议。可用操作始终来自详情接口和当前账号权限。
const reasons = [
  {
    value: 'Handover',
    label: '交接待核对',
    advice:
      '上次未能核对审批安排。请核对接手人、请假时间和单据权限。系统会自动重试，如持续出现请联系管理员。',
  },
  {
    value: 'Overdue',
    label: '审批已超期',
    advice: '仍有审批步骤超过办理期限。请联系当前审批人，了解未完成的原因。',
  },
  {
    value: 'Changed',
    label: '业务资料已变化',
    advice: '请与申请人核对原单据和当前资料，确认是否需要撤回后重新提交。',
  },
  {
    value: 'Failed',
    label: '业务处理失败',
    advice:
      '请先核对原单据和处理结果，避免重复提交。需要恢复时，请由有权人员核实后处理。',
  },
  {
    value: 'Suspended',
    label: '流程已挂起',
    advice: '请联系流程负责人核对挂起原因，再决定如何继续。',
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
