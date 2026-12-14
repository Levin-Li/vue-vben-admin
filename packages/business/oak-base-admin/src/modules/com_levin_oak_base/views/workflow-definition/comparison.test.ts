import { createTaskGraph } from '@levin/bpm-designer';
import { expect, it } from 'vitest';

import { versionChanges } from './comparison';

it('版本核对列出人员与结果变化，不向界面输出目录外人员标识', () => {
  const before = createTaskGraph(
    {
      businessEntityKey: 'order',
      stateField: 'status',
      stateType: 'integer',
      stateMapping: [{ value: 1, label: '通过' }],
    },
    'order',
    '采购',
  );
  before.nodes.push({
    id: 'approval',
    name: '财务',
    type: 'userTask',
    candidateUsers: ['private-user'],
  });
  const after = structuredClone(before);
  after.nodes[2]?.candidateUsers?.push('another-user');
  after.businessBinding.stateMapping.push({ value: 2, label: '退回' });
  const result = versionChanges(before, after, {}).join(' ');
  expect(result).toContain('审批人');
  expect(result).toContain('状态映射');
  expect(result).not.toContain('private-user');
});
