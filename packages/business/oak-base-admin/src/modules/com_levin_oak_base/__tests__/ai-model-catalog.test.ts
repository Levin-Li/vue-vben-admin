import { afterEach, expect, it, vi } from 'vitest';

import {
  fetchModelIds,
  preferredChatModel,
  suggestedModels,
} from '../api/ai-model-catalog';

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['openai', 'https://api.openai.com/v1'],
  ['qwen', 'https://dashscope.aliyuncs.com/compatible-mode/v1'],
  ['deepseek', 'https://api.deepseek.com'],
  ['kimi', 'https://api.moonshot.cn/v1'],
  ['glm', 'https://open.bigmodel.cn/api/paas/v4'],
  ['minimax', 'https://api.minimax.cn/v1'],
])('获取官方目录且保留本地候选 %s', async (provider, url) => {
  const request = vi.fn(async () =>
    Response.json({
      data: [{ id: 'chat' }, { id: 'chat' }, { id: 42 }, { id: ' ' }],
    }),
  );
  vi.stubGlobal('fetch', request);
  const signal = new AbortController().signal;
  expect(suggestedModels(provider).length).toBeGreaterThan(1);
  expect(await fetchModelIds(provider, url, 'fixture', signal)).toEqual([
    'chat',
  ]);
  expect(request).toHaveBeenCalledWith(
    `${url}/models`,
    expect.objectContaining({
      signal,
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit',
      headers: { Authorization: 'Bearer fixture' },
    }),
  );
});

it('不向自定义地址或其他供应商发送密钥，不透传错误正文', async () => {
  const request = vi.fn(
    async () => new Response('private error', { status: 401 }),
  );
  vi.stubGlobal('fetch', request);
  const signal = new AbortController().signal;
  for (const url of ['https://example.test', 'https://api.deepseek.com']) {
    await expect(
      fetchModelIds('openai', url, 'fixture', signal),
    ).rejects.toThrow();
  }
  expect(request).not.toHaveBeenCalled();
  await expect(
    fetchModelIds('openai', 'https://api.openai.com/v1', 'fixture', signal),
  ).rejects.toThrow('模型目录不可用');
});

it.each([
  ['openai', ['gpt-5.9', 'gpt-5.10', 'gpt-image-9', 'gpt-8-codex'], 'gpt-5.10'],
  ['deepseek', ['deepseek-v4-pro', 'deepseek-flash'], 'deepseek-flash'],
  ['deepseek', ['deepseek-v5-pro', 'deepseek-flash'], 'deepseek-v5-pro'],
  ['kimi', ['kimi-k3', 'kimi-k3.1-pro'], 'kimi-k3.1-pro'],
  ['glm', ['glm-5.3-flash', 'glm-5.4', 'glm-image'], 'glm-5.4'],
  ['minimax', ['MiniMax-M4-Highspeed', 'MiniMax-M4'], 'MiniMax-M4'],
  ['openai', ['embedding', 'gpt-image-2'], undefined],
] as const)(
  '比较 %s 兼容聊天版本，不依赖返回顺序',
  (provider, ids, expected) => {
    expect(preferredChatModel(provider, [...ids])).toBe(expected);
    expect(preferredChatModel(provider, [...ids].toReversed())).toBe(expected);
  },
);
