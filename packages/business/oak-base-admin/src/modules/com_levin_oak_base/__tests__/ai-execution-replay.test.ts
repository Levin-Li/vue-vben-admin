import { afterEach, expect, it, vi } from 'vitest';
import {
  registerAdminAgentModelTransport,
  runAgentTurn,
} from '@levin/admin-framework/framework-commons/app/ai-agent/chat';
import { registerOperationSurface } from '@levin/admin-framework/framework-commons/shared/page-operations';
import type { CostSample } from '@levin/admin-framework/framework-commons/app/ai-agent/turn-cost';
import { oakBrowserAgentTransport } from '../api/ai-browser-agent-service';

// 本地协议回放。只替换供应商目录和 fetch。真实 SDK、传输适配器、页面工具及恢复路径都执行。
vi.mock('../api/ai-model-configuration-service', () => ({
  providerDirectory: async () => [
    {
      vendor: 'deepseek',
      providerCode: 'offline',
      providerName: 'offline',
      baseUrl: 'https://model.invalid/v1',
      apiKey: 'local-test-only',
      defaultModelAlias: 'test',
      modelAliases: [{ alias: 'test', providerModelId: 'local-test' }],
      timeoutSeconds: 10,
    },
  ],
}));
let detach: (() => void) | undefined;
afterEach(() => {
  detach?.();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
type Answer = [string, string] | string | Response;
const observe: Answer = ['observe', '{"offset":0}'];
const valid: Answer = ['structured_input', '{"id":"@设置","items":[{"n":1}]}'];
function fixture(
  answer: (n: number, signal: AbortSignal) => Promise<Answer> | Answer,
) {
  const controller = new AbortController();
  const events: CostSample[] = [];
  const calls: any[] = [];
  const fill = vi.fn();
  const nav = {
    path: '/demo',
    viewKey: '1',
    scope: () => 'local',
    menus: [{ name: '实验台', path: '/demo' }],
    selectSidebar: vi.fn(),
    open: vi.fn(),
    captureSessionGuard: () => async () => {},
  };
  detach = registerOperationSurface(() => ({
    title: '实验台',
    path: '/demo',
    revision: 'v1',
    actions: [
      {
        key: 'edit',
        label: '设置',
        readOnly: true,
        kind: '输入',
        structured: true,
        structuredScope: 'one',
        maxLength: 12000,
        run: fill,
      },
    ],
  }));
  registerAdminAgentModelTransport(oakBrowserAgentTransport);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (!String(url).startsWith('https://model.invalid/'))
      throw Error('禁止外部请求');
    const body = JSON.parse(String(init.body));
    calls.push(body);
    const n = calls.length;
    if (n > 28) throw Error('夹具响应耗尽');
    const reply = await answer(n, init.signal!);
    if (reply instanceof Response) return reply;
    const message =
      typeof reply === 'string'
        ? { role: 'assistant', content: reply }
        : {
            role: 'assistant',
            content: null,
            tool_calls: [
              {
                id: 'c' + n,
                type: 'function',
                function: { name: reply[0], arguments: reply[1] },
              },
            ],
          };
    return Response.json({
      object: 'chat.completion',
      model: 'local-test',
      id: 'r' + n,
      created: 1,
      choices: [
        {
          index: 0,
          finish_reason: typeof reply === 'string' ? 'stop' : 'tool_calls',
          message,
        },
      ],
    });
  });
  const run = () =>
    runAgentTurn(
      [{ role: 'User', content: '在实验台填写设置并核对' }],
      nav.path,
      false,
      'offline',
      () => {},
      controller.signal,
      undefined,
      undefined,
      undefined,
      {
        navigation: () => (controller.signal.aborted ? undefined : nav),
        measure: (e) => events.push(e),
      },
    );
  return { controller, events, calls, fill, run };
}

