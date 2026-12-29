import {
  prepareModelRequest,
  type RequestWindow,
} from '@levin/admin-framework/framework-commons/app/ai-agent/request-budget';
import { readUsage } from '@levin/admin-framework/framework-commons/app/ai-agent/turn-cost';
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
const MAX_RESPONSE_BYTES = 128_000;
function responseBudgetError() {
  return Object.assign(new Error('模型回复超过大小限制'), {
    code: 'AGENT_RESPONSE_BUDGET',
  });
}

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

  async connect(providerCode, signal, choice, measure) {
    const { config, model } = await selectedModel(providerCode, signal, choice);
    const requestWindow: RequestWindow = {};
    const client = await browserClient(
      config,
      signal ?? new AbortController().signal,
      measure,
      requestWindow,
    );
    return {
      requestWindow,
      client,
      model,
      compactToolReplies: config.vendor === 'deepseek',
      // 仅显示已排除跨分片凭据前缀的文本，SDK 的工具参数也不能带回凭据。
      redact: (value, complete = true) => {
        let safe = value.replaceAll(config.apiKey, '[凭证已隐藏]');
        if (!complete) {
          let keep = Math.min(config.apiKey.length - 1, safe.length);
          while (keep && !config.apiKey.startsWith(safe.slice(-keep))) keep--;
          if (keep) safe = safe.slice(0, -keep);
        }
        return safe;
      },
      settings:
        config.vendor === 'deepseek' ? { thinking: { type: 'disabled' } } : {},
    };
  },
  async chat(messages, providerCode, signal, onText, choice, image) {
    const { config, model } = await selectedModel(providerCode, signal, choice);
    return streamChat(config, model, messages, signal, onText, image);
  },
};
async function selectedModel(
  providerCode: string,
  signal?: AbortSignal,
  choice?: Parameters<AgentModelTransport['chat']>[4],
) {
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
    ({ alias }) => alias === (choice ? choice.alias : config.defaultModelAlias),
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

  return { config: { ...config, apiKey: config.apiKey }, model };
}

type Endpoint = Pick<
  BrowserProviderConfig,
  'apiKey' | 'baseUrl' | 'vendor' | 'timeoutSeconds'
