import type { AgentInputItem } from '@openai/agents-core';

// 引用在下一次观察时已失效。只改本次模型输入，不改 SDK 会话、调用编号或用户消息。
export function compactObservations(input: AgentInputItem[]): AgentInputItem[] {
  const documents = new Set<string>();
  let hasNewer = false;
  const result = input.slice();
  for (let i = input.length - 1; i >= 0; i--) {
    const item = input[i];
    if (
      item?.type !== 'function_call_result' ||
      !['act', 'observe', 'batch', 'verify', 'navigate', 'lookup'].includes(
        item.name,
      )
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
      if (item.name === 'lookup') {
        // 只折叠完全相同的成功结果。不同片段、续读与错误必须保留。
        if (!value?.content && !Array.isArray(value?.items)) continue;
        if (documents.has(raw)) {
          const text = JSON.stringify({
            duplicate: true,
            source: value.source,
            next: value.next,
          });
          result[i] = {
            ...item,
            output:
              typeof output === 'string'
                ? text
                : { type: 'text' as const, text },
          };
        }
        documents.add(raw);
        continue;
      }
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