it.each(['syntax', 'wrapper'])(
  '错误序列 %s 在下一次模型请求前熔断，未派发控件',
  async (mode) => {
    // 只复用历史长度分布，不重建历史正文或假定实际错误类别。
    const t = fixture((n) => {
      if (n === 1) return observe;
      if (n === 22) return valid;
      if (n > 22) return '完成';
      const size = n <= 9 ? 402 : n <= 14 ? 491 : 190;
      const args =
        mode === 'syntax' && n <= 9
          ? '{"id":'.padEnd(size, '!')
          : JSON.stringify({ bad: 'x'.repeat(size - 10) });
      return ['structured_input', args];
    });
    const result = await t.run();
    expect(result.message.content).toContain('未取得新');
    expect(t.calls).toHaveLength(9);
    expect(t.calls.every((c) => !c.stream)).toBe(true);
    expect(t.fill).not.toHaveBeenCalled();
    expect(
      t.events.some((e) => e.kind === 'diagnostic' && e.code === 'no_progress'),
    ).toBe(true);
    expect(t.events.filter((e) => e.kind === 'resume')).toHaveLength(0);
    expect(t.calls[2].messages.at(-1).content).toContain(
      mode === 'syntax' ? 'invalid_json' : 'invalid_arguments',
    );
    expect(JSON.stringify(t.events)).not.toMatch(
      /local-test-only|xxxxxxxx|实验台|设置/,
    );
  },
);

it('重复错误被暂停后仍可纠正，模型收到提示，合法操作只执行一次', async () => {
  const t = fixture((n) =>
    n === 1
      ? observe
      : n < 6
        ? ['structured_input', '{"wrong":true}']
        : n === 6
          ? valid
          : '完成',
  );
  const result = await t.run();
  expect(t.calls[5].messages.at(-1).content).toContain('branch_paused');
  expect(result.message.content).toContain('完成');
  expect(t.fill).toHaveBeenCalledOnce();
});

it('超限请求不出网，新模型会话交接原任务，合法修正仅执行一次', async () => {
  const t = fixture((n) =>
    n === 1
      ? observe
      : n === 2
        ? ['structured_input', JSON.stringify({ bad: 'x'.repeat(121000) })]
        : n === 3
          ? valid
          : '已完成',
  );
  await t.run();
  expect(t.calls.length).toBe(4);
  expect(t.events.filter((e) => e.kind === 'request')).toHaveLength(4);
  expect(t.events.filter((e) => e.kind === 'resume')).toHaveLength(1);
  expect(JSON.stringify(t.calls[2].messages)).toContain(
    '在实验台填写设置并核对',
  );
  expect(JSON.stringify(t.calls[2].messages)).not.toContain('xxxxxxxx');
  expect(t.fill).toHaveBeenCalledOnce();
});
it('传输异常且任务有效时恢复一次；收到用户终止后再无派发', async () => {
  const t = fixture((n, signal) => {
    if (n === 1) return observe;
    if (n === 2) throw Error('local disconnect');
    return new Promise<Answer>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), {
        once: true,
      });
      queueMicrotask(() => t.controller.abort());
    });
  });
  const result = await t.run();
  expect(result.message.content).toContain('停止');
  expect(t.events.filter((e) => e.kind === 'resume')).toHaveLength(1);
  expect(t.calls.length).toBe(3);
  expect(t.fill).not.toHaveBeenCalled();
});

it.each([false, true])(
  'B25 合成长短序列，最后一次修正 %s',
  async (corrected) => {
    // 仅长度和节奏来自历史统计，目标和错误形态为合成数据。
    const payloads = [
      '{"offset": 0}',
      ...[
        'deadbeef-ui18 测量时间',
        '时间选择器',
        'deadbeef-ui19 测量时间',
        '日期选择器',
      ].map((x) => '{"offset": 0, "detail": "' + x + '"}'),
      '{"offset": 0}',
      ...Array(2).fill('{"offset": 0, "detail": "deadbeef-ui20 测量时间"}'),
    ];
    expect(payloads.map((x) => x.length)).toEqual([
      13, 45, 32, 45, 32, 13, 45, 45,
    ]);
    const t = fixture((n) => {
      if (n === 1) return ['observe', '{}'];
      if (n === 9 && corrected) return ['observe', '{"target":"设置"}'];
      if (n <= 9) return ['observe', payloads[n - 2]!];
      if (n === 10) return ['execute', '{"target":"设置","value":{"n":1}}'];
      return '结束';
    });
    await t.run();
    expect(t.fill).toHaveBeenCalledTimes(corrected ? 1 : 0);
    expect(t.calls.length).toBe(corrected ? 11 : 9);
    if (corrected) expect(t.fill.mock.calls[0]?.[0]).toBe('[{"n":1}]');
    const errors = t.calls
      .slice(1)
      .map((r) => JSON.parse(r.messages.at(-1).content))
      .filter((d) => d.error);
    expect(errors).toHaveLength(5);
    expect(
      errors.every((e) => e.executed === false && e.field === 'target'),
    ).toBe(true);
  },
);

