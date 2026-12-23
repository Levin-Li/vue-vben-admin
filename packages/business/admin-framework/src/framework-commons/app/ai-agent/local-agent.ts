import type { AgentModelTransport } from './chat';
import type { LocalIssue, LocalStep } from './local-diagnostics';

import { computed, ref, watch } from 'vue';

import { localAddress, validConnectorAddress } from './connector-download';
import { addLocalIssue } from './local-diagnostics';

export interface LocalAgentModel {
  defaultEffort: string;
  efforts: string[];
  images?: boolean;
  id: string;
  isDefault: boolean;
  label: string;
}
interface LocalEvent {
  challenge?: string;
  pageTools?: boolean;
  decision?: unknown;
  delta?: string;
  done?: boolean;
  error?: string;
  models?: LocalAgentModel[];
  paired?: boolean;
  version?: number;
  images?: boolean;
}
export const localCode = 'local-codex';
const notices: Record<string, string> = {
  busy: '本机 Codex 正忙，请稍后重试。',
  capacity: '连接人数已满，请断开不再使用的网页或停用多余的访问码。',
  cli: '未找到本机 Codex，请联系管理员。',
  login: '请先在本机 Codex 使用 ChatGPT 登录，再重新连接。',
  models: '可用模型已变化，请重新连接。',
  pair: '连接未获确认，请重新连接。',
  policy: '当前版本无法安全连接，请联系管理员。',
  quota: '当前 Codex 额度不足。',
  timeout: '本机 Codex 请求超时。',
  tools: '本次操作超出允许范围，已停止。',
  protocol: '连接服务需要更新，请联系管理员。',
};
class BridgeError extends Error {
  constructor(
    message: string,
    readonly code = '',
  ) {
    super(message);
  }
}
const offline =
  '未检测到本机服务。请复制连接说明，发给本机 Codex，或联系管理员。';

export async function readLocalEvents(
  response: Response,
  receive: (event: LocalEvent) => void,
) {
  if (!response.body) throw new BridgeError('本机服务没有返回结果');
  const stream = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = '';
  let length = 0;
  try {
    while (true) {
      const { done, value } = await stream.read();
      if (done) break;
      length += value.length;
      if (length > 1024 * 1024) throw new BridgeError('本机回复超过限制');
      buffered += value;
      const lines = buffered.split('\n');
      buffered = lines.pop() ?? '';
      for (const line of lines) if (line) receive(JSON.parse(line));
    }
    if (buffered) receive(JSON.parse(buffered));
  } finally {
    await stream.cancel().catch(() => {});
  }
}

