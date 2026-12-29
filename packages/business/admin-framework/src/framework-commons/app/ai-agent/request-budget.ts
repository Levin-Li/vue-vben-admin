import type { CostSample } from './turn-cost';

const encoder = new TextEncoder();
export const maxRequestBytes = 128_000;
export type RequestWindow = {
  enabled?: boolean;
  bytes?: number;
  ceiling?: number;
  rejectedBytes?: number;
  previous?: number;
  overhead?: number;
  tokenLimit?: number;
  inputTokens?: number;
  outputTokens?: number;
};
// 接近请求上限时提前检查，给下一次真实反馈留出空间。
const compactAt = maxRequestBytes * 0.7;

type WireMessage = {
  role: string;
  content?: unknown;
  tool_call_id?: string;
  tool_calls?: Array<{ id: string; function?: { name?: string } }>;
};

// 只缩减同一段用户指令下完全相同的只读回执或未执行的协议错误。
// 原始 SDK 会话、参数、调用 ID、结果顺序及最新回执均保留。未知写入不能折叠。
function compactReplies(messages: WireMessage[]) {
  const names = new Map<string, string>();
  for (const message of messages) {
    if (message.role !== 'assistant') continue;
    for (const call of message.tool_calls ?? []) {
      names.set(call.id, names.has(call.id) ? '' : (call.function?.name ?? ''));
    }
  }
  const seen = new Map<string, Map<string, number>>();
  const notes = new Set<string>();
  let changed = false;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!;
    if (message.role === 'assistant') {
      // 仅对含调用的助手重复说明去重，不改变调用、参数、工具结果及无工具的最终回答。
      const text = message.content;
      if (
        message.tool_calls?.length &&
        typeof text === 'string' &&
        text.length > 128
      ) {
        if (notes.has(text)) {
          message.content = null;
          changed = true;
        } else notes.add(text);
      }
      continue;
    }
    if (message.role !== 'tool') {
      seen.clear();
      notes.clear();
      continue;
    }
    const name = names.get(message.tool_call_id ?? '');
    const text = message.content;
    if (!name || typeof text !== 'string') continue;
    if (
      ![
        'observe',
        'discover',
        'context',
        'lookup',
        'lookup_many',
        'structured_input',
      ].includes(name) &&
      !text.startsWith('[protocol:') &&
      text !==
        'An error occurred while parsing tool arguments. Please try again with valid JSON.'
    )
      continue;
    const outputs = seen.get(name) ?? new Map<string, number>();
    seen.set(name, outputs);
    const latest = outputs.get(text);
    if (latest === undefined) {
      outputs.set(text, i);
      continue;
    }
    if (text.startsWith('{')) {
      try {
        const data = JSON.parse(text);
        if (
          data.pending ||
          data.page?.pending ||
          data.evidence ||
          data.verified
        )
          continue;
      } catch {
        // 结构不完整的回执不能证明没有未决操作。
        continue;
      }
    }
    const reference = '重复回执，同第' + (latest + 1) + '条消息';
    if (encoder.encode(reference).length >= encoder.encode(text).length)
      continue;
    message.content = reference;
    changed = true;
  }
  return changed;
}

/** 最终校验在 SDK 完成序列化之后。完整消息含工具定义、转义、图片和供应商参数。 */
export function prepareModelRequest(
  raw: string,
  signal: AbortSignal,
  measure?: (event: CostSample) => void,
  window?: RequestWindow,
) {
  signal.throwIfAborted();
  const beforeBytes = encoder.encode(raw).byteLength;
  let body = raw,
    afterBytes = beforeBytes;
  const request = JSON.parse(raw) as {
    messages?: WireMessage[];
    stream?: boolean;
  };
  if (
    beforeBytes >= compactAt &&
    Array.isArray(request.messages) &&
    compactReplies(request.messages)
  ) {
    const candidate = JSON.stringify(request);
    const bytes = encoder.encode(candidate).byteLength;
    if (bytes < beforeBytes) {
      body = candidate;
      afterBytes = bytes;
    }
  }
  const limit = Math.min(maxRequestBytes, window?.ceiling ?? maxRequestBytes);
  const over =
    afterBytes > maxRequestBytes ||
    !!(
      window?.enabled &&
      window.rejectedBytes &&
      afterBytes >= window.rejectedBytes
    );
  if (window?.enabled) {
    const last = window.previous ?? 0;
    window.bytes = afterBytes;
    const { messages, ...fixed } = request;
    window.overhead = encoder.encode(
      JSON.stringify({
        ...fixed,
        messages: messages?.filter(
          (m) => m.role === 'system' || m.role === 'developer',
        ),
      }),
    ).length;
    const remaining = limit - afterBytes;
    const reserve = Math.min(
      limit * 0.15,
      Math.max(limit * 0.05, afterBytes - last),
    );
    const tokens =
      window.inputTokens && last
        ? Math.ceil((window.inputTokens * afterBytes) / last)
        : 0;
    const nearTokens =
      window.tokenLimit &&
      tokens + Math.max(1024, window.outputTokens ?? 0) >= window.tokenLimit;
    if (
      !over &&
      request.messages?.some((m) => m.role === 'tool') &&
      (nearTokens || (afterBytes >= limit * 0.85 && remaining <= reserve))
    ) {
      signal.throwIfAborted();
      throw Object.assign(Error('模型会话需要预留工具回执空间'), {
        code: 'AGENT_CONTEXT_RESERVE',
      });
    }
    if (!over) window.previous = afterBytes;
  }
  if (over || beforeBytes !== afterBytes) {
    measure?.({
      kind: 'diagnostic',
      stage: 'budget',
      code: over ? 'over_limit' : 'compressed',
      beforeBytes,
      afterBytes,
    });
  }
  signal.throwIfAborted();
  if (over) {
    throw Object.assign(new Error('请求超过大小限制，已保留任务与核对记录。'), {
      code: 'AGENT_REQUEST_BUDGET',
    });
  }
  return { body, bytes: afterBytes, streaming: request.stream === true };
}
