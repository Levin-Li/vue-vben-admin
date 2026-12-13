import { expect, it } from 'vitest';

import { rejectionComments, workflowTitle } from './workflow-display';

it('保留业务标题，无标题时显示流程名称和短编号', () => {
  expect(workflowTitle({ businessTitle: '采购主机', businessId: '1' })).toBe(
    '采购主机',
  );
  expect(
    workflowTitle({
      definitionName: '请假审批',
      businessTitle: 'abcdef123456',
      businessId: 'abcdef123456',
    }),
  ).toBe('请假审批 · ef123456');
});
it('仅展示当前实例的拒绝意见', () => {
  const row = {
    instanceId: 'a',
    status: 'Completed',
    timeline: [
      { name: '审批', action: 'reject', comment: '  补充日期  ' },
      { name: '通过', action: 'approve', comment: '不展示' },
    ],
  };
  expect(rejectionComments(row, 'a')).toEqual(['补充日期']);
  expect(() => rejectionComments(row, 'b')).toThrow();
});
