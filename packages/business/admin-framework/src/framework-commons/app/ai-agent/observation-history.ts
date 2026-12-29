import type { AgentInputItem } from '@openai/agents-core';

// 引用在下一次观察时已失效。只改本次模型输入，不改 SDK 会话、调用编号或用户消息。
export function compactObservations(input: AgentInputItem[]): AgentInputItem[] {
  const readings = new Map<string, string>();
  let latestWork: string | undefined;
  const evidence = new Set<string>();
  const summaries = new Set<string>();
  const notices = new Set<string>();
  let hasNewer = false;
  const result = input.slice();
  for (let i = input.length - 1; i >= 0; i--) {
    const item = input[i];
    if (item?.type === 'message' && item.role === 'user') {
      readings.clear();
      latestWork = undefined;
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
      const replace = (text: string) => {
        result[i] = {
          ...item,
          output: typeof output === 'string' ? text : { type: 'text' as const, text },
        };
      };
      const detail = item.name === 'observe' && (value?.detail || value?.details);
      if (detail || ['discover', 'lookup', 'lookup_many'].includes(item.name)) {
        // 只折叠同一指令内逐字相同的成功读取，保留配对、错误和续读。
        if ((!detail && !value?.content && !Array.isArray(value?.items)) ||
            value.pending || value.error || value.errors?.length ||
            (detail ? value.details : value.items)?.some?.((x: { error?: unknown }) => x?.error))
          continue;
        const key = item.name + raw;
        const ref = readings.get(key);
        if (!ref) readings.set(key, item.callId);
        else {
          const text = JSON.stringify(detail
            ? { duplicate: true, sameAsCall: ref }
            : { duplicate: true, source: value.source, next: value.next });
          if (!detail || text.length < raw.length) replace(text);
        }
        continue;
      }
      const page = value?.page ?? value;
      if (!Array.isArray(page?.actions)) continue;
      // 只在当前模型副本内去掉连续相同的状态。保留原始回执和全部差异。
      if (page.pending || value.pending || page.errors?.length || value.error || value.errors?.length)
        latestWork = undefined;
      else if (value.work || page.work) {
        const holder = value.work ? value : page;
        const key = JSON.stringify(holder.work);
        if (key === latestWork) delete holder.work;
        latestWork = key;
      }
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
      replace(JSON.stringify(value.page ? { ...value, page: status } : status));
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
