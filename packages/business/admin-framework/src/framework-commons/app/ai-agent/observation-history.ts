import type { AgentInputItem } from '@openai/agents-core';

// 引用在下一次观察时已失效。只改本次模型输入，不改 SDK 会话、调用编号或用户消息。
export function compactObservations(input: AgentInputItem[]): AgentInputItem[] {
  const documents = new Set<string>();
  const details = new Map<string, string>();
  const evidence = new Set<string>();
  const summaries = new Set<string>();
  const notices = new Set<string>();
  let hasNewer = false;
  const result = input.slice();
  for (let i = input.length - 1; i >= 0; i--) {
    const item = input[i];
    if (item?.type === 'message' && item.role === 'user') {
      details.clear();
      documents.clear();
      notices.clear();
      summaries.clear();
      evidence.clear();
    }
    if (
      item?.type !== 'function_call_result' ||
      ![
        'execute',
        'discover',
        'act',
        'observe',
        'batch',
        'verify',
        'navigate',
        'lookup',
        'lookup_many',
        'structured_input',
        'local_operations',
      ].includes(item.name)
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
      if (
        item.name === 'observe' &&
        (value?.detail || value?.details) &&
        !value.pending &&
        !value.errors?.length &&
        !value.error
      ) {
        // 只折叠同一指令内、编号和内容逐字一致的成功详情，不复用授权。
        const ref = details.get(raw);
        if (
          ref &&
          !value.details?.some?.((x: { error?: unknown }) => x.error)
        ) {
          const text = JSON.stringify({ duplicate: true, sameAsCall: ref });
          if (text.length < raw.length)
            result[i] = {
              ...item,
              output:
                typeof output === 'string'
                  ? text
                  : { type: 'text' as const, text },
            };
        } else details.set(raw, item.callId);
        continue;
      }
      if (
        item.name === 'discover' ||
        item.name === 'lookup' ||
        item.name === 'lookup_many'
      ) {
        // 只折叠完全相同的成功结果。不同片段、续读与错误必须保留。
        if (!value?.content && !Array.isArray(value?.items)) continue;
        if (
          value.error ||
          value.items?.some?.((entry: { error?: unknown }) => entry?.error)
        )
          continue;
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
      // 控件编号会失效，已授权的字段说明和操作结果不随编号一起截断。
      const feedback =
        typeof page.feedback === 'string' && !evidence.has(page.feedback)
          ? page.feedback
          : undefined;
      if (feedback) evidence.add(feedback);
      const messages = Array.isArray(page.messages)
        ? page.messages.filter((message: unknown) => {
            if (typeof message !== 'string' || page.errors?.length) return true;
            if (notices.has(message)) return false;
            notices.add(message);
            return true;
          })
        : undefined;
      if (!hasNewer) {
        hasNewer = true;
        if (typeof page.summary === 'string') summaries.add(page.summary);
        continue;
      }
      const summary =
        typeof page.summary === 'string' && !summaries.has(page.summary)
          ? page.summary
          : undefined;
      if (typeof page.summary === 'string') summaries.add(page.summary);
      const status = {
        title: page.title,
        revision: page.revision,
        pending: page.pending,
        work: page.work,
        list: page.list,
        errors: page.errors,
        previousControlIdsOmitted: true,
        feedback,
        summary:
          typeof summary === 'string' ? summary.slice(0, 230) : undefined,
        messages: messages?.length ? messages : undefined,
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
  // 原始调用参数是后续比对、修正及重建工作副本的依据，不改写为配置占位符。
  return fitObservations(result);
}

// 只压缩发给模型的副本。保留用户要求、最新观察、每个调用与其配对回执和有意义的差异。
function fitObservations(input: AgentInputItem[]) {
  const encoder = new TextEncoder();
  if (encoder.encode(JSON.stringify(input)).byteLength < 64000) return input;

  const result = input.slice();
  // 仅替换发送副本中已经被 SDK 拒绝的旧语法错误；保留调用配对和最近一次失败供纠错。
  const rejected = new Set<string>();
  for (let i = result.length - 1; i >= 0; i--) {
    const item = result[i];
    if (item?.type === 'function_call_result' && item.status === 'completed')
      rejected.add(item.callId);
    if (
      item?.type === 'function_call' &&
      i < result.length - 4 &&
      rejected.has(item.callId) &&
      item.arguments.length > 96
    ) {
      try {
        JSON.parse(item.arguments);
      } catch {
        result[i] = {
          ...item,
          arguments: JSON.stringify({
            invalidInputOmitted: true,
            originalLength: item.arguments.length,
          }),
        };
      }
    }
    if (
      i >= result.length - 10 ||
      item?.type !== 'function_call_result' ||
      typeof item.output !== 'string'
    )
      continue;
    try {
      const data = JSON.parse(item.output),
        page = data.page ?? data;
      if (!page.previousControlIdsOmitted) continue;
      // 仅删去已过期的页面外壳。配置引用和核验状态属于回执，不能用字段白名单重建。
      if (
        page.pending ||
        data.pending ||
        page.errors?.length ||
        data.error ||
        data.errors?.length
      )
        continue;
      const { feedback, messages, work, list } = page;
      const summary = data.page
        ? { ...data, page: { feedback, messages, work, list } }
        : { feedback, messages, work, list };
      if (
        typeof data.result === 'string' &&
        data.result.startsWith('请读取 feedback')
      )
        delete summary.result;
      result[i] = { ...item, output: JSON.stringify(summary) };
    } catch {}
  }
  return result;
}
