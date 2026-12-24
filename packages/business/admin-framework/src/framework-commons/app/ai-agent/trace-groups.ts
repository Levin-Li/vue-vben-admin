import type { AgentExecutionTrace } from './chat';

export function traceGroups(entries: AgentExecutionTrace[] = []) {
  const groups: Array<AgentExecutionTrace & { items: AgentExecutionTrace[] }> =
    [];
  for (const entry of entries) {
    const prev = groups.at(-1);
    if (
      prev &&
      entry.source &&
      entry.status === 'completed' &&
      prev.status === entry.status &&
      entry.skill === prev.skill &&
      entry.source === prev.source &&
      entry.detail === prev.detail &&
      entry.count === prev.count
    ) {
      prev.items.push(entry);
    } else groups.push({ ...entry, items: [entry] });
  }
  return groups;
}
