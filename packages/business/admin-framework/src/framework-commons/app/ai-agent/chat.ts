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
  signal?.throwIfAborted();
  // 本机连接器已经运行独立的 Codex 会话，只传输对话，不解析其回复为网页操作。
  if (transport) {
    const attachment =
      control.images && control.images.length > 1
        ? await (await import('./screenshots')).combineImages(control.images)
        : control.image;
    signal?.throwIfAborted();
    const content = await transport(
      history.map(({ role, content }) => ({ role, content })),
      providerCode,
      signal,
      onText,
      control.choice,
      attachment,
    );
    signal?.throwIfAborted();
    return { message: { role: 'Assistant', content } };
  }
  if (control.navigation && !control.answering && !control.image) {
    const { openRequestedPage } = await import('./page');
    await control.checkpoint?.(signal);
    signal?.throwIfAborted();
    const content = await openRequestedPage(
      control.navigation,
      history.at(-1)?.content ?? '',
      control.mode,
    );
    if (content) return { message: { role: 'Assistant', content } };
  }
  const connect = requireTransport().connect;
  if (!connect) throw Error('网页模型需要原生工具调用接口');
  const [{ runBrowserAgent }, connection] = await Promise.all([
    import('./sdk-runner'),
    connect(providerCode, signal, control.choice),
  ]);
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
