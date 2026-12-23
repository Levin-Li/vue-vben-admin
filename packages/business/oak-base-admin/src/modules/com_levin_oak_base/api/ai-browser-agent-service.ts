import type { AgentModelTransport } from '@levin/admin-framework';

import { providerDirectory } from './ai-model-configuration-service';
import { defineAdminAsyncComponent as defineAsyncComponent } from '@levin/admin-framework/framework-commons/shared/async-component';

interface BrowserProviderConfig {
  apiKey: string;
  baseUrl: string;
  defaultModelAlias: string;
  modelAliases: Array<{ alias: string; providerModelId: string }>;
  providerCode: string;
  providerName: string;
  vendor: string;
  timeoutSeconds: number;
}

const PROVIDERS = new Set([
  'qwen',
  'deepseek',
  'glm',
  'kimi',
  'minimax',
  'openai',
]);
const MAX_REQUEST_BYTES = 128_000;
const MAX_RESPONSE_BYTES = 128_000;

// 动态模块下载本身不可取消；等待须受会话取消和总超时约束，迟到的模块不得继续请求。
async function loadBrowserRuntime(signal: AbortSignal) {
  signal.throwIfAborted();
  let onAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    return await Promise.race([
      import('@levin/oak-base-admin/ai-sdk-browser'),
      aborted,
    ]);
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
}

// 配置只在当前调用栈内使用；不写入状态、存储、日志或模型消息。
// 对应现有网页模型配置入口；凭证只在当前调用栈使用。
async function loadConfigs(
  signal?: AbortSignal,
  operation = 'directory',
  configId?: string,
) {
  signal?.throwIfAborted();
  try {
    const configs = await providerDirectory(
      signal,
      operation === 'resolve',
      configId,
    );
    signal?.throwIfAborted();
    if (!Array.isArray(configs)) throw new Error('网页模型响应无效');
    return configs.filter((config) => PROVIDERS.has(config?.vendor));
  } catch {
    throw new Error(
      signal?.aborted ? '当前会话已失效' : '网页模型配置读取失败',
    );
  }
}

