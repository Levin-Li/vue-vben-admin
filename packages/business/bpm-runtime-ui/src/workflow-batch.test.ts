import { expect, it } from 'vitest';

import { mayBatch, sameApproval } from './workflow-batch';

it('批量审批要求显式许可、相同原单与修订，拒绝验证、撤权和表单任务', () => {
  const task = {
    taskId: 't',
    businessId: 'a',
    processInstanceId: 'i',
    status: 'Todo',
    batchApproval: true,
    businessRevision: 'v1',
    actions: [{ code: 'approve', label: '通过' }],
  };
  expect(mayBatch(task)).toBe(true);
  for (const change of [
    { businessId: 'b' },
    { businessRevision: 'v2' },
    { batchApproval: false },
    { actions: [] },
    { verificationTypes: ['Email'] },
    { businessBasisChanged: true },
    { formItems: [{ key: 'name', label: '姓名' }] },
  ])
    expect(sameApproval(task, { ...task, ...change })).toBe(false);
});