>;
// 只从有界的错误响应识别明确的上下文错误，不把供应商正文带入异常、诊断或新会话。
async function rejectedContext(response: Response, signal: AbortSignal) {
  const reader = response.body!.getReader();
  let bytes = 0,
    text = '';
  const decoder = new TextDecoder();
  try {
    for (;;) {
      signal.throwIfAborted();
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 8192) return false;
      text += decoder.decode(chunk.value, { stream: true });
    }
    const error = JSON.parse(text + decoder.decode())?.error;
    if (!error || typeof error !== 'object') return false;
    return (
      [
        'context_length_exceeded',
        'context_window_exceeded',
        'prompt_too_long',
        'input_length_exceeded',
      ].includes(error.code) ||
      error.type === 'context_length_exceeded' ||
      (typeof error.message === 'string' &&
        /maximum context length|exceeds (?:the )?(?:model.s )?context window|上下文长度超限/i.test(
          error.message,
        ))
    );
  } catch {
    signal.throwIfAborted();
    return false;
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

async function browserClient(
  config: Endpoint,
  signal: AbortSignal,
  measure?: Parameters<NonNullable<AgentModelTransport['connect']>>[3],
  requestWindow?: RequestWindow,
) {
  const url = completionUrl(config.baseUrl);
  const { OpenAI } = await loadBrowserRuntime(signal);
  signal.throwIfAborted();
  const timeout =
    Math.min(180, Math.max(1, config.timeoutSeconds || 60)) * 1000;
  return new OpenAI({
    baseURL: url.slice(0, -'/chat/completions'.length),
    apiKey: 'browser-transport',
    dangerouslyAllowBrowser: true,
    maxRetries: 0,
    logLevel: 'off',
    timeout,
    fetch: async (input, init) => {
      const requestSignal = AbortSignal.any([
        signal,
        AbortSignal.timeout(timeout),
        ...(init?.signal ? [init.signal] : []),
      ]);
      // 即使 SDK 改变调用方式，也只能访问本次配置的唯一端点和 POST 方法。
      if (String(input) !== url || init?.method !== 'POST') {
        throw new Error('网页模型端点不匹配');
      }
      if (typeof init.body !== 'string')
        throw new Error('网页模型请求格式无效');
      const { body, bytes, streaming } = prepareModelRequest(
        init.body,
        requestSignal,
        measure,
        requestWindow,
      );
      const send = () => {
        requestSignal.throwIfAborted();
        return fetch(url, {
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
          signal: requestSignal,
        });
      };
      const started = performance.now();
      let total = 0,
        reported = false;
      let streamedUsage: ReturnType<typeof readUsage>;
      const decoder = new TextDecoder();
      let pending = '';
      const done = (failed: boolean, usage?: unknown) => {
        if (reported) return;
        reported = true;
        const actual = readUsage(usage) ?? streamedUsage;
        if (requestWindow && actual) {
          requestWindow.inputTokens = actual.input;
          requestWindow.outputTokens = actual.output;
        }
        measure?.({
          kind: 'request',
          ms: Math.round(performance.now() - started),
          bytes,
          received: total,
          failed,
          usage: readUsage(usage) ?? streamedUsage,
        });
      };
      try {
        const response = await send();
        if (
          !response.redirected &&
          [400, 413, 422].includes(response.status) &&
          response.body
        ) {
          if (await rejectedContext(response, requestSignal))
            throw Object.assign(Error('模型上下文超限'), {
              code: 'AGENT_CONTEXT_WINDOW',
              status: response.status,
            });
          throw Object.assign(Error('网页模型响应无效'), {
            status: response.status,
          });
        }
        if (!response.ok || response.redirected) {
          await response.body?.cancel().catch(() => undefined);
          throw Object.assign(new Error('网页模型响应无效'), {
            status: response.status,
          });
        }
        if (
          Number(response.headers.get('content-length')) > MAX_RESPONSE_BYTES
        ) {
          await response.body?.cancel().catch(() => undefined);
          throw responseBudgetError();
        }
        // SDK 直接消费响应流；解压后的字节仍须在每个分片上限流。
        if (!response.body) throw new Error('模型未返回有效回复');
        const bounded = response.body.pipeThrough(
          new TransformStream({
            transform(chunk, stream) {
              total += chunk.byteLength;
              if (total > MAX_RESPONSE_BYTES) throw responseBudgetError();
              if (measure && streaming) {
                pending += decoder.decode(chunk, { stream: true });
                pending = pending.replace(/\r\n/g, '\n');
                let end: number;
                while ((end = pending.indexOf('\n\n')) >= 0) {
                  const event = pending.slice(0, end);
                  pending = pending.slice(end + 2);
                  const data = event
                    .split(/\r?\n/)
                    .filter((line) => line.startsWith('data:'))
                    .map((line) => line.slice(5).trim())
                    .join('\n');
                  if (data === '[DONE]') {
                    done(false);
                    continue;
                  }
                  try {
                    const value = JSON.parse(data);
                    const usage = readUsage(value.usage);
                    if (usage) streamedUsage = usage;
                  } catch {}
                }
              }
              stream.enqueue(chunk);
            },
          }),
          { signal: requestSignal },
        );
        // 非流式正文只有一个读取者。直接消费限流后的字节，避免 clone 或
        // Response.json() 把超限错误包装为没有原因代码的 EncodingError。
        if (!streaming) {
          const reader = bounded.getReader();
          const chunks: Uint8Array[] = [];
          try {
            for (;;) {
              const part = await reader.read();
              if (part.done) break;
              chunks.push(part.value);
            }
          } finally {
            reader.releaseLock();
          }
          requestSignal.throwIfAborted();
          const data = new Uint8Array(total);
          let cursor = 0;
          for (const chunk of chunks) {
            data.set(chunk, cursor);
            cursor += chunk.byteLength;
          }
          let usage: unknown;
          if (measure) {
            try {
              usage = JSON.parse(decoder.decode(data))?.usage;
            } catch {
              // 原始字节仍交由 SDK 校验，缺失的使用量不估算。
            }
          }
          done(false, usage);
          return new Response(data, {
            status: response.status,
            headers: response.headers,
          });
        }
        let observed: ReadableStream<Uint8Array> = bounded;
        if (measure) {
          const reader = bounded.getReader();
          observed = new ReadableStream<Uint8Array>({
            async pull(controller) {
              try {
                const part = await reader.read();
                if (part.done) {
                  done(false);
                  controller.close();
                } else controller.enqueue(part.value);
              } catch (error) {
                done(true);
                controller.error(error);
              }
            },
            async cancel(reason) {
              done(true);
              await reader.cancel(reason);
            },
          });
        }
        return new Response(observed, {
          status: response.status,
          headers: response.headers,
        });
      } catch (e) {
        done(true);
        throw e;
      }
    },
  });
}

// 普通连通性检测不安装工具或执行任务。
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
) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const seconds = Math.max(1, Math.min(180, config.timeoutSeconds || 60));
  const timeout = setTimeout(onAbort, seconds * 1000);
  try {
    signal?.throwIfAborted();

    const client = await browserClient(config, controller.signal);
    const result = await client.chat.completions.create(
      {
        model,
        stream: true,
        ...(config.vendor === 'deepseek'
          ? { max_tokens: 4096, reasoning_effort: 'none' as const }
          : config.vendor === 'qwen'
            ? { max_tokens: 4096 }
            : { max_completion_tokens: 4096 }),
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
          if (
            image &&
            normalizedRole === 'user' &&
            index === messages.length - 1
          )
            return {
              role: 'user' as const,
              content: [
                { type: 'text' as const, text: content },
                { type: 'image_url' as const, image_url: { url: image } },
              ],
            };
          if (normalizedRole === 'assistant')
            return { content, role: 'assistant' as const };
          return { content, role: normalizedRole };
        }),
      },
      { signal: controller.signal },
    );
    let finishReason: string | undefined;
    let raw = '';
    let visible = '';
    let pending = '';
    for await (const part of result) {
      controller.signal.throwIfAborted();
      if (!part.choices.length) continue;
      const choice = part.choices[0]!;
      if (part.choices.length !== 1 || choice.index !== 0 || finishReason)
        throw Error('模型响应不唯一');
      if (choice.finish_reason) finishReason = choice.finish_reason;
      const chunk = choice.delta.content ?? '';
      if (!chunk) continue;
      raw += chunk;
      if (raw.length > 24_000) throw responseBudgetError();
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
    controller.signal.throwIfAborted();
    if (finishReason !== 'stop') throw Error('模型流未正常完成');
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

// 使用真实的流式传输，无业务上下文，不分派技能。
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
        content: '仅返回 agent-check，不添加其他文字。',
      },
      { role: 'User', content: 'agent-check' },
    ],
    signal,
  );
  return answer.trim() === 'agent-check';
}