// HTTPS 原生请求独立于业务 requestClient，禁止携带系统会话或跟随重定向。
function completionUrl(baseUrl: string) {
  const url = new URL(baseUrl);
  if (
    url.protocol !== 'https:' ||
    (url.port && url.port !== '443') ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (typeof location !== 'undefined' && url.origin === location.origin)
  )
    throw new Error('网页模型端点配置无效');
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/chat/completions`;
  return url.href;
}

export const oakBrowserAgentTransport: AgentModelTransport = {
  configurationComponent: defineAsyncComponent(
    () => import('../components/ai-model-configuration.vue'),
  ),
  async listProviders(signal) {
    const configs = await loadConfigs(signal);
    return configs.map(
      ({ providerCode, providerName, modelAliases, defaultModelAlias }) => ({
        providerCode,
        providerName,
        defaultModelAlias,
        modelAliases: modelAliases.map(({ alias, providerModelId }) => ({
          alias,
          providerModelId,
        })),
      }),
    );
  },
  async chat(messages, providerCode, signal, onText, choice, image, nativeTools) {
    const configs = await loadConfigs(signal, 'resolve', providerCode);
    // “系统默认”只在当前授权目录中选择首项，显式失效的供应商不能自动替换。
    const config = providerCode
      ? configs.find((item) => item.providerCode === providerCode)
      : configs[0];
    if (!config) {
      throw new Error(
        configs.length === 0
          ? '当前范围没有可用的网页模型，请在 AI 助手设置中配置'
          : '所选网页模型在当前范围未启用，请刷新模型列表后重试',
      );
    }
    // 会话标识不是访问凭证。每次请求只使用当前授权目录中准确匹配的实际 ID。
    const model = config.modelAliases.find(
      ({ alias }) =>
        alias === (choice ? choice.alias : config.defaultModelAlias),
    )?.providerModelId;
    if (
      choice &&
      (!model ||
        choice.providerCode !== config.providerCode ||
        choice.modelId !== model ||
        (!providerCode && choice.alias !== config.defaultModelAlias))
    ) {
      throw new Error('所选模型已失效或映射已变化，请刷新并重新选择模型');
    }
    if (!model || !config.apiKey || /[\r\n]/.test(config.apiKey)) {
      throw new Error('网页模型配置不完整');
    }
    return streamChat(
      { ...config, apiKey: config.apiKey },
      model,
      messages,
      signal,
      onText,
      image,
      nativeTools,
    );
  },
};

async function streamChat(
  config: Pick<
    BrowserProviderConfig,
    'apiKey' | 'baseUrl' | 'vendor' | 'timeoutSeconds'
  >,
  model: string,
  messages: Parameters<AgentModelTransport['chat']>[0],
  signal?: AbortSignal,
  onText?: (text: string) => void,
  image?: string,
  nativeTools = false,
) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const seconds = Math.max(1, Math.min(180, config.timeoutSeconds || 60));
  const timeout = setTimeout(onAbort, seconds * 1000);
  try {
    signal?.throwIfAborted();
    const url = completionUrl(config.baseUrl);
    // 仅在合法模型调用时加载包内浏览器产物，目录读取和模块初始化不加载 SDK。
    const { createOpenAICompatible, streamText, wrapLanguageModel, dynamicTool, jsonSchema } =
      await loadBrowserRuntime(controller.signal);
    controller.signal.throwIfAborted();
    // 模型与供应商均显式指定，SDK 只负责协议生成和解析，不启用 Gateway。
    const provider = createOpenAICompatible({
      name: config.vendor,
      baseURL: url.slice(0, -'/chat/completions'.length),
      apiKey: config.apiKey,
      transformRequestBody: (body) => {
        // 供应商只允许使用既有输出上限参数，不接受模型指定任意请求扩展。
        const { max_tokens: maxTokens, ...rest } = body;
        return {
          ...rest,
          stream: true,
          ...(config.vendor === 'deepseek'
            ? { max_tokens: maxTokens, reasoning_effort: 'none' }
            : config.vendor === 'qwen'
              ? { max_tokens: maxTokens }
              : { max_completion_tokens: maxTokens }),
        };
      },
      fetch: async (input, init) => {
        // 即使 SDK 改变调用方式，也只能访问本次配置的唯一端点和 POST 方法。
        if (String(input) !== url || init?.method !== 'POST') {
          throw new Error('网页模型端点不匹配');
        }
        const body = init.body;
        if (
          typeof body !== 'string' ||
          new TextEncoder().encode(body).byteLength > MAX_REQUEST_BYTES
        ) {
          throw new Error('请求超过大小限制');
        }
        controller.signal.throwIfAborted();
        const send = (body: string) => fetch(url, {
          method: 'POST',
          mode: 'cors',
          credentials: 'omit',
          redirect: 'error',
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
          headers: {
            Authorization: `Bearer ${config.apiKey}`,
            'Content-Type': 'application/json',
          },
          body,
          signal: controller.signal,
        });
        let response = await send(body);
        if (nativeTools && !response.redirected && [400, 422].includes(response.status)) {
          // 仅在端点明确拒绝 tools 参数时降级一次，沿用同一超时、地址和请求体限制。
          const reader = response.body?.getReader();
          const chunk = await reader?.read();
          await reader?.cancel().catch(() => undefined);
          if (chunk?.value && /(?:unsupported|not support|not allowed|unknown|unrecognized).{0,80}tools?\b|\btools?\b.{0,80}(?:unsupported|not support|not allowed|unknown|unrecognized)/i.test(new TextDecoder().decode(chunk.value.subarray(0, 2048)))) {
            const plain = JSON.parse(body);
            delete plain.tools;
            delete plain.tool_choice;
            response = await send(JSON.stringify(plain));
          }
        }
        if (!response.ok || response.redirected) {
          await response.body?.cancel().catch(() => undefined);
          throw new Error('网页模型响应无效');
        }
        if (
          Number(response.headers.get('content-length')) > MAX_RESPONSE_BYTES
        ) {
          await response.body?.cancel().catch(() => undefined);
          throw new Error('模型回复超过大小限制');
        }
        // SDK 直接消费响应流；解压后的字节仍须在每个分片上限流。
        if (!response.body) throw new Error('模型未返回有效回复');
        let total = 0;
        const bounded = response.body.pipeThrough(
          new TransformStream({
            transform(chunk, stream) {
              total += chunk.byteLength;
              if (total > MAX_RESPONSE_BYTES)
                throw new Error('模型回复超过大小限制');
              stream.enqueue(chunk);
            },
          }),
          { signal: controller.signal },
        );
        return new Response(bounded, {
          status: response.status,
          headers: response.headers,
        });
      },
    });

    // 局部屏蔽供应商警告正文，避免 SDK 默认日志泄露敏感配置，不改全局日志器。
    const languageModel = wrapLanguageModel({
      model: provider.chatModel(model),
      middleware: {
        specificationVersion: 'v4',
        wrapGenerate: async ({ doGenerate }) => ({
          ...(await doGenerate()),
          warnings: [],
        }),
      },
    });
    // 只收集建议，不提供 execute。授权、参数、确认和执行统一由公共编排层处理。
    const result = streamText({
      ...(nativeTools ? {
        tools: {
          request_skill: dynamicTool({
            description: '只建议本轮目录中一个技能。skill 为完整标识，arguments 为扁平参数对象，不附加说明。',
            inputSchema: jsonSchema({
              type: 'object',
              properties: { skill: { type: 'string' }, arguments: { type: 'object', additionalProperties: true } },
              required: ['skill', 'arguments'],
              additionalProperties: false,
            }),
          }),
        },
      } : {}),
      model: languageModel,
      messages: messages.map(({ content, role }, index) => {
        // 角色只能来自平台会话类型；保留可信系统消息在循环中的原始顺序。
        const normalizedRole = role.toLowerCase();
        if (
          normalizedRole !== 'assistant' &&
          normalizedRole !== 'system' &&
          normalizedRole !== 'user'
        ) {
          throw new Error('消息角色无效');
        }
        if (image && normalizedRole === 'user' && index === messages.length - 1)
          return {
            role: 'user' as const,
            content: [
              { type: 'text' as const, text: content },
              { type: 'image' as const, image },
            ],
          };
        return { content, role: normalizedRole };
      }),
      allowSystemInMessages: true,
      maxOutputTokens: 4096,
      maxRetries: 0,
      onError: () => {
        /* 不记录供应商错误，外层统一脱敏。 */
      },
      abortSignal: controller.signal,
      telemetry: {
        isEnabled: false,
        recordInputs: false,
        recordOutputs: false,
      },
    });
    controller.signal.throwIfAborted();
    let raw = '';
    let visible = '';
    let pending = '';
    for await (const chunk of result.textStream) {
      controller.signal.throwIfAborted();
      raw += chunk;
      if (raw.length > 24_000) throw new Error('模型回复超过大小限制');
      pending += chunk;
      let match = pending.indexOf(config.apiKey);
      while (match !== -1) {
        visible += `${pending.slice(0, match)}[凭证已隐藏]`;
        pending = pending.slice(match + config.apiKey.length);
        match = pending.indexOf(config.apiKey);
      }
      let keep = Math.min(config.apiKey.length - 1, pending.length);
      while (keep > 0 && !config.apiKey.startsWith(pending.slice(-keep)))
        keep--;
      visible += pending.slice(0, pending.length - keep);
      pending = keep ? pending.slice(-keep) : '';
      onText?.(visible);
    }
    const finishReason = await result.finishReason;
    if (finishReason === 'error' || finishReason === 'other') {
      throw new Error('模型流未正常完成');
    }
    if (nativeTools) {
      const calls = await result.toolCalls;
      if (calls.length || finishReason === 'tool-calls') {
        const call = calls[0];
        if (calls.length !== 1 || !call || call.toolName !== 'request_skill' || call.invalid ||
            /skill_call|tool_calls|skill_schema/.test(raw) || finishReason !== 'tool-calls') throw Error('模型调用不唯一或未完整结束');
        const input = call.input as Record<string, unknown>;
        if (!input || Object.keys(input).sort().join(',') !== 'arguments,skill' ||
            typeof input.skill !== 'string' || !input.arguments || Array.isArray(input.arguments) ||
            typeof input.arguments !== 'object') throw Error('技能调用格式无效');
        const proposal = JSON.stringify({ type: 'skill_call', ...input });
        if (proposal.length > 24000 || proposal.includes(config.apiKey)) throw Error('技能参数无效');
        return proposal;
      }
    }
    const answer = (visible + pending).replaceAll(
      config.apiKey,
      '[凭证已隐藏]',
    );
    onText?.(answer);
    if (!answer.trim()) throw new Error('网页模型响应无效');
    return answer.replaceAll(config.apiKey, '[凭证已隐藏]');
  } catch {
    if (signal?.aborted) throw new Error('当前会话已失效');
    if (controller.signal.aborted) throw new Error('网页模型请求超时');
    if (image)
      throw new Error('图片请求失败，请确认所选模型支持图片及当前图片大小。');
    throw new Error('网页模型请求失败，请检查浏览器跨域许可、端点和凭证配置');
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
}
type Connection = Pick<
  BrowserProviderConfig,
  'vendor' | 'baseUrl' | 'timeoutSeconds'
> & { configId?: string; apiKey?: string };

// 仅在本次请求内读取凭据，不向编辑器回填。
async function connection(input: Connection, signal: AbortSignal) {
  if (input.apiKey) return { ...input, apiKey: input.apiKey };
  if (input.configId) {
    const active = (await loadConfigs(signal, 'resolve', input.configId)).find(
      (c) =>
        c.providerCode === input.configId &&
        c.vendor === input.vendor &&
        c.baseUrl === input.baseUrl,
    );
    if (active?.apiKey) return { ...active, apiKey: active.apiKey };
  }
  throw new Error('请先输入当前配置的密钥');
}
export async function configuredModels(input: Connection, signal: AbortSignal) {
  const { fetchModelIds } = await import('./ai-model-catalog');
  const current = await connection(input, signal);
  return fetchModelIds(current.vendor, current.baseUrl, current.apiKey, signal);
}

// 使用真实的流式传输和模拟技能协议，无业务上下文，不分派技能。
export async function checkAgentModel(
  input: Connection,
  model: string,
  signal: AbortSignal,
) {
  const config = await connection(input, signal);
  const answer = await streamChat(
    config,
    model,
    [
      {
        role: 'System',
        content:
          '仅返回一个 JSON 对象。调用模拟技能 demo.echo，格式 {"type":"skill_call","skill":"demo.echo","arguments":{"text":"收到的内容"}}。',
      },
      { role: 'User', content: '请回显 agent-check' },
    ],
    signal,
  );
  const parsed = JSON.parse(answer);
  return (
    parsed?.type === 'skill_call' &&
    parsed.skill === 'demo.echo' &&
    parsed.arguments?.text === 'agent-check'
  );
}
