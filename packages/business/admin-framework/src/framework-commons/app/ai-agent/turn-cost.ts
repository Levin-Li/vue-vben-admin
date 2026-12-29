import type { DiagnosticSample } from './task-diagnostics';
export { formatDiagnostic, type DiagnosticSample } from './task-diagnostics';
// 仅保留本轮数值，不保存提示词、参数、密钥、页面原文或响应。
export type Usage = { input: number; output: number; hit?: number };
export type CostSample =
  | { kind: 'segment'; number: number }
  | DiagnosticSample
  | {
      kind: 'request';
      ms: number;
      bytes: number;
      received?: number;
      failed?: boolean;
      usage?: Usage;
    }
  | { kind: 'tool'; ms: number; failed?: boolean }
  | { kind: 'resume' | 'dom' | 'image' | 'local' | 'metadata' | 'document' };
export function readUsage(raw: unknown): Usage | undefined {
  const u = raw as {
    prompt_tokens: number;
    completion_tokens: number;
    prompt_cache_hit_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number };
  };
  const valid = (n: unknown): n is number =>
    typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
  if (!valid(u?.prompt_tokens) || !valid(u?.completion_tokens)) return;
  const hit =
    u.prompt_cache_hit_tokens ?? u.prompt_tokens_details?.cached_tokens;
  return {
    input: u.prompt_tokens,
    output: u.completion_tokens,
    ...(valid(hit) && hit <= u.prompt_tokens ? { hit } : {}),
  };
}
export function summarizeCost(events: CostSample[]) {
  const sum = {
    requests: 0,
    measured: 0,
    input: 0,
    output: 0,
    hit: 0,
    hitSamples: 0,
    modelMs: 0,
    bytes: 0,
    received: 0,
    tools: 0,
    toolMs: 0,
    failedRequests: 0,
    failedTools: 0,
    recoveries: 0,
    dom: 0,
    metadata: 0,
    document: 0,
    image: 0,
    local: 0,
  };
  for (const e of events) {
    if (e.kind === 'diagnostic' || e.kind === 'segment') continue;
    if (e.kind === 'request') {
      sum.requests++;
      sum.modelMs += e.ms;
      sum.bytes += e.bytes;
      sum.received += e.received ?? 0;
      if (e.failed) sum.failedRequests++;
      if (e.usage) {
        sum.measured++;
        sum.input += e.usage.input;
        sum.output += e.usage.output;
        if (e.usage.hit != null) {
          sum.hitSamples++;
          sum.hit += e.usage.hit;
        }
      }
    } else if (e.kind === 'tool') {
      sum.tools++;
      sum.toolMs += e.ms;
      if (e.failed) sum.failedTools++;
    } else if (e.kind === 'resume') sum.recoveries++;
    else sum[e.kind]++;
  }
  return sum;
}

export function segmentCosts(events: CostSample[]) {
  const parts: CostSample[][] = [[]];
  for (const event of events) {
    if (event.kind === 'segment') parts.push([]);
    else parts.at(-1)!.push(event);
  }
  return parts.map(summarizeCost);
}