const overflow: Answer = [
  'execute',
  JSON.stringify({ bad: 'x'.repeat(121000) }),
];
it('不同真实结果可跨多个会话，重复超限不盲目重开', async () => {
  const t = fixture((n) =>
    n === 1
      ? observe
      : n === 2 || n === 4 || n === 5
        ? overflow
        : n === 3
          ? valid
          : '不应出现',
  );
  const result = await t.run();
  expect(t.calls).toHaveLength(5);
  expect(t.events.filter((e) => e.kind === 'segment')).toHaveLength(2);
  expect(t.fill).toHaveBeenCalledOnce();
  expect(JSON.stringify(t.calls[4].messages)).toContain('cfg-');
  expect(result.message.content).toContain('同一进度');
});
it('供应商明确上下文拒绝可续办，拒绝正文不进上下文', async () => {
  const t = fixture((n) =>
    n === 1
      ? observe
      : n === 2
        ? ['execute', JSON.stringify({ unknown: 'z'.repeat(28000) })]
        : n === 3
          ? observe
          : n === 4
            ? new Response(
                JSON.stringify({
                  error: {
                    code: 'context_length_exceeded',
                    message: 'private-marker',
                  },
                }),
                { status: 400 },
              )
            : n === 5
              ? valid
              : '结束',
  );
  await t.run();
  expect(t.events.filter((e) => e.kind === 'segment')).toHaveLength(1);
  expect(t.fill).toHaveBeenCalledOnce();
  expect(JSON.stringify([t.calls, t.events])).not.toContain('private-marker');
});
it('B27 同一无效输入在新会话仍然被拦截，修正后继续', async () => {
  const bad: Answer = ['execute', '{"target":"设置","value":[{"n":1}]]}'];
  const t = fixture((n) =>
    n === 1
      ? observe
      : n === 5
        ? overflow
        : n <= 6
          ? bad
          : n === 7
            ? valid
            : '结束',
  );
  await t.run();
  expect(
    t.events.some((e) => e.kind === 'diagnostic' && e.code === 'intercepted'),
  ).toBe(true);
  expect(JSON.stringify(t.calls[6].messages)).toContain('branch_paused');
  expect(t.fill).toHaveBeenCalledOnce();
});

it('B27 同长度六次括号错误、包装错误、局部纠正和超限续办', async () => {
  // 使用合成结构，只匹配脱敏长度、位置及重复关系。
  const malformed = (length: number, position: number): Answer => {
    const prefix = '{"target":"设置","value":[{"x":"';
    const suffix = '"}]';
    const raw = (
      prefix +
      'x'.repeat(position - prefix.length - suffix.length) +
      suffix +
      ']}'
    ).padEnd(length);
    expect(raw.length).toBe(length);
    expect(raw[position]).toBe(']');
    return ['execute', raw];
  };
  const first = malformed(1137, 363),
    second = malformed(408, 348);
  const entries: Answer[] = [
    observe,
    first,
    first,
    second,
    ['execute', '{"arguments":{"target":"设置"}}'.padEnd(312)],
    ['execute', '{"target":"设置","value":[{"n":1}]}'.padEnd(249)],
    malformed(1123, 349),
    second,
    second,
    overflow,
    ['execute', '{"target":"设置","value":[{"n":2}]}'],
    '已复核',
  ];
  const t = fixture((n) => entries[n - 1]!);
  await t.run();
  expect(
    t.events.some((e) => e.kind === 'diagnostic' && e.code === 'intercepted'),
  ).toBe(true);
  expect(t.events.filter((e) => e.kind === 'segment')).toHaveLength(1);
  expect(t.fill.mock.calls.map((c) => c[0])).toEqual([
    '[{"n":1}]',
    '[{"n":2}]',
  ]);
  expect(
    t.calls.every(
      (c) => new TextEncoder().encode(JSON.stringify(c)).length <= 128000,
    ),
  ).toBe(true);
  expect(JSON.stringify(t.calls[10].messages)).toContain('未执行');
});
