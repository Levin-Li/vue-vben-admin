import process from 'node:process';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  checkAgentModel,
  oakBrowserAgentTransport,
} from '../api/ai-browser-agent-service';

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../api/ai-model-configuration-service', () => ({
  providerDirectory: mocks.get,
  syncHistory: vi.fn(),
}));
const config = {
  vendor: 'deepseek',
  providerCode: 'deepseek',
  providerName: 'DeepSeek',
  baseUrl: 'https://api.deepseek.com/v1/',
  apiKey: 'browser-test-key',
  defaultModelAlias: 'default',
  modelAliases: [{ alias: 'default', providerModelId: 'deepseek-flash' }],
  // 常规协议断言给 SDK 冷初始化留余量；超时用例显式使用一秒假时钟。
  timeoutSeconds: 5,
};
const messages = [
  { role: 'System', content: '系统提示' },
  { role: 'User', content: '你好' },
];
// 使用真实 Chat Completions 协议夹具，SDK 不做替身，验证实际序列化与解析。
function completionResponse(content = '测试回复') {
  const event = {
    id: 'chat-test',
    object: 'chat.completion.chunk',
    created: 1_700_000_000,
    model: 'deepseek-flash',
    choices: [
      {
        index: 0,
        delta: { role: 'assistant', content },
        finish_reason: 'stop',
      },
    ],
    usage: { prompt_tokens: 2, completion_tokens: 3, total_tokens: 5 },
  };
  return new Response(`data: ${JSON.stringify(event)}\n\ndata: [DONE]\n\n`, {
    headers: { 'Content-Type': 'text/event-stream' },
  });
}
const directory = <T>(providers: T[]) => providers;
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  mocks.get.mockReset().mockResolvedValue(directory([structuredClone(config)]));
  fetchMock = vi.fn().mockImplementation(async () => completionResponse());
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
describe('网页 Agent 直连模型', () => {
  it('逐段输出并隐藏跨分片的网页凭证', async () => {
    const event = (content: string, finish: null | string = null) =>
      `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: 'test', choices: [{ index: 0, delta: { content }, finish_reason: finish }] })}\n\n`;
    fetchMock.mockResolvedValue(
      new Response(
        `${
          event('你好 browser-') + event('test-key') + event('完成', 'stop')
        }data: [DONE]\n\n`,
        { headers: { 'Content-Type': 'text/event-stream' } },
      ),
    );
    const observed: string[] = [];
    const result = await oakBrowserAgentTransport.chat(
      messages,
      'deepseek',
      undefined,
      (value) => observed.push(value),
    );
    expect(observed.length).toBeGreaterThan(1);
    expect(observed[0]).toContain('你好');
    expect(observed.join('')).not.toContain(config.apiKey);
    expect(result).toBe('你好 [凭证已隐藏]完成');
  });
  it('系统默认选用当前范围首项并保留对应供应商参数', async () => {
    expect(await oakBrowserAgentTransport.chat(messages, '')).toBe('测试回复');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://api.deepseek.com/v1/chat/completions',
    );
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body || '{}')).toMatchObject(
      {
        model: 'deepseek-flash',
        max_tokens: 4096,
        reasoning_effort: 'none',
      },
    );
  });
  it('没有网页配置时说明配置入口且不请求供应商', async () => {
    mocks.get.mockResolvedValue(directory([]));
    await expect(oakBrowserAgentTransport.chat(messages, '')).rejects.toThrow(
      'AI 助手设置',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('所选供应商失效时拒绝且不回退其他已配置供应商', async () => {
    await expect(
      oakBrowserAgentTransport.chat(messages, 'openai'),
    ).rejects.toThrow('请刷新模型列表');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('模型直接请求供应商并隔离业务身份和敏感配置事件', async () => {
    expect(await oakBrowserAgentTransport.chat(messages, 'deepseek')).toBe(
      '测试回复',
    );
    expect(mocks.get).toHaveBeenCalledWith(undefined, true, 'deepseek');
    expect(mocks.get).toHaveBeenCalledTimes(1);
    const [url, request] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://api.deepseek.com/v1/chat/completions');
    expect(request).toMatchObject({
      credentials: 'omit',
      redirect: 'error',
      mode: 'cors',
      referrerPolicy: 'no-referrer',
    });
    expect(request.headers).toEqual({
      Authorization: 'Bearer browser-test-key',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(request.body)).toEqual({
      model: 'deepseek-flash',
      messages: [
        { role: 'system', content: '系统提示' },
        { role: 'user', content: '你好' },
      ],
      stream: true,
      max_tokens: 4096,
      reasoning_effort: 'none',
    });
    expect(request.body).not.toContain(config.apiKey);
  });
  it('目录不含凭证且逐次读取配置并排除 Claude Code', async () => {
    mocks.get.mockResolvedValue(
      directory([
        config,
        { ...config, vendor: 'claude-code', providerCode: 'claude-code' },
      ]),
    );
    expect(await oakBrowserAgentTransport.listProviders()).toEqual([
      {
        providerCode: 'deepseek',
        providerName: 'DeepSeek',
        defaultModelAlias: 'default',
        modelAliases: config.modelAliases,
      },
    ]);
    await oakBrowserAgentTransport.chat(messages, 'deepseek');
    expect(mocks.get).toHaveBeenCalledTimes(2);
    await expect(
      oakBrowserAgentTransport.chat(messages, 'claude-code'),
    ).rejects.toThrow('未启用');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it.each(['openai', 'glm', 'kimi', 'minimax'])(
    '兼容 %s 模型协议',
    async (providerCode) => {
      mocks.get.mockResolvedValue(
        directory([{ ...config, vendor: providerCode, providerCode }]),
      );
      await oakBrowserAgentTransport.chat(messages, providerCode);
      expect(
        JSON.parse(fetchMock.mock.calls[0]?.[1].body || '{}'),
      ).toMatchObject({
        max_completion_tokens: 4096,
      });
    },
  );
  it.each([
    'http://api.example.com',
    'https://user:pass@api.example.com',
    'https://api.example.com?token=secret',
    'https://api.example.com#secret',
    'https://api.example.com:8443',
  ])('拒绝危险端点 %s 且无后端兜底', async (baseUrl) => {
    mocks.get.mockResolvedValue(directory([{ ...config, baseUrl }]));
    await expect(
      oakBrowserAgentTransport.chat(messages, 'deepseek'),
    ).rejects.toThrow('网页模型请求失败');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.get).toHaveBeenCalledTimes(1);
  });
  it('供应商 HTTP、网络和解析错误不显示供应商内容或凭证', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(config.apiKey, { status: 401 }),
    );
    await expect(
      oakBrowserAgentTransport.chat(messages, 'deepseek'),
    ).rejects.toThrow(/^网页模型请求失败/);
    fetchMock.mockRejectedValueOnce(new Error(config.apiKey));
    await expect(
      oakBrowserAgentTransport.chat(messages, 'deepseek'),
    ).rejects.toThrow(/^网页模型请求失败/);
    fetchMock.mockResolvedValueOnce(new Response(config.apiKey));
    await expect(
      oakBrowserAgentTransport.chat(messages, 'deepseek'),
    ).rejects.toThrow(/^网页模型请求失败/);
  });
  it('超时和范围失效均取消供应商请求', async () => {
    mocks.get.mockResolvedValue(
      directory([{ ...structuredClone(config), timeoutSeconds: 1 }]),
    );
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init.signal.addEventListener('abort', () =>
            reject(new Error('aborted')),
          ),
        ),
    );
    const timeoutCall = expect(
      oakBrowserAgentTransport.chat(messages, 'deepseek'),
    ).rejects.toThrow('超时');
    await vi.advanceTimersByTimeAsync(1001);
    await timeoutCall;
    const controller = new AbortController();
    const cancelCall = expect(
      oakBrowserAgentTransport.chat(messages, 'deepseek', controller.signal),
    ).rejects.toThrow('会话已失效');
    await vi.advanceTimersByTimeAsync(1);
    controller.abort();
    await cancelCall;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mocks.get.mock.calls.every(([, resolve]) => resolve)).toBe(true);
  });
  it('配置读取期间范围失效不会发送旧凭证', async () => {
    const controller = new AbortController();
    mocks.get.mockImplementation(async () => {
      controller.abort();
      return directory([config]);
    });
    await expect(
      oakBrowserAgentTransport.chat(messages, 'deepseek', controller.signal),
    ).rejects.toThrow('会话已失效');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('限制请求与解压后的回复字节', async () => {
    await expect(
      oakBrowserAgentTransport.chat(
        [{ role: 'User', content: '中'.repeat(50_000) }],
        'deepseek',
      ),
    ).rejects.toThrow('网页模型请求失败');
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValue(new Response('中'.repeat(50_000)));
    await expect(
      oakBrowserAgentTransport.chat(messages, 'deepseek'),
    ).rejects.toThrow('网页模型请求失败');
  });
  it.each([401, 429, 500])(
    'hTTP %s 失败只调用一次，不自动重试或回退',
    async (status) => {
      fetchMock.mockResolvedValue(new Response(config.apiKey, { status }));
      await expect(
        oakBrowserAgentTransport.chat(messages, 'deepseek'),
      ).rejects.toThrow('网页模型请求失败');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(mocks.get).toHaveBeenCalledTimes(1);
    },
  );
  it('模型回显凭证会脱敏，SDK 不输出原始警告或响应日志', async () => {
    const warning = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    const logging = vi
      .spyOn(console, 'log')
      .mockImplementation(() => undefined);
    const emitting = vi
      .spyOn(process, 'emitWarning')
      .mockImplementation(() => undefined);
    try {
      fetchMock.mockResolvedValue(completionResponse(`回复 ${config.apiKey}`));
      await expect(
        oakBrowserAgentTransport.chat(messages, 'deepseek'),
      ).resolves.toBe('回复 [凭证已隐藏]');
      expect(warning).not.toHaveBeenCalled();
      expect(logging).not.toHaveBeenCalled();
      expect(emitting).not.toHaveBeenCalled();
    } finally {
      warning.mockRestore();
      logging.mockRestore();
      emitting.mockRestore();
    }
  });
  it.each([
    { choices: 'invalid' },
    { choices: [] },
    { choices: [{ message: { content: 123 } }] },
  ])('由实际 SDK 拒绝畸形响应 %j', async (payload) => {
    fetchMock.mockResolvedValue(Response.json(payload));
    await expect(
      oakBrowserAgentTransport.chat(messages, 'deepseek'),
    ).rejects.toThrow('网页模型请求失败');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('拒绝空回复和重定向响应，不向其它地址发出请求', async () => {
    fetchMock.mockResolvedValueOnce(completionResponse(' '));
    await expect(
      oakBrowserAgentTransport.chat(messages, 'deepseek'),
    ).rejects.toThrow('网页模型请求失败');
    const redirected = completionResponse();
    Object.defineProperty(redirected, 'redirected', { value: true });
    fetchMock.mockResolvedValueOnce(redirected);
    await expect(
      oakBrowserAgentTransport.chat(messages, 'deepseek'),
    ).rejects.toThrow('网页模型请求失败');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      fetchMock.mock.calls.every(
        ([url]) => url === 'https://api.deepseek.com/v1/chat/completions',
      ),
    ).toBe(true);
  });
  it('响应声明过大时取消读取，禁止继续由 SDK 解析', async () => {
    const cancelled = vi.fn();
    fetchMock.mockResolvedValue(
      new Response(new ReadableStream({ cancel: cancelled }), {
        headers: { 'Content-Length': '128001' },
      }),
    );
    await expect(
      oakBrowserAgentTransport.chat(messages, 'deepseek'),
    ).rejects.toThrow('网页模型请求失败');
    expect(cancelled).toHaveBeenCalledOnce();
  });
  it('响应头已到达但正文停滞时仍然超时并取消流读取', async () => {
    mocks.get.mockResolvedValue(
      directory([{ ...structuredClone(config), timeoutSeconds: 1 }]),
    );
    vi.useFakeTimers();
    const cancelled = vi.fn();
    fetchMock.mockResolvedValue(
      new Response(new ReadableStream({ cancel: cancelled })),
    );
    const call = expect(
      oakBrowserAgentTransport.chat(messages, 'deepseek'),
    ).rejects.toThrow('超时');
    await vi.advanceTimersByTimeAsync(1001);
    await call;
    expect(cancelled).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});

it('只按当前供应商的已选别名发送，映射变化后拒绝回退', async () => {
  const choice = {
    providerCode: 'deepseek',
    alias: '推理',
    modelId: 'reason-model',
  };
  const provider = {
    ...config,
    modelAliases: [
      ...config.modelAliases,
      { alias: choice.alias, providerModelId: choice.modelId },
    ],
  };
  mocks.get.mockResolvedValue(directory([provider]));
  await oakBrowserAgentTransport.chat(
    messages,
    'deepseek',
    undefined,
    undefined,
    choice,
  );
  expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body).model).toBe(
    'reason-model',
  );
  mocks.get.mockResolvedValue(
    directory([
      {
        ...provider,
        modelAliases: [
          ...config.modelAliases,
          { alias: choice.alias, providerModelId: 'other-model' },
        ],
      },
    ]),
  );
  await expect(
    oakBrowserAgentTransport.chat(
      messages,
      'deepseek',
      undefined,
      undefined,
      choice,
    ),
  ).rejects.toThrow('重新选择');
  await expect(
    oakBrowserAgentTransport.chat(messages, 'deepseek', undefined, undefined, {
      ...choice,
      alias: '未授权',
    }),
  ).rejects.toThrow('重新选择');
  await expect(
    oakBrowserAgentTransport.chat(messages, 'deepseek', undefined, undefined, {
      ...choice,
      providerCode: 'openai',
    }),
  ).rejects.toThrow('重新选择');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('指定账号仅解析该账号且兼容性检测不调用业务技能', async () => {
  const configId = 'web-00000000-0000-0000-0000-000000000001';
  mocks.get.mockResolvedValue(
    directory([
      {
        ...config,
        providerCode: configId,
        baseUrl: 'https://api.deepseek.com',
      },
    ]),
  );
  const content = 'agent-check';
  const chunk = {
    id: 'x',
    object: 'chat.completion.chunk',
    created: 1,
    model: 'test',
    choices: [{ index: 0, delta: { content }, finish_reason: 'stop' }],
  };
  fetchMock.mockResolvedValue(
    new Response('data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n\n', {
      headers: { 'Content-Type': 'text/event-stream' },
    }),
  );
  const ok = await checkAgentModel(
    {
      configId,
      vendor: 'deepseek',
      baseUrl: 'https://api.deepseek.com',
      timeoutSeconds: 30,
    },
    'test',
    new AbortController().signal,
  );
  expect(ok).toBe(true);
  expect(mocks.get).toHaveBeenCalledWith(expect.anything(), true, configId);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('网页模型仅在当前用户消息附带图片，不提供会话历史上传', async () => {
  const image =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aT5sAAAAASUVORK5CYII=';
  expect(oakBrowserAgentTransport.history).toBeUndefined();
  await oakBrowserAgentTransport.chat(
    messages,
    '',
    undefined,
    undefined,
    undefined,
    image,
  );
  const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
  expect(body.messages.at(-1).content).toContainEqual(
    expect.objectContaining({
      type: 'image_url',
      image_url: expect.objectContaining({ url: image }),
    }),
  );
});

it('千问使用百炼兼容端点流式调用并通过技能检测', async () => {
  const baseUrl = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
  const input = {
    ...config,
    vendor: 'qwen',
    providerCode: 'qwen',
    baseUrl,
    modelAliases: [{ alias: 'default', providerModelId: 'qwen-plus' }],
  };
  mocks.get.mockResolvedValue([input]);
  expect(await oakBrowserAgentTransport.chat(messages, 'qwen')).toBe(
    '测试回复',
  );
  const [url, init] = fetchMock.mock.calls[0]!;
  expect(url).toBe(baseUrl + '/chat/completions');
  expect(JSON.parse(init.body)).toMatchObject({
    model: 'qwen-plus',
    stream: true,
    max_tokens: 4096,
  });
  expect(new Headers(init.headers).get('Authorization')).toBe(
    'Bearer ' + input.apiKey,
  );
  fetchMock.mockResolvedValueOnce(completionResponse('agent-check'));
  expect(
    await checkAgentModel(input, 'qwen-plus', new AbortController().signal),
  ).toBe(true);
});

it('原生客户端仅使用所选端点，不向 SDK 暴露实际密钥或重试失败请求', async () => {
  mocks.get.mockResolvedValue(directory([config]));
  const connection = await oakBrowserAgentTransport.connect!('deepseek');
  expect(connection.client.apiKey).not.toBe(config.apiKey);
  fetchMock.mockResolvedValue(new Response('rejected', { status: 401 }));
  await expect(
    connection.client.chat.completions.create({
      model: connection.model,
      messages: [{ role: 'user', content: '测试' }],
    }),
  ).rejects.toThrow();
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(fetchMock.mock.calls[0]![1].credentials).toBe('omit');
});

it('流式统计在消费结束后记录完整响应时长与实际 usage，不在响应头提前结算',async()=>{
 let source!:ReadableStreamDefaultController<Uint8Array>;
 const encoder=new TextEncoder();
 const event=(value:object)=>encoder.encode('data: '+JSON.stringify(value)+'\r\n\r\n');
 fetchMock.mockResolvedValue(new Response(new ReadableStream<Uint8Array>({
  start(controller){source=controller;controller.enqueue(event({id:'s',object:'chat.completion.chunk',created:1,model:'test',choices:[{index:0,delta:{content:'开始'},finish_reason:null}]}));}
 }),{headers:{'Content-Type':'text/event-stream'}}));
 const measure=vi.fn();
 const connection=await oakBrowserAgentTransport.connect!('deepseek',undefined,undefined,measure);
 const stream=await connection.client.chat.completions.create({model:'test',messages:[{role:'user',content:'hello'}],stream:true});
 const iterator=stream[Symbol.asyncIterator]();
 await iterator.next();expect(measure).not.toHaveBeenCalled();
 source.enqueue(event({id:'s',object:'chat.completion.chunk',created:1,model:'test',choices:[],usage:{prompt_tokens:2,completion_tokens:3,prompt_cache_hit_tokens:1,total_tokens:5}}));
 source.enqueue(encoder.encode('data: [DONE]\n\n'));source.close();
 while(!(await iterator.next()).done){}
 expect(measure).toHaveBeenCalledTimes(1);
 expect(measure.mock.calls[0]?.[0]).toMatchObject({kind:'request',failed:false,usage:{input:2,output:3,hit:1}});
 expect(measure.mock.calls[0]?.[0].received).toBeGreaterThan(0);
});
it('非流式使用供应商实际用量，失败请求只记一次且不估算 Token',async()=>{
 const measure=vi.fn();
 fetchMock.mockResolvedValue(new Response(JSON.stringify({id:'n',object:'chat.completion',created:1,model:'test',choices:[{index:0,message:{role:'assistant',content:'完成'},finish_reason:'stop'}],usage:{prompt_tokens:7,completion_tokens:2,total_tokens:9}}),{headers:{'Content-Type':'application/json'}}));
 const connection=await oakBrowserAgentTransport.connect!('deepseek',undefined,undefined,measure);
 await connection.client.chat.completions.create({model:'test',messages:[{role:'user',content:'hello'}],stream:false});
 expect(measure.mock.calls[0]?.[0]).toMatchObject({kind:'request',failed:false,usage:{input:7,output:2}});
 fetchMock.mockResolvedValue(new Response('unavailable',{status:402}));
 await expect(connection.client.chat.completions.create({model:'test',messages:[{role:'user',content:'hello'}],stream:false})).rejects.toThrow();
 expect(measure).toHaveBeenCalledTimes(2);
 expect(measure.mock.calls[1]?.[0]).toMatchObject({kind:'request',failed:true});
 expect(measure.mock.calls[1]?.[0].usage).toBeUndefined();
});

describe('本地协议回放：最终请求大小与工具配对', () => {
  const make = (text: string, repetitions: number) => {
    const history: any[] = [
      { role: 'user', content: '原始目标，敏感样本不进诊断' },
    ];
    for (let index = 0; index < repetitions; index++) {
      const id = 'sample_' + index;
      history.push(
        {
          role: 'assistant',
          content: null,
          tool_calls: [
            {
              type: 'function',
              id,
              function: {
                name: 'structured_input',
                arguments: JSON.stringify({
                  id: '@设置',
                  items: [{ level: index }],
                }),
              },
            },
          ],
        },
        { role: 'tool', tool_call_id: id, content: text },
      );
    }
    return { model: 'test', messages: history, stream: false as const };
  };
  const completion = () =>
    Response.json({
      id: 'ok',
      object: 'chat.completion',
      model: 'test',
      created: 1,
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: '完成' },
          finish_reason: 'stop',
        },
      ],
    });

  it('调用参数、用户要求和最新失败不变，重复回执可在 HTTP 前压缩，统计按最终 UTF-8 字节', async () => {
    const measure = vi.fn();
    const request = make('未执行，输入参数不合法。'.repeat(700), 6);
    const before = JSON.stringify(request);
    const connection = await oakBrowserAgentTransport.connect!(
      'deepseek',
      undefined,
      undefined,
      measure,
    );
    fetchMock.mockResolvedValueOnce(completion());
    await connection.client.chat.completions.create(request);
    expect(fetchMock).toHaveBeenCalledOnce();
    const data = fetchMock.mock.calls[0]![1].body;
    const sent = JSON.parse(data);
    expect(JSON.stringify(request)).toBe(before);
    expect(
      sent.messages.map(
        (item: any) => item.tool_calls ?? item.tool_call_id ?? item.content,
      ),
    ).toEqual(
      request.messages.map(
        (item) => item.tool_calls ?? item.tool_call_id ?? item.content,
      ),
    );
    expect(sent.messages.at(-1)).toEqual(request.messages.at(-1));
    const bytes = new TextEncoder().encode(data).byteLength;
    expect(bytes).toBeLessThanOrEqual(128000);
    expect(measure).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'diagnostic',
        stage: 'budget',
        code: 'compressed',
        afterBytes: bytes,
      }),
    );
    expect(measure).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'request', bytes }),
    );
    expect(JSON.stringify(measure.mock.calls)).not.toContain('敏感样本');
  });

  it('无法安全缩减的超限请求在发送前终止，SDK 错误链保留明确原因，不计为供应商请求', async () => {
    const measure = vi.fn();
    const connection = await oakBrowserAgentTransport.connect!(
      'deepseek',
      undefined,
      undefined,
      measure,
    );
    const error = await connection.client.chat.completions
      .create(make('证'.repeat(43000), 1))
      .catch((e: unknown) => e);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(error).toMatchObject({ cause: { code: 'AGENT_REQUEST_BUDGET' } });
    expect(
      measure.mock.calls.map(([event]) => [event.kind, event.code]),
    ).toEqual([['diagnostic', 'over_limit']]);
  });
});

