import type { Component } from 'vue';
import type { OpenAI } from 'openai';
import type { BusinessPage } from './business-discovery';
import type { HistoryTransport } from './history';
import type { Navigation } from './page';
import type { PendingAgentWrite } from './skills';
import { requireTransport } from './transport';
export {
  getAgentConfigurationComponent,
  registerAdminAgentModelTransport,
} from './transport';

export interface AgentQuestion {
  title: string;
  options: string[];
}
export interface AgentMessage {
  expertId?: string;
  time?: string;
  questions?: AgentQuestion[];
  action?: PendingAgentWrite['resultAction'];
  content: string;
  role: 'Assistant' | 'User';
  source?: string;
}

export interface AgentExecutionTrace {
  detail?: string;
  count?: number;
  id: number;
  skill: string;
  source?: string;
  status:
    | 'completed'
    | 'failed'
    | 'preview'
    | 'running'
    | 'stopped'
    | 'uncertain';
}

export interface AgentTurnResult {
  message: AgentMessage;
  pendingWrite?: Omit<PendingAgentWrite, 'execute'>;
  approve?: (
    signal: AbortSignal,
    onTrace?: (entry: AgentExecutionTrace) => void,
  ) => Promise<AgentTurnResult>;
  reject?: () => void;
}
export interface BrowserModel {
  requestWindow?: import('./request-budget').RequestWindow;
  /** 工具调用采用一次性原生响应，避免长参数的逐分片包装开销。 */
  compactToolReplies?: boolean;
  client: OpenAI;
  model: string;
  settings?: Record<string, unknown>;
  redact: (value: string, complete?: boolean) => string;
}
export interface AgentModelChoice {
  providerCode: string;
  alias: string;
  modelId: string;
}

export interface AgentAvailableProvider {
  defaultModelAlias: string;
  modelAliases: Array<{ alias: string; providerModelId: string }>;
  providerCode: string;
  providerName: string;
}

export interface AgentModelTransport {
  history?: HistoryTransport;
  connect?: (
    provider: string,
    signal?: AbortSignal,
    choice?: AgentModelChoice,
    measure?: TurnControl['measure'],
  ) => Promise<BrowserModel>;
  chat: (
    messages: Array<{ content: string; role: string }>,
    providerCode: string,
    signal?: AbortSignal,
    onText?: (text: string) => void,
    choice?: AgentModelChoice,
    image?: string,
  ) => Promise<string>;
  configurationComponent?: Component;
  listProviders: (signal?: AbortSignal) => Promise<AgentAvailableProvider[]>;
}

export async function loadAgentProviders(
  signal?: AbortSignal,
): Promise<AgentAvailableProvider[]> {
  const response = await requireTransport().listProviders(signal);
  if (!Array.isArray(response)) throw new Error('供应商目录响应格式不正确');
  return response.filter(
    (item) =>
      typeof item?.providerCode === 'string' &&
      typeof item?.providerName === 'string' &&
      Array.isArray(item.modelAliases) &&
      item.modelAliases.some(
        (model) => model.alias === item.defaultModelAlias,
      ) &&
      item.modelAliases.every(
        (model) =>
          typeof model.alias === 'string' &&
          !!model.alias.trim() &&
          typeof model.providerModelId === 'string' &&
          !!model.providerModelId.trim(),
      ),
  );
}

export function safeAgentRouteHint(_path: string): string {
  // 路由段可能就是私有 ID 或令牌；没有注册页标题时不把 URL 提供给模型。
  return '未提供';
}

export interface TurnControl {
  decisions?: import('./decision-queue').DecisionView;
  /** 同一任务的终止锁跨确认、排队及恢复过程生效。 */
  isStopped?: () => boolean;
  measure?: (event: import('./turn-cost').CostSample) => void;
  authorization?: import('./authorization').TaskAuthorization;
  navigationOnly?: boolean;
  planPage?: import('./codex-page-model').PagePlanner;
  mode?: 'fast' | 'human';
  images?: string[];
  /** 独立于页面操作授权，仅提供当前可见的本地导航摘要。 */
  directory?: () => BusinessPage[];
  image?: string;
  answering?: boolean;
  choice?: AgentModelChoice;
  takeAdjustments?: () => string[];
  checkpoint?: (signal?: AbortSignal) => Promise<void>;
  navigation?: () => Navigation | undefined;
  plan?: (steps: string[]) => void;
  retry?: () => void;
}

export async function runAgentTurn(
  history: AgentMessage[],
  _currentPath: string,
  superAdmin: boolean,
  providerCode: string,
  onProgress: (progress: string) => void,
  signal?: AbortSignal,
  onTrace?: (trace: AgentExecutionTrace) => void,
  onText?: (text: string) => void,
  transport?: AgentModelTransport['chat'],
  control: TurnControl = {},
): Promise<AgentTurnResult> {
  function assertRunning() {
    signal?.throwIfAborted();
    if (control.isStopped?.())
      throw new DOMException('任务已停止', 'AbortError');
  }
  assertRunning();
  if (control.navigation && !control.answering && !control.image) {
    const { openRequestedPage } = await import('./page');
    assertRunning();
    await control.checkpoint?.(signal);
    assertRunning();
    const content = await openRequestedPage(
      () => {
        assertRunning();
        return control.navigation?.();
      },
      history.at(-1)?.content ?? '',
      control.mode,
    );
    assertRunning();
    if (content) return { message: { role: 'Assistant', content } };
  }
  // 无模型时只能执行本机菜单匹配。失败、撤权或重名都不回退到供应商。
  if (control.navigationOnly)
    return {
      message: {
        role: 'Assistant',
        content:
          '未找到可打开的授权菜单，请核对页面操作开关和完整菜单名称。其他任务需先选择可用模型。',
      },
    };
  if (
    transport &&
    control.planPage &&
    control.navigation?.() &&
    !control.image &&
    !control.answering
  ) {
    const [{ runBrowserAgent }, { codexPageModel }] = await Promise.all([
      import('./sdk-runner'),
      import('./codex-page-model'),
    ]);
    assertRunning();
    const plan = control.planPage;
    return runBrowserAgent({
      history,
      superAdmin,
      control,
      signal,
      onText,
      onProgress,
      onTrace,
      connection: {
        adapter: codexPageModel(async (input, cancel) => {
          assertRunning();
          if (!control.navigation?.()) throw Error('已关闭页面操作');
          return plan(input, cancel);
        }),
        redact: (text: string) =>
          text.replace(/Bearer\s+[\w.~-]+/gi, '[已隐藏]'),
      },
    });
  }
  // 普通回复仅用于显示，不能解释为网页操作。
  if (transport) {
    const attachment =
      control.images && control.images.length > 1
        ? await (await import('./screenshots')).combineImages(control.images)
        : control.image;
    assertRunning();
    const content = await transport(
      history.map(({ role, content }) => ({ role, content })),
      providerCode,
      signal,
      onText &&
        ((text) => {
          if (!signal?.aborted && !control.isStopped?.()) onText(text);
        }),
      control.choice,
      attachment,
    );
    assertRunning();
    return { message: { role: 'Assistant', content } };
  }
  const connect = requireTransport().connect;
  if (!connect) throw Error('网页模型需要原生工具调用接口');
  const [{ runBrowserAgent }, connection] = await Promise.all([
    import('./sdk-runner'),
    connect(providerCode, signal, control.choice, control.measure),
  ]);
  assertRunning();
  return runBrowserAgent({
    history,
    connection,
    superAdmin,
    control,
    signal,
    onText,
    onProgress,
    onTrace,
  });
}
