import { expect, it } from 'vitest';

import { durations } from './duration';

it('只计算可配对的完整审批轨迹，取消和截断不计入', () => {
  const item = {
    instanceId: 'i',
    status: 'Completed',
    outcome: 'Approved',
    timeline: ['started', 'entered', 'completed', 'ended'].map((action, i) => ({
      action,
      name: '复核',
      taskId: 't',
      time: new Date(i * 60_000).toISOString(),
    })),
  };
  expect(durations([item, { ...item, timelineTruncated: true }])).toEqual([
    { label: '审批全程', minutes: 3, count: 1 },
    { label: '流程 · 复核', minutes: 1, count: 1 },
  ]);
});
