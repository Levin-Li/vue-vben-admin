import type { AgentInputItem } from '@openai/agents-core';

// 引用在下一次观察时已失效。只改本次模型输入，不改 SDK 会话、调用编号或用户消息。
export function compactObservations(input: AgentInputItem[]): AgentInputItem[] {
  let hasNewer = false;
  const result = input.slice();
  for (let i = input.length - 1; i >= 0; i--) {
    const item = input[i];
    if (
      item?.type !== 'function_call_result' ||
      !['act', 'observe', 'batch', 'verify', 'navigate'].includes(item.name)
    )
      continue;
    try {
      const output = item.output;
      const raw =
        typeof output === 'string'
          ? output
          : !Array.isArray(output) && output.type === 'text'
            ? output.text
            : undefined;
      if (!raw) continue;
      const value = JSON.parse(raw);
      const page = value?.page ?? value;
      if (!Array.isArray(page?.actions)) continue;
      if (!hasNewer) {
        hasNewer = true;
        continue;
      }
      const status = {
        title: page.title,
        revision: page.revision,
        pending: page.pending,
        errors: page.errors,
        previousControlIdsOmitted: true,
        summary:
          typeof page.summary === 'string'
            ? page.summary.slice(0, 230)
            : undefined,
        messages: page.messages?.slice?.(0, 3),
      };
      const text = JSON.stringify(
        value.page ? { ...value, page: status } : status,
      );
      result[i] = {
        ...item,
        output:
          typeof output === 'string' ? text : { type: 'text' as const, text },
      };
    } catch {
      // 失败与取消等纯文字结果必须完整保留。
    }
  }
  return result;
}
