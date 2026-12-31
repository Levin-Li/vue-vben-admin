import { afterEach, expect, it, vi } from 'vitest';

import { localCode, readLocalEvents, useLocalAgent } from '../local-agent';

afterEach(() => vi.unstubAllGlobals());
it('合并分片并保留 UTF-8 流式文本', async () => {
  const encoded = new TextEncoder().encode('{"delta":"用户"}\n{"done":true}\n');
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(encoded.slice(0, 11));
      c.enqueue(encoded.slice(11, 15));
      c.enqueue(encoded.slice(15));
      c.close();
    },
  });
  const events: unknown[] = [];
  await readLocalEvents(new Response(stream), (e) => events.push(e));
  expect(events).toEqual([{ delta: '用户' }, { done: true }]);
});
it('当前页面配对后使用所选档位，断开不回退到其他引擎', async () => {
  const local = useLocalAgent();
  const models = [
    {
      id: 'example',
      label: '示例',
      defaultEffort: 'medium',
      efforts: ['medium', 'high'],
      isDefault: true,
    },
  ];
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ version: 1 }))
    .mockResolvedValueOnce(Response.json({ models }))
    .mockResolvedValueOnce(
      new Response('{"delta":"甲"}\n{"delta":"乙"}\n{"done":true}\n'),
    )
    .mockResolvedValueOnce(Response.json({}));
  vi.stubGlobal('fetch', fetcher);
  Object.defineProperty(window, 'isSecureContext', {
    configurable: true,
    value: true,
  });
  await local.connect();
  expect(local.ready.value).toBe(true);
  local.effort.value = 'high';
  const onText = vi.fn();
  expect(
    await local.chat(
      [{ role: 'User', content: '继续' }],
      localCode,
      undefined,
      onText,
    ),
  ).toBe('甲乙');
  expect(onText.mock.calls).toEqual([['甲'], ['甲乙']]);
  const options = fetcher.mock.calls[2]?.[1];
  expect(options.credentials).toBe('omit');
  expect(JSON.parse(options.body)).toMatchObject({
    model: 'example',
    effort: 'high',
  });
  local.disconnect();
  await expect(local.chat([], localCode)).rejects.toThrow('重新连接');
});

const activeModels = [
  {
    id: 'initial',
    isDefault: true,
    efforts: ['medium'],
    defaultEffort: 'medium',
  },
  {
    id: 'selected',
    isDefault: false,
    efforts: ['low', 'high'],
    defaultEffort: 'low',
  },
];
function simulateBridge() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  Object.defineProperty(window, 'isSecureContext', {
    configurable: true,
    value: true,
  });
  const state = {
    online: false,
    paired: false,
    denied: false,
    requests: [] as string[],
  };
  vi.stubGlobal('fetch', async (url: string) => {
    const action = url.split('/').at(-1) ?? '';
    state.requests.push(action);
    if (!state.online) throw new TypeError('offline');
    if (action === 'status')
      return Response.json({ version: 1, paired: state.paired });
    if (action === 'pair') {
      if (state.denied)
        return new Response('{"challenge":"123456"}\n{"error":"pair"}\n');
      state.paired = true;
    }
    if (action === 'disconnect') state.paired = false;
    return Response.json({ models: activeModels });
  });
  return state;
}
afterEach(() => {
  vi.useRealTimers();
  localStorage.removeItem('demo-scope');
});
it('离线选择后自动发现，短暂断线不重复配对，用户断开后不再探测', async () => {
  const state = simulateBridge();
  const local = useLocalAgent(() => 'demo-scope');
  await local.connect();
  expect(local.status.value).toContain('复制连接说明');
  expect(local.status.value).not.toContain('pnpm');
  state.online = true;
  await vi.advanceTimersByTimeAsync(2000);
  expect(local.ready.value).toBe(true);
  local.model.value = 'selected';
  local.effort.value = 'high';
  await vi.advanceTimersByTimeAsync(10_000);
  expect(state.requests).toEqual(['status', 'status', 'pair', 'status']);
  state.online = false;
  await vi.advanceTimersByTimeAsync(10_000);
  expect(local.ready.value).toBe(false);
  state.online = true;
  await vi.advanceTimersByTimeAsync(2000);
  expect(state.requests.at(-1)).toBe('models');
  expect(local.effort.value).toBe('high');
  expect(state.requests.filter((a) => a === 'pair')).toHaveLength(1);
  local.disconnect();
  const count = state.requests.length;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(state.requests.length).toBe(count);
  expect(JSON.parse(localStorage.getItem('demo-scope') ?? 'null')).toEqual({
    model: 'selected',
    effort: 'high',
  });
  const restored = useLocalAgent(() => 'demo-scope');
  await restored.connect();
  expect(restored.model.value).toBe('selected');
  expect(restored.effort.value).toBe('high');
  restored.disconnect();
});
it('失效要求再次确认，拒绝后不反复请求', async () => {
  const state = simulateBridge();
  state.online = true;
  const local = useLocalAgent();
  await local.connect();
  state.paired = false;
  state.denied = true;
  await vi.advanceTimersByTimeAsync(70_000);
  expect(local.automatic.value).toBe(false);
  expect(local.ready.value).toBe(false);
  expect(state.requests).toEqual(['status', 'pair', 'status', 'pair']);
  expect(local.status.value).toContain('未获确认');
});

