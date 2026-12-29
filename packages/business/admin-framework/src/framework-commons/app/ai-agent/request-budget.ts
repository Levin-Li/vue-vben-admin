import type { CostSample } from './turn-cost';

const encoder = new TextEncoder();
const maxRequestBytes = 128_000;
// 接近请求上限时提前检查，给下一次真实反馈留出空间。
const compactAt = 112_000;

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
  let changed = false;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!;
    if (message.role === 'assistant') continue;
    if (message.role !== 'tool') {
      seen.clear();
      continue;
    }
    const name = names.get(message.tool_call_id ?? '');
    const text = message.content;
    if (!name || typeof text !== 'string') continue;
    if (
      ![
        'observe','discover',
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
  const over = afterBytes > maxRequestBytes;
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