export function useLocalAgent(preferenceKey: () => string = () => '') {
  const issues = ref<LocalIssue[]>([]);
  const retryAt = ref(0);
  const waiting = ref(false);
  const history = ref<
    { count: number; error: boolean; text: string; time: number }[]
  >([]);
  function record(text: string, error = false) {
    const last = history.value.at(-1);
    if (last?.text === text && last.error === error) {
      last.time = Date.now();
      if (error) last.count++;
      return;
    }
    history.value = [
      ...history.value.slice(-7),
      { text, time: Date.now(), error, count: 1 },
    ];
  }
  function problem(step: LocalStep, code: string) {
    issues.value = addLocalIssue(issues.value, step, code);
    record(`${step} · ${issues.value[0]?.reason}`, true);
  }
  const automatic = ref(false);
  const address = ref(localAddress);
  async function switchAddress(next: string) {
    if (!validConnectorAddress(next) || sending) return;
    disconnect();
    address.value = next;
    await connect();
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let sending = false;
  let images = false;
  const pageTools = ref(false);
  let previouslyConnected = false;
  // 只检测可用性，不重发已经提交的对话或业务动作。
  function schedule() {
    clearTimeout(timer);
    retryAt.value = 0;
    if (!automatic.value) return;
    const delay = ready.value
      ? 10_000
      : Math.min(15_000, 2000 * 2 ** Math.min(3, Math.max(0, failures - 1)));
    if (!ready.value) retryAt.value = Date.now() + delay;
    timer = setTimeout(() => {
      if (sending) schedule();
      else void connect(true);
    }, delay);
  }

  const connecting = ref(false);
  const effort = ref('');
  const model = ref('');
  const models = ref<LocalAgentModel[]>([]);
  const status = ref('');
  const selected = computed(() =>
    models.value.find((item) => item.id === model.value),
  );
  const ready = computed(
    () => !!selected.value?.efforts.includes(effort.value),
  );
  let page = '';
  let pending: AbortController | undefined;
  watch(
    selected,
    (item) => {
      effort.value = item?.defaultEffort ?? '';
    },
    { flush: 'sync' },
  );
  function preference() {
    try {
      const key = preferenceKey();
      return key ? JSON.parse(localStorage.getItem(key) ?? 'null') : null;
    } catch {
      return null;
    }
  }
  watch([model, effort], () => {
    if (!ready.value || !preferenceKey()) return;
    try {
      localStorage.setItem(
        preferenceKey(),
        JSON.stringify({ model: model.value, effort: effort.value }),
      );
    } catch {
      /* 浏览器禁用存储时仅保留内存选择 */
    }
  });
  async function request(
    action: 'chat' | 'disconnect' | 'models' | 'pair' | 'status',
    body: object,
    signal: AbortSignal,
    receive: (event: LocalEvent) => void,
  ) {
    try {
      const response = await fetch(`${address.value}/${action}`, {
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal,
        headers: { 'Content-Type': 'application/json', 'X-Levin-Page': page },
        body: JSON.stringify(body),
      });
      await readLocalEvents(response, (event) => {
        signal.throwIfAborted();
        if (event.error || !response.ok)
          throw new BridgeError(
            notices[event.error ?? ''] ??
              '本机 Codex 未完成请求，请检查登录和连接。',
            event.error,
          );
        receive(event);
      });
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof BridgeError) throw error;
      throw new BridgeError(offline, 'offline');
    }
  }
  function disconnect() {
    history.value = [];
    automatic.value = false;
    waiting.value = false;
    issues.value = [];
    retryAt.value = 0;
    clearTimeout(timer);
    failures = 0;
    previouslyConnected = false;
    pending?.abort();
    pending = undefined;
    if (page)
      void request('disconnect', {}, AbortSignal.timeout(2000), () => {}).catch(
        () => {},
      );
    page = '';
    pageTools.value = false;
    models.value = [];
    model.value = '';
    status.value = '已断开';
    connecting.value = false;
  }
  async function connect(background = false) {
    if (pending || sending || (background && !automatic.value)) return;
    clearTimeout(timer);
    if (!background) retryAt.value = 0;
    let step: LocalStep = '检查连接';
    automatic.value = true;
    const probeOnly = background && ready.value;
    if (!background)
      record(ready.value ? '正在更新模型列表' : '正在检查本机服务');
    connecting.value = !background;
    const operation = new AbortController();
    pending = operation;
    const signal = AbortSignal.any([
      operation.signal,
      AbortSignal.timeout(105_000),
    ]);
    let challenged = false;
    let received = false;
    try {
      if (!window.isSecureContext)
        throw new BridgeError('当前网页无法连接，请联系管理员。', 'insecure');
      page ||= crypto.randomUUID();
      if (!background)
        status.value = ready.value ? '正在刷新模型…' : '正在连接…';
      let info: LocalEvent = {};
      await request(
        'status',
        {},
        AbortSignal.any([signal, AbortSignal.timeout(4000)]),
        (e) => {
          info = e;
        },
      );
      signal.throwIfAborted();
      images = info.images === true;
      pageTools.value = info.pageTools === true;
      if (info.version !== 1)
        throw new BridgeError('连接服务需要更新，请联系管理员。', 'protocol');
      if (probeOnly && (info.paired !== false || sending)) return;
      connecting.value = true;
      retryAt.value = 0;
      status.value = '正在连接…';
      const existing = info.paired ?? previouslyConnected;
      if (existing) {
        record('正在获取可用模型');
      } else {
        record('已找到本机服务');
      }
      step = existing ? '获取模型' : '等待确认';
      const read = (event: LocalEvent) => {
        if (event.challenge && /^\d{6}$/.test(event.challenge)) {
          waiting.value = true;
          record('等待你在本机确认');
          challenged = true;
          status.value = `等待确认 · 核对数字 ${event.challenge}`;
        }
        if (!event.models?.length) return;
        record('已收到模型列表');
        const next = event.models.flatMap((item) => {
          const efforts = item.efforts.filter((level) =>
            [
              'high',
              'low',
              'max',
              'medium',
              'minimal',
              'none',
              'xhigh',
            ].includes(level),
          );
          if (efforts.length === 0) return [];
          return [
            {
              ...item,
              efforts,
              defaultEffort: efforts.includes(item.defaultEffort)
                ? item.defaultEffort
                : (efforts[0] ?? ''),
            },
          ];
        });
        const pref = preference();
        const previous = model.value || pref?.model;
        const previousEffort = effort.value || pref?.effort;
        models.value = next;
        model.value =
          (typeof previous === 'string' && previous ? previous : undefined) ??
          next.find((item) => item.isDefault)?.id ??
          next[0]?.id ??
          '';
        if (
          model.value === previous &&
          selected.value?.efforts.includes(previousEffort)
        )
          effort.value = previousEffort;
        received = true;
      };
      try {
        await request(existing ? 'models' : 'pair', {}, signal, read);
      } catch (error) {
        if (
          !existing ||
          !(error instanceof BridgeError) ||
          error.code !== 'pair'
        )
          throw error;
        await request('pair', {}, signal, read);
      }
      signal.throwIfAborted();
      if (received && models.value.length && !selected.value) {
        status.value = '所选本机模型不可用，请重新选择';
        issues.value = [];
        return;
      }
      if (!received || !ready.value)
        throw new BridgeError('没有可用模型，请联系管理员。');
      issues.value = [];
      history.value = history.value.filter((entry) => !entry.error);
      record(`可用模型 ${models.value.length} 个`);
      failures = 0;
      previouslyConnected = true;
      status.value = '使用你的 ChatGPT 额度';
    } catch (error) {
      if (pending !== operation) return;
      models.value = [];
      failures++;
      const code = error instanceof BridgeError ? error.code : 'timeout';
      problem(challenged && code === 'login' ? '获取模型' : step, code);
      const retry =
        (!challenged && signal.aborted) ||
        (error instanceof BridgeError &&
          [
            'busy',
            'cli',
            'codex',
            'login',
            'models',
            'offline',
            'protocol',
          ].includes(error.code));
      if (!retry) automatic.value = false;
      if (retry)
        status.value = previouslyConnected
          ? '连接中断，正在重新连接。'
          : `${offline} 服务启动后会自动连接。`;
      else
        status.value =
          error instanceof BridgeError
            ? error.message
            : '连接超时，请重新连接。';
    } finally {
      if (pending === operation) {
        pending = undefined;
        connecting.value = false;
        waiting.value = false;
        schedule();
      }
    }
  }
  const chat = async (
    ...params: [
      ...Parameters<AgentModelTransport['chat']>,
      ((value: unknown) => void)?,
    ]
  ) => {
    const [messages, provider, signal, onText, choice, image, decision] =
      params;
    if (decision && !pageTools.value)
      throw new BridgeError('本机连接器需要更新');
    if (image && (!images || selected.value?.images === false))
      throw new BridgeError('当前本机连接器不支持图片，请更新后重连');
    if (
      choice &&
      (choice.providerCode !== localCode || choice.modelId !== model.value)
    )
      throw new BridgeError('本机模型已变化，请重新选择');
    if (provider !== localCode || !ready.value)
      throw new BridgeError('请重新连接本机 Codex');
    if (sending) throw new BridgeError('请等上一次回复完成。');
    sending = true;
    let answer = '';
    let done = false;
    const task = AbortSignal.timeout(125_000);
    try {
      await request(
        'chat',
        {
          messages,
          model: model.value,
          effort: effort.value,
          ...(image ? { image } : {}),
          ...(decision ? { pagePlan: true } : {}),
        },
        signal ? AbortSignal.any([signal, task]) : task,
        (event) => {
          if (decision && event.done && event.decision) {
            decision(event.decision);
            done = true;
            return;
          }
          if (decision) throw new BridgeError('本机页面响应格式无效');
          if (event.delta) {
            answer += event.delta;
            onText?.(answer);
          }
          if (event.done) done = true;
        },
      );
      if (!done || (!decision && !answer))
        throw new BridgeError('本机回复中断，未执行后续操作');
      issues.value = [];
      status.value = '使用你的 ChatGPT 额度';
      return answer;
    } catch (error) {
      if (!signal?.aborted) {
        problem(
          '接收回复',
          error instanceof BridgeError ? error.code : 'timeout',
        );
        status.value =
          error instanceof BridgeError ? error.message : '请求超时，请重连';
        if (
          !(error instanceof BridgeError) ||
          ['login', 'models', 'offline', 'pair'].includes(error.code)
        )
          models.value = [];
      }
      throw error;
    } finally {
      sending = false;
      schedule();
    }
  };
  return {
    address,
    switchAddress,
    issues,
    retryAt,
    waiting,
    automatic,
    history,
    chat,
    pageTools,
    async planPage(
      input: string,
      signal?: AbortSignal,
      choice?: Parameters<AgentModelTransport['chat']>[4],
    ) {
      let value: unknown;
      await chat(
        [{ role: 'User', content: input }],
        localCode,
        signal,
        undefined,
        choice,
        undefined,
        (result) => {
          value = result;
        },
      );
      return value;
    },
    connect,
    connecting,
    disconnect,
    effort,
    model,
    models,
    ready,
    selected,
    status,
  };
}
