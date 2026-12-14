import type { WorkflowManagedInstance } from '../../api/workflow-management-service';

// 只配对同一任务的进入和完成时间，取消、缺失和截断的历史不计入平均数。
export function durations(instances: WorkflowManagedInstance[]) {
  const totals = new Map<string, number[]>();
  function add(label: string, from?: string, to?: string) {
    if (!from || !to) return;
    const elapsed = Date.parse(to) - Date.parse(from);
    if (!Number.isFinite(elapsed) || elapsed < 0) return;
    const list = totals.get(label) ?? [];
    list.push(elapsed);
    totals.set(label, list);
  }
  for (const item of instances) {
    if (item.timelineTruncated || !item.timeline) continue;
    const start = item.timeline.find((e) => e.action === 'started');
    const end = item.timeline.find((e) => e.action === 'ended');
    if (item.outcome === 'Approved' || item.outcome === 'Rejected')
      add('审批全程', start?.time, end?.time);
    for (const e of item.timeline) {
      if (!e.taskId || e.action !== 'completed') continue;
      const entered = item.timeline.find(
        (t) =>
          t.taskId === e.taskId &&
          t.action === 'entered' &&
          t.nodeId === e.nodeId,
      );
      if (entered)
        add(
          `${item.definitionName || '流程'} · ${entered.name.replace(
            /：进入$/,
            '',
          )}`,
          entered.time,
          e.time,
        );
    }
  }
  return [...totals].map(([label, values]) => ({
    label,
    count: values.length,
    minutes: Number(
      (values.reduce((a, b) => a + b, 0) / values.length / 60_000).toFixed(1),
    ),
  }));
}