it('进度按时间追加，离线重试合并，恢复和断开时清理旧错误', async () => {
  const state = simulateBridge();
  const local = useLocalAgent();
  await local.connect();
  await vi.advanceTimersByTimeAsync(6000);
  expect(local.history.value.map((event) => event.error)).toEqual([
    false,
    true,
  ]);
  expect(local.history.value.at(-1)?.count).toBe(3);
  expect(local.history.value.at(-1)?.text).toContain('检查连接');
  state.online = true;
  await vi.advanceTimersByTimeAsync(8000);
  expect(local.ready.value).toBe(true);
  expect(local.history.value.some((event) => event.error)).toBe(false);
  expect(local.history.value.at(-1)?.text).toContain('可用模型');
  expect(local.issues.value).toHaveLength(0);
  local.disconnect();
  expect(local.history.value).toHaveLength(0);
});

it('本人保存的本机型号失效时禁止静默改用默认型号', async () => {
  const bridge = simulateBridge();
  bridge.online = true;
  const local = useLocalAgent(() => 'missing-model');
  localStorage.setItem('missing-model', JSON.stringify({ model: 'removed', effort: 'medium' }));
  await local.connect();
  expect(local.ready.value).toBe(false);
  expect(local.model.value).toBe('removed');
  expect(local.models.value).toHaveLength(2);
  await expect(local.chat([], localCode)).rejects.toThrow('重新连接');
  expect(bridge.requests).not.toContain('chat');
  local.model.value = 'initial';
  expect(local.ready.value).toBe(true);
  local.disconnect();
});

it.each(['http', 'https'])('私网 %s 连接使用原协议、独立配对且禁止重定向', async (scheme) => {
  const local = useLocalAgent();
  const target = scheme + '://192.168.7.10:17653';
  Object.defineProperty(window, 'isSecureContext', {
    configurable: true,
    value: true,
  });
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ version: 1 }))
    .mockResolvedValueOnce(Response.json({ models: activeModels }))
    .mockResolvedValueOnce(Response.json({}));
  vi.stubGlobal('fetch', fetcher);
  await local.switchAddress(target);
  expect(local.ready.value).toBe(true);
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    target + '/status',
    target + '/pair',
  ]);
  expect(fetcher.mock.calls[1]?.[1]).toMatchObject({
    credentials: 'omit',
    redirect: 'error',
  });
  local.disconnect();
});