it('HTTP 拒绝与响应超限区分原因，保留安全状态而不传递正文', async () => {
  const connection = await oakBrowserAgentTransport.connect!('deepseek');
  const ask = () =>
    connection.client.chat.completions
      .create({ model: 'test', messages: [{ role: 'user', content: 'hello' }] })
      .catch((e: unknown) => e);
  fetchMock.mockResolvedValueOnce(
    new Response('错误正文不可披露', { status: 403 }),
  );
  const error = await ask();
  expect(error).toMatchObject({ cause: { status: 403 } });
  expect(JSON.stringify(error)).not.toContain('错误正文');
  fetchMock.mockResolvedValueOnce(
    new Response('', { headers: { 'Content-Length': '128001' } }),
  );
  expect(await ask()).toMatchObject({
    cause: { code: 'AGENT_RESPONSE_BUDGET' },
  });
  fetchMock.mockResolvedValueOnce(new Response('x'.repeat(128001)));
  expect(await ask()).toMatchObject({
    cause: { code: 'AGENT_RESPONSE_BUDGET' },
  });
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it('流式解压后超限即停，SDK 能区分回复上限和可恢复传输故障', async () => {
  const measure = vi.fn();
  const connection = await oakBrowserAgentTransport.connect!(
    'deepseek',
    undefined,
    undefined,
    measure,
  );
  fetchMock.mockResolvedValueOnce(
    new Response('x'.repeat(128001), {
      headers: { 'Content-Type': 'text/event-stream' },
    }),
  );
  const stream = await connection.client.chat.completions.create({
    model: 'test',
    messages: [{ role: 'user', content: 'hello' }],
    stream: true,
  });
  await expect(stream[Symbol.asyncIterator]().next()).rejects.toMatchObject({
    code: 'AGENT_RESPONSE_BUDGET',
  });
  expect(
    measure.mock.calls.map(([sample]) => [sample.kind, sample.failed]),
  ).toEqual([['request', true]]);
});
