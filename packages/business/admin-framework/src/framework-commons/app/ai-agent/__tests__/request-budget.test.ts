import { expect, it, vi } from 'vitest';
import { prepareModelRequest } from '../request-budget';

const bytes = (s: string) => new TextEncoder().encode(s).byteLength;
const payload = (size: number) => {
  const message = { role: 'user', content: '保留“”😀"\n' };
  const request = {
    messages: [message],
    stream: true,
    tools: [{ name: 'tool' }],
  };
  message.content += 'x'.repeat(size - bytes(JSON.stringify(request)));
  return JSON.stringify(request);
};

it('按最终 UTF-8 字节而非字符数处理边界，超限不截断原始要求', () => {
  const signal = new AbortController().signal;
  const body = payload(128000);
  expect(prepareModelRequest(body, signal)).toEqual({
    body,
    streaming: true,
    bytes: 128000,
  });
  const measure = vi.fn();
  expect(() => prepareModelRequest(payload(128001), signal, measure)).toThrow();
  expect(measure).toHaveBeenCalledWith({
    kind: 'diagnostic',
    stage: 'budget',
    code: 'over_limit',
    beforeBytes: 128001,
    afterBytes: 128001,
  });
});

it('不跨用户要求折叠回执，未知动作、待核实状态和不同结果保持完整', () => {
  const notice = '需要核验的记录'.repeat(400);
  const call = (id: string, name: string, content = notice) => [
    {
      role: 'assistant',
      tool_calls: [{ id, function: { name, arguments: '{}' } }],
    },
    { role: 'tool', tool_call_id: id, content },
  ];
  const pending = JSON.stringify({ page: { pending: true, feedback: notice } });
  const messages = [
    ...call('1', 'observe'),
    { role: 'user', content: '目标调整' + 'x'.repeat(65000) },
    ...call('2', 'observe'),
    ...call('3', 'act'),
    ...call('4', 'act'),
    ...call('5', 'observe', pending),
    ...call('6', 'observe', pending),
    ...call('7', 'observe', notice + '2'),
  ];
  const raw = JSON.stringify({ messages });
  expect(bytes(raw)).toBeGreaterThan(112000);
  expect(prepareModelRequest(raw, new AbortController().signal).body).toBe(raw);
});

it('接近上限时提前压缩完全相同的协议反馈，用户停止优先', () => {
  const signal = new AbortController();
  const messages = Array.from({ length: 10 }, (_, i) => [
    {
      role: 'assistant',
      tool_calls: [
        { id: String(i), function: { name: 'act', arguments: '{}' } },
      ],
    },
    {
      role: 'tool',
      tool_call_id: String(i),
      content: '[protocol:invalid_json]' + 'x'.repeat(11400),
    },
  ]).flat();
  const raw = JSON.stringify({ messages });
  expect(bytes(raw)).toBeLessThan(128000);
  const prepared = prepareModelRequest(raw, signal.signal);
  expect(prepared.bytes).toBeLessThan(bytes(raw));
  expect(JSON.parse(prepared.body).messages.at(-1)).toEqual(messages.at(-1));
  expect(() =>
    prepareModelRequest(raw, signal.signal, () =>
      signal.abort(Error('本轮已停止')),
    ),
  ).toThrow('本轮已停止');
});

it('大上下文不得删除结构化配置引用、未决写入证据或首个错误详情', async () => {
  const { compactObservations } = await import('../observation-history');
  const entries = Array.from({ length: 14 }, (_, i) => ({
    type: 'function_call_result' as const,
    callId: 'c' + i,
    name: 'structured_input',
    status: 'completed' as const,
    output: JSON.stringify({
      configurationRef: 'cfg-' + i,
      verified: i === 0,
      evidence: ['回执' + i],
      page: {
        pending: i === 0,
        feedback: '完整回读' + i + 'x'.repeat(5200),
        actions: [{ id: 'expired' + i }],
        errors: i === 0 ? ['失败'] : undefined,
      },
    }),
  }));
  const before = JSON.stringify(entries);
  const compressed = compactObservations(entries);
  expect(JSON.stringify(entries)).toBe(before);
  const [first, second] = compressed as typeof entries;
  expect(JSON.parse(first!.output)).toMatchObject({
    configurationRef: 'cfg-0',
    verified: true,
    evidence: ['回执0'],
    page: { pending: true, errors: ['失败'] },
  });
  expect(JSON.parse(second!.output)).toMatchObject({
    configurationRef: 'cfg-1',
    evidence: ['回执1'],
  });
  expect(JSON.stringify(compressed)).not.toContain('expired0');
});

it('同一指令只保留最新相同工作摘要，跨指令、待确认、失败和差异均保留', async () => {
  const { compactObservations } = await import('../observation-history');
  const reply = (callId: string, page = {}, version = 1) => ({
    type: 'function_call_result' as const,
    callId, name: 'execute', status: 'completed' as const,
    output: JSON.stringify({
      work: { drafts: [{ draftRef: 'draft-A', version }] },
      page: { actions: [], ...page },
    }),
  });
  const messages = [
    reply('a'), { type: 'message' as const, role: 'user' as const, content: '继续' },
    reply('b', { pending: true }), reply('c', { errors: ['未完成'] }),
    reply('d', {}, 2), reply('e'), reply('f'),
  ];
  const before = JSON.stringify(messages);
  const compact = compactObservations(messages);
  expect(JSON.stringify(messages)).toBe(before);
  expect(compact.map(m => JSON.stringify(m).includes('draft-A')))
    .toEqual([true, false, true, true, true, false, true]);
});
