<script lang="ts" setup>
import type { DecisionCard } from './decision-queue';
import {
  formatDiagnostic,
  summarizeCost,segmentCosts,
  type CostSample,
  type DiagnosticSample,
} from './turn-cost';
import type {
  AgentAvailableProvider,
  AgentExecutionTrace,
  AgentMessage,
  AgentModelChoice,
  AgentTurnResult,
} from './chat';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from 'vue';

import { IconifyIcon } from '@vben/runtime/icons';

import { Tooltip } from 'ant-design-vue';

import AgentQuestions from './agent-questions.vue';
import { authorizationStorageKey, createTaskAuthorization, type TaskAuthorization } from './authorization';
import { useAssistantDisplay } from './display';
import { clipboardImages, prepareImage } from './screenshots';
import { traceGroups } from './trace-groups';
import { useHistory } from './history';
import {
  navigationTarget,
  canOperateCurrent,
  pageTitle,
  viewTitle,
  type Navigation,
} from './page';
import AgentFloatingWindow from './agent-floating-window.vue';
import {
  getAgentConfigurationComponent,
  loadAgentProviders,
  runAgentTurn,
} from './chat';
import { localAddress, validConnectorAddress } from './connector-download';
import ConnectorDownload from './connector-download.vue';
import CopyLocalSkill from './copy-local-skill.vue';
import { localCode, useLocalAgent } from './local-agent';
import LocalIssues from './local-issues.vue';
import {
  filterModels,
  localChoice,
  modelGroups,
  modelKey,
} from './model-choice';

const props = defineProps<{
  initiallyOpen?: boolean;
  accessToken?: null | string;
  currentPath?: string;
  navigation?: Navigation;
  scopeKey?: string;
  superAdmin?: boolean;
  userId?: string;
}>();
const decisions = shallowRef<DecisionCard[]>([]);
const awaitingDecision = ref(false);
let invalidateDecisions: (() => void) | undefined;
function choosePreference(event: MouseEvent, item: DecisionCard, choice: string) {
  if (event.isTrusted && busy.value && !turnController?.signal.aborted)
    item.preference?.choose(choice);
}
function decide(event: MouseEvent, item: DecisionCard, choice: Parameters<DecisionCard['decide']>[0]) {
  if (event.isTrusted && busy.value && !turnController?.signal.aborted) item.decide(choice);
}
const globalAuthorization = ref(false);
const taskAutomatic = ref(false);
let activeAuthorization: TaskAuthorization | undefined;
watch(() => props.userId, (user) => {
  activeAuthorization?.finish();
  globalAuthorization.value = false;
  if (user) {
    try { globalAuthorization.value = localStorage.getItem(authorizationStorageKey(user)) === 'true'; } catch { /* 存储不可用时默认逐步确认 */ }
  }
}, { immediate: true, flush: 'sync' });
watch(() => props.scopeKey, () => activeAuthorization?.finish(), { flush: 'sync' });
function changeGlobalAuthorization() {
  if (!props.userId) { globalAuthorization.value = false; return; }
  try { localStorage.setItem(authorizationStorageKey(props.userId), String(globalAuthorization.value)); } catch { globalAuthorization.value = false; }
  if (globalAuthorization.value) activeAuthorization?.grant();
  else activeAuthorization?.revoke();
}
const effortNames: Record<string, string> = {
  none: '直接回答',
  minimal: '简短',
  low: '快速',
  medium: '标准',
  high: '深入',
  xhigh: '更深入',
  max: '最深入',
};
const operationLabels: Record<string, string> = {
  'page.view': '操作当前页面',
};
const open = ref(false);
const emit = defineEmits<{ dock: [enabled: boolean] }>();
const { canDock, detach, docked, floating, notice, popupBody } =
  useAssistantDisplay(open);
watch(docked, (value) => emit('dock', value), { flush: 'sync' });
const assistance = computed(() => {
  if (!shared.value) return '允许 AI 操作页面';
  if (!props.navigation?.path) return 'AI 页面助手已开启';
  return associated.value
    ? '正在协助操作 · ' + associated.value
    : '当前页面暂不支持';
});
const help =
  '默认通过授权页面操作查询、翻页、详情、树、页签和普通输入控件。保存和批量操作仅按本次清单授权，删除需再次确认。请在原页面核对，最多 20 条。部分可见数据可能发送给所选模型服务商，陌生页面可在本机识别图像，分享局部图片前会另行确认。';
const settingsOpen = ref(false);
const configurationComponent = getAgentConfigurationComponent();
const draft = ref('');
const providerCode = ref('');
const {
  address,
  switchAddress,
  history: connectionHistory,
  issues,
  retryAt,
  waiting,
  automatic,
  chat: localChat,
  pageTools: localPageTools,
  planPage,
  connect,
  connecting,
  disconnect,
  effort,
  model,
  models,
  ready,
  selected,
  status: localStatus,
} = useLocalAgent(() =>
  props.userId
    ? JSON.stringify(['codex-preference', props.userId, props.scopeKey ?? ''])
    : '',
);
const addressDraft = ref(localAddress);
const addressVisible = ref(false);
const addressWarning = ref('');
const addressHelp = computed(() => {
  const raw = addressDraft.value.trim().replace(/\/$/, '');
  if (raw !== localAddress && raw.startsWith('http://')) {
    return 'HTTP 明文传输，仅限可信网络。HTTPS 网页可能阻止连接。';
  }
  return '请粘贴连接助手的 HTTP 或 HTTPS 地址，不含 /v1。';
});
function applyAddress() {
  const next = addressDraft.value.trim().replace(/\/$/, '');
  if (!validConnectorAddress(next)) {
    addressWarning.value =
      '请填写私网 HTTP 或 HTTPS 地址，端口为 17653，不含 /v1。';
    return;
  }
  addressWarning.value = '';
  addressVisible.value = false;
  if (next !== address.value) {
    history.select();
    draft.value = '';
    streamingText.value = '';
  }
  void switchAddress(next);
}
const local = computed(() => providerCode.value === localCode);
const canChat = computed(() =>
  local.value
    ? ready.value && !connecting.value
    : !providersLoading.value &&
      !!webChoice.value &&
      !providerUnavailable.value,
);
const followConnection = ref(true);
function trackScroll(event: Event) {
  const el = event.currentTarget as HTMLElement;
  followConnection.value =
    el.scrollHeight - el.clientHeight - el.scrollTop < 24;
}
const latestStatus = computed(() => {
  if (waiting.value) return '等待确认';
  if (connecting.value) return '正在连接';
  if (issues.value.length > 0) return automatic.value ? '正在重试' : '未连接';
  return ready.value ? '' : localStatus.value || '正在连接';
});
watch(
  [() => connectionHistory.value.at(-1)?.time, retryAt, waiting, open],
  async () => {
    if (!local.value || !followConnection.value) return;
    await nextTick();
    const el = scrollArea.value;
    if (el && followConnection.value) el.scrollTop = el.scrollHeight;
  },
);
watch(local, (enabled) => {
  followConnection.value = true;
  // 两个渠道不能静默共享先前对话。
  history.restore();
  draft.value = '';
  streamingText.value = '';
  addressVisible.value = false;
  if (enabled) void connect();
  else disconnect();
});
const availableProviders = ref<AgentAvailableProvider[]>([]);
const webChoice = ref<AgentModelChoice>();
const modelSearch = ref('');
let directoryVersion = 0;
const groups = computed(() =>
  modelGroups(availableProviders.value, models.value),
);
const matches = computed(() => filterModels(groups.value, modelSearch.value));
const chosen = computed(() =>
  local.value
    ? model.value
      ? localChoice(model.value)
      : undefined
    : webChoice.value,
);
const choiceKey = computed(() =>
  chosen.value ? modelKey(chosen.value) : providerCode.value,
);
const providerUnavailable = computed(() => {
  if (local.value) return models.value.length > 0 && !selected.value;
  if (!providerCode.value) return false;
  const group = groups.value.find((g) => g.provider === providerCode.value);
  return (
    !group ||
    !group.options.length ||
    Boolean(
      webChoice.value &&
      !group.options.some((item) => item.key === choiceKey.value),
    )
  );
});
function restoreChoice(choice?: AgentModelChoice) {
  if (local.value) {
    if (choice?.providerCode === localCode) model.value = choice.modelId;
    return;
  }
  if (choice?.providerCode === localCode) return;
  webChoice.value = choice;
  providerCode.value =
    choice?.providerCode ?? availableProviders.value[0]?.providerCode ?? '';
  if (!choice)
    webChoice.value = groups.value.find(
      (group) => group.provider === providerCode.value,
    )?.options[0]?.choice;
}
function chooseModel(key: string) {
  if (
    busy.value ||
    pendingWrite.value ||
    syncing.value ||
    providersLoading.value ||
    connecting.value
  )
    return;
  const option = groups.value
    .flatMap((group) => group.options)
    .find((entry) => entry.key === key);
  if (key && !option) return;
  const sameChannel = local.value === (option?.provider === localCode);
  providerCode.value = option?.provider ?? '';
  if (local.value) {
    if (option?.choice) model.value = option.choice.modelId;
  } else {
    webChoice.value = option?.choice;
    if (option) providerStatus.value = '';
  }
  if (sameChannel) history.saveChoice();
  modelSearch.value = '';
  modelOpen.value = false;
}
const directoryFailed = ref(false);
const hasModels = computed(() =>
  groups.value.some((group) => group.options.some((item) => item.choice)),
);
const modelWarning = computed(() => {
  if (providersLoading.value || local.value) return '';
  if (directoryFailed.value) return '模型加载失败，请重试';
  if (!hasModels.value)
    return shared.value && props.navigation
      ? '暂无可用模型，可直接输入“打开菜单名”'
      : '暂无可用模型，请先配置模型';
  if (providerUnavailable.value)
    return '所选模型在当前范围不可用，请重新选择模型';
  return webChoice.value ? '' : '尚未选择模型，请先选择模型';
});
function handleModelWarning() {
  if (directoryFailed.value) return refreshProviders();
  if (!hasModels.value && configurationComponent) {
    if (popupBody.value) floating();
    settingsOpen.value = true;
  } else {
    modelSearch.value = '';
    modelOpen.value = true;
  }
}
const providerStatus = ref('');
const providersLoading = ref(false);
const busy = ref(false);
const progress = ref('');
const streamingText = ref('');
const messages = ref<AgentMessage[]>([]);
const pendingWrite = shallowRef<AgentTurnResult['pendingWrite']>();
const approval = shallowRef<AgentTurnResult>();
const traces = ref<AgentExecutionTrace[]>([]);
const costEvents=ref<CostSample[]>([]);
const segments=computed(()=>segmentCosts(costEvents.value));
const cost=computed(()=>summarizeCost(costEvents.value));
// 只保留白名单格式化结果，未识别的输入、正文和额外属性不进入会话历史。
const diagnostics = ref<string[]>([]);
let taskStarted = 0;
function recordDiagnostic(event: DiagnosticSample) {
  const at = Math.max(0, Math.round(performance.now() - taskStarted));
  const label = formatDiagnostic({ ...event, generation: turnSequence, at });
  diagnostics.value = [...diagnostics.value.slice(-23), label];
}
function lifecycle(
  code: 'started' | 'stop_requested' | 'aborted' | 'settled' | 'late_result',
) {
  recordDiagnostic({ kind: 'diagnostic', stage: 'lifecycle', code });
}
const history = useHistory(messages, traces, local, {
  storageKey: () =>
    props.userId
      ? JSON.stringify(['agent-history-v1', props.userId, props.scopeKey ?? ''])
      : '',
  preferenceKey: () =>
    props.userId
      ? JSON.stringify([
          'agent-current',
          props.userId,
          props.scopeKey ?? '',
          local.value ? 'local' : 'web',
        ])
      : '',
  read: () => chosen.value,
  restore: restoreChoice,
});
const {
  channelSessions,
  editing,
  filtered,
  expanded,
  query,
  syncing,
  warning,
  current,
  sessions,
} = history;
watch([expanded, query, open], () => history.cancel());
const menuId = ref('');
const modelOpen = ref(false);
const headerTip = {
  placement: 'bottom' as const,
  mouseEnterDelay: 0.2,
  trigger: ['hover', 'focus'] as ('hover' | 'focus')[],
  getPopupContainer: (target: HTMLElement) => target.ownerDocument.body,
};
const currentTitle = computed(
  () =>
    channelSessions.value.find((item) => item.id === current.value)?.title ??
    '新会话',
);
const modelLabel = computed(() => {
  if (providerUnavailable.value)
    return (chosen.value?.alias || providerCode.value) + ' · 不可用';
  if (local.value)
    return ready.value
      ? selected.value?.label || '本机 Codex'
      : '本机 Codex · ' + latestStatus.value;
  const group = groups.value.find((g) => g.provider === providerCode.value);
  if (!group) return '选择模型';
  const choice = webChoice.value;
  return choice
    ? group.label +
        ' · ' +
        (choice.alias === 'default' ? choice.modelId : choice.alias)
    : group.label;
});
watch(modelOpen, () => {
  modelSearch.value = '';
});
function closePanels() {
  menuId.value = '';
  modelOpen.value = false;
  expanded.value = false;
  history.cancel();
}
watch([open, expanded, query, current, local, busy], () => {
  menuId.value = '';
  history.cancel();
});
watch([open, busy], () => {
  modelOpen.value = false;
});
watch([local, ready], () => {
  if (local.value) modelOpen.value = false;
});
const shared = ref(true);
const mode = ref<'fast' | 'human'>('fast');
const modeKey = computed(() =>
  props.userId
    ? JSON.stringify(['assistant-mode', props.userId, props.scopeKey ?? ''])
    : '',
);
watch(
  modeKey,
  (key) => {
    mode.value = 'fast';
    try {
      if (key && localStorage.getItem(key) === 'human') mode.value = 'human';
    } catch {
      /* 浏览器禁用存储时仅当前会话有效 */
    }
  },
  { immediate: true, flush: 'sync' },
);
function rememberMode() {
  try {
    if (modeKey.value) localStorage.setItem(modeKey.value, mode.value);
  } catch {
    /* 保留内存选择 */
  }
}
const associated = computed(
  () => {
    const nav=props.navigation;
    return pageTitle(nav) ?? viewTitle(nav) ?? (nav && canOperateCurrent(nav) ? nav.resolve?.(nav.path)?.title : undefined);
  },
);
const plan = ref<string[]>([]);
// 仅本次打开的会话保存逐轮位置。旧历史仅有最近一组脱敏记录，不推断更早的归属。
type Activity = { plan: string[]; entries: AgentExecutionTrace[] };
const past = ref<Record<number, Activity>>({});
const anchor = ref(-1);
watch(
  messages,
  (items) => {
    past.value = {};
    anchor.value = items.findLastIndex((item) => item.role === 'User');
    followConnection.value = true;
  },
  { flush: 'sync' },
);
const activity = computed(() => ({
  ...past.value,
  [anchor.value]: { plan: plan.value, entries: traces.value },
}));
const stepStatus = {
  running: '执行中',
  completed: '已完成',
  failed: '未完成',
  preview: '待确认',
  stopped: '已停止',
  uncertain: '结果待复查',
};
watch(
  [progress, streamingText, plan, traces],
  () => {
    void scrollToLatest();
  },
  { deep: true },
);
const images = ref<string[]>([]);
const image = computed(() => images.value[0]);
const imageError = ref('');
const reading = ref(false);
let pasteSequence = 0;
let pendingImages = Promise.resolve();
function removeImage() {
  pasteSequence++;
  reading.value = false;
  images.value = [];
  imageError.value = '';
}
function paste(event: ClipboardEvent) {
  const files = clipboardImages(event.clipboardData);
  if (!files.length) return;
  event.preventDefault();
  if (pendingWrite.value || busy.value) {
    imageError.value = '请在当前操作结束后粘贴图片';
    return;
  }
  const seq = pasteSequence;
  reading.value = true;
  imageError.value = '';
  const job = pendingImages.then(async () => {
    for (const file of files) {
      if (seq !== pasteSequence) return;
      try {
        const url = await prepareImage(file);
        if (seq === pasteSequence) images.value.push(url);
      } catch {
        if (seq === pasteSequence)
          imageError.value =
            '无法读取或压缩截图，请粘贴 PNG、JPEG 或 WebP 图片';
      }
    }
  });
  pendingImages = job;
  void job.finally(() => {
    if (seq === pasteSequence && job === pendingImages) reading.value = false;
  });
}
watch([local, providerCode, current], removeImage);
const copied = ref<number>();
const copyFailed = ref<number>();
const hiddenQuestion = ref<number>();
watch(
  messages,
  () => {
    copied.value = undefined;
    copyFailed.value = undefined;
    hiddenQuestion.value = undefined;
    removeImage();
  },
  { flush: 'sync' },
);
watch(
  () => [messages.value, messages.value.length] as const,
  ([items, n], [prior, prev]) => {
    const latest = items[n - 1];
    if (items === prior && n > prev && latest && !latest.time)
      latest.time = new Date().toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
  },
  { flush: 'sync' },
);
async function copyMessage(index: number, event: MouseEvent) {
  const item = messages.value[index];
  if (!item) return;
  const browser = (event.currentTarget as HTMLElement).ownerDocument
    .defaultView;
  try {
    await (browser ?? window).navigator.clipboard.writeText(item.content);
    if (messages.value[index] !== item) return;
    copied.value = index;
    copyFailed.value = undefined;
    setTimeout(() => {
      if (copied.value === index) copied.value = undefined;
    }, 1800);
  } catch {
    if (messages.value[index] === item) copyFailed.value = index;
  }
}
const elapsed = ref(0);
watch(busy, (running, _, cleanup) => {
  if (!running) return;
  elapsed.value = 0;
  const start = Date.now();
  const timer = setInterval(() => {
    elapsed.value = Math.floor((Date.now() - start) / 1000);
  }, 1000);
  cleanup(() => clearInterval(timer));
});
const statusText = computed(() =>
  !progress.value || /正在分析与规划|正在保存问题/.test(progress.value)
    ? '正在思考'
    : progress.value.replace(/（\d+\/\d+）/, '').replace(/…$/, ''),
);
function answerChoice(value: string) {
  if (
    busy.value ||
    pendingWrite.value ||
    syncing.value ||
    draft.value.trim() ||
    image.value
  )
    return;
  draft.value = value;
  void send(true);
}
const retry = ref('');
const paused = ref(false);
const acceptingChanges = ref(false);
let adjustments: string[] = [];
function adjustTask() {
  const content = draft.value.trim();
  if (
    !acceptingChanges.value ||
    turnController?.signal.aborted ||
    !content ||
    content.length > 4000 ||
    reading.value ||
    image.value
  )
    return;
  adjustments.push(content);
  invalidateDecisions?.();
  messages.value.push({ role: 'User', content });
  draft.value = '';
  streamingText.value = '';
  progress.value = '已收到调整，将在下一步前应用…';
  unpause();
  void scrollToLatest(true);
}
function clearAdjustments() {
  decisions.value = [];
  awaitingDecision.value = false;
  invalidateDecisions = undefined;
  acceptingChanges.value = false;
  adjustments = [];
}
let resume: (() => void) | undefined;
function unpause() {
  paused.value = false;
  resume?.();
  resume = undefined;
}
async function checkpoint(signal?: AbortSignal) {
  if (!paused.value || signal?.aborted) return;
  progress.value = '任务已暂停';
  await new Promise<void>((resolve) => {
    signal?.addEventListener('abort', resolveOnAbort, { once: true });
    function resolveOnAbort() {
      resolve();
    }
    resume = () => {
      signal?.removeEventListener('abort', resolveOnAbort);
      resolve();
    };
  });
}
function switchSession(id?: string) {
  if (busy.value || syncing.value || pendingWrite.value) return;
  history.activate(channelSessions.value.find((s) => s.id === id));
  draft.value = '';
  plan.value = [];
  retry.value = '';
  void scrollToLatest();
}
watch(current, (id, old) => {
  if (old && old !== id) {
    draft.value = '';
    retry.value = '';
    plan.value = [];
  }
});
watch(shared, (enabled) => {
  if (!enabled && busy.value) stop();
});
let turnController: AbortController | undefined;
const pendingWriteStatus = ref<'preview' | 'uncertain'>('preview');
const scrollArea = ref<HTMLElement>();
let turnSequence = 0;
let stoppedTurn = -1;
let contextController = new AbortController();

onBeforeUnmount(() => {
  turnSequence += 1;
  turnController?.abort();
  activeAuthorization?.finish();
  history.reset();
  approval.value?.reject?.();
  disconnect();
  contextController.abort();
});

// 先锁住本代，再通知取消及释放暂停。操作已派发时仅允许本人复查。
function stop(event?: Event) {
  event?.preventDefault();
  if (!busy.value || stoppedTurn === turnSequence) return;
  stoppedTurn = turnSequence;
  lifecycle('stop_requested');
  turnController?.abort();
  lifecycle('aborted');
  activeAuthorization?.finish();
  clearAdjustments();
  unpause();
  retry.value = '';
  const uncertain = pendingWriteStatus.value === 'uncertain';
  if (!uncertain) {
    const pending = approval.value;
    approval.value = undefined;
    pendingWrite.value = undefined;
    pending?.reject?.();
  }
  traces.value = traces.value.map((entry) =>
    entry.status === 'running' || entry.status === 'preview'
      ? { ...entry, status: uncertain ? 'uncertain' : 'stopped' }
      : entry,
  );
  streamingText.value = '';
  progress.value = '';
  busy.value = false;
  messages.value.push({
    role: 'Assistant',
    content: uncertain
      ? '已停止后续处理，提交结果尚未核实，不会重发。请复查当前状态。'
      : '已停止后续处理，已发出的请求不会撤销。',
  });
  void history.capture();
  void scrollToLatest();
}

function clearConversation() {
  turnSequence += 1;
  turnController?.abort();
  diagnostics.value = [];
  costEvents.value = [];
  activeAuthorization?.finish();
  clearAdjustments();
  unpause();
  history.reset();
  retry.value = '';
  plan.value = [];
  addressVisible.value = false;
  addressWarning.value = '';
  addressDraft.value = localAddress;
  disconnect();
  address.value = localAddress;
  contextController.abort();
  contextController = new AbortController();
  messages.value = [];
  traces.value = [];
  approval.value?.reject?.();
  approval.value = undefined;
  pendingWrite.value = undefined;
  pendingWriteStatus.value = 'preview';
  draft.value = '';
  availableProviders.value = [];
  webChoice.value = undefined;
  providerCode.value = '';
  modelSearch.value = '';
  directoryVersion++;
  providerStatus.value = '';
  providersLoading.value = false;
  progress.value = '';
  streamingText.value = '';
  busy.value = false;
  open.value = false;
  settingsOpen.value = false;
}

async function refreshProviders() {
  const identity = activeContextKey();
  const version = ++directoryVersion;
  directoryFailed.value = false;
  providersLoading.value = true;
  providerStatus.value = '正在读取可用模型…';
  try {
    const providers = await loadAgentProviders(contextController.signal);
    if (identity !== activeContextKey() || version !== directoryVersion) return;
    availableProviders.value = providers;
    providerStatus.value =
      availableProviders.value.length > 0
        ? ''
        : '可选择本机 Codex，或在 AI 助手模型配置中启用网页模型。';
    if (!providerCode.value && !current.value) {
      const first = groups.value.find((group) => group.provider !== localCode)
        ?.options[0];
      providerCode.value = first?.provider ?? '';
      webChoice.value = first?.choice;
    } else if (!local.value && !webChoice.value) {
      webChoice.value = groups.value.find(
        (group) => group.provider === providerCode.value,
      )?.options[0]?.choice;
    }
  } catch {
    if (identity !== activeContextKey() || version !== directoryVersion) return;
    availableProviders.value = [];
    directoryFailed.value = true;
    providerStatus.value = '网页直连配置查询失败，请重新打开AI助手后重试';
  } finally {
    if (identity === activeContextKey() && version === directoryVersion)
      providersLoading.value = false;
  }
}

// 输入法确认候选时交给浏览器，Shift+Enter 保留换行。
function submitDraft(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  void send();
}

function openPanel() {
  open.value = true;
  if (
    props.accessToken &&
    !sessions.value.length &&
    !busy.value &&
    !warning.value
  )
    void history.transfer(true);
  if (!providersLoading.value && availableProviders.value.length === 0) {
    void refreshProviders();
  }
}

function activeContextKey() {
  return JSON.stringify([
    props.accessToken || '',
    props.userId || '',
    props.scopeKey || '',
    props.superAdmin === true,
  ]);
}

onMounted(() => {
  if (props.initiallyOpen) return openPanel();
  if (props.accessToken) void refreshProviders();
});

// 身份或租户/域变化时清除旧范围数据，并重新读取可用供应商。
watch(activeContextKey, (identity, previousIdentity) => {
  if (identity !== previousIdentity) {
    clearConversation();
    shared.value = true;
    if (props.accessToken) void refreshProviders();
  }
});

defineExpose({ clearConversation });

async function scrollToLatest(force = false) {
  if (force) followConnection.value = true;
  await nextTick();
  if (!followConnection.value) return;
  scrollArea.value?.scrollTo({
    top: scrollArea.value.scrollHeight,
    behavior: 'instant',
  });
}

const localNavigation = computed(
  () =>
    !!(
      shared.value &&
      props.navigation &&
      !image.value &&
      navigationTarget(draft.value)
    ),
);

async function send(answering = false) {
  if (busy.value && !answering) return adjustTask();
  if (reading.value || (image.value && pendingWrite.value)) return;
  const attachment = image.value;
  const attachments = images.value.slice();
  const content = draft.value.trim() || (attachment ? '请分析所附截图。' : '');
  if (!current.value && sessions.value.length >= 30) return;
  if (!content || busy.value || syncing.value || content.length > 4000) return;
  retry.value = '';

  const navigationOnly = !canChat.value;
  if (
    !pendingWrite.value &&
    navigationOnly &&
    (answering || !localNavigation.value)
  )
    return;
  // 调整草稿先作废旧审批，不能把新要求当作同意，也不能重复处理结果不确定的写入。
  if (
    pendingWrite.value &&
    pendingWriteStatus.value === 'preview' &&
    !['确认', '取消'].includes(content) &&
    approval.value?.reject &&
    canChat.value
  ) {
    approval.value.reject();
    approval.value = undefined;
    pendingWrite.value = undefined;
    traces.value = traces.value.map((entry) =>
      entry.status === 'preview' ? { ...entry, status: 'stopped' } : entry,
    );
  }
  expanded.value = false;
  modelOpen.value = false;
  draft.value = '';
  if (!pendingWrite.value) {
    if (anchor.value >= 0)
      past.value[anchor.value] = { plan: plan.value, entries: traces.value };
    anchor.value = messages.value.length;
    costEvents.value = [];
    plan.value = [];
    traces.value = [];
  }
  removeImage();
  messages.value.push({ content, role: 'User' });
  busy.value = true;
  const startingIdentity = activeContextKey();
  // 批准是对同一任务的续办，原页面守卫仍须核对身份、授权与最新取消信号。
  if (!pendingWrite.value || !turnController || stoppedTurn === turnSequence) {
    turnSequence++;
    turnController = new AbortController();
    taskStarted = performance.now();
    diagnostics.value = [];
    lifecycle('started');
  }
  const currentTurn = turnSequence;
  const signal = turnController.signal;
  const sameTurn = () =>
    currentTurn === turnSequence && startingIdentity === activeContextKey();
  const isStopped = () =>
    !sameTurn() || stoppedTurn === currentTurn || signal.aborted;
  if (!pendingWrite.value || !activeAuthorization) {
    activeAuthorization?.finish();
    activeAuthorization = createTaskAuthorization({
      global: () => globalAuthorization.value,
      scope: activeContextKey,
      signal,
      request: content,
      changed: (value) => { taskAutomatic.value = value; },
    });
  }
  const reportProgress = (value: string) => {
    if (!isStopped() && !adjustments.length)
      progress.value = value;
  };
  const reportTrace = (entry: AgentExecutionTrace) => {
    if (isStopped()) return;
    const previous = traces.value.findIndex(
      (item) => item.id === entry.id && item.skill === entry.skill,
    );
    if (previous === -1) {
      traces.value.push(entry);
    } else {
      traces.value[previous] = entry;
    }
    traces.value = traces.value.slice(-24);
  };
  const acceptResult = (result: AgentTurnResult) => {
    if (isStopped()) {
      if (sameTurn()) lifecycle('late_result');
      result.reject?.();
      return;
    }
    pendingWrite.value = result.pendingWrite;
    approval.value = result.pendingWrite ? result : undefined;
    pendingWriteStatus.value = 'preview';
    streamingText.value = '';
    messages.value.push(result.message);
  };
  try {
    await scrollToLatest(true);
    if (isStopped()) return;
    if (pendingWrite.value) {
      const pending = pendingWrite.value;
      if (content === '取消') {
        const preview = traces.value.findLast(
          (entry) => entry.status === 'preview',
        );
        if (preview) reportTrace({ ...preview, status: 'stopped' });
        approval.value?.reject?.();
        pendingWrite.value = undefined;
        approval.value = undefined;
        pendingWriteStatus.value = 'preview';
        messages.value.push({
          content: '已取消当前操作跟踪。',
          role: 'Assistant',
        });
      } else if (
        pendingWriteStatus.value === 'uncertain' &&
        content === '复查'
      ) {
        progress.value = '正在只读复查当前状态…';
        const verified = await pending.recheck();
        if (!isStopped()) {
          if (verified) {
            approval.value?.reject?.();
            approval.value = undefined;
            pendingWrite.value = undefined;
            pendingWriteStatus.value = 'preview';
            messages.value.push({
              content:
                '复查确认当前状态已达到目标；无法仅凭复查判断是否由本次提交完成。',
              role: 'Assistant',
              source: pending.source,
            });
          } else {
            messages.value.push({
              content:
                '复查未观察到目标状态，提交结果仍不确定。不会重复提交；可继续输入“复查”或“取消”。',
              role: 'Assistant',
              source: pending.source,
            });
          }
        }
      } else if (pendingWriteStatus.value === 'preview' && content === '确认') {
        // 发出请求前即锁定为不确定态；异常可能发生在提交前或提交后，均禁止自动重发。
        if (pending.confirmRemoval) {
          const approved = await pending.confirmRemoval();
          if (isStopped()) return;
          if (!approved) {
            approval.value?.reject?.();
            pendingWrite.value = undefined;
            approval.value = undefined;
            messages.value.push({
              role: 'Assistant',
              content: '已取消移除，没有提交变更。',
            });
            return;
          }
        }
        pendingWriteStatus.value = 'uncertain';
        progress.value = '正在执行并读回核验…';
        const approve = approval.value?.approve;
        if (!approve) throw Error('当前审批已失效');
        const result = await approve(signal, reportTrace);
        acceptResult(result);
      } else {
        messages.value.push({
          content:
            pendingWriteStatus.value === 'uncertain'
              ? '本次操作可能已经提交，不能重复确认。请输入“复查”读取当前状态，或输入“取消”结束跟踪。'
              : '操作尚未提交。请输入“确认”执行，或输入“取消”放弃。',
          role: 'Assistant',
        });
      }
    } else {
      progress.value = '正在保存问题…';
      await history.capture(true);
      if (isStopped()) return;
      acceptingChanges.value = !local.value && !attachment && !answering;
      const result = await runAgentTurn(
        messages.value,
        props.currentPath || '/',
        props.superAdmin === true,
        providerCode.value,
        reportProgress,
        signal,
        reportTrace,
        (text) => {
          if (!isStopped() && !adjustments.length) streamingText.value = text;
        },
        local.value ? localChat : undefined,
        {
          isStopped,
          measure: (sample) => {
            if (!sameTurn()) return;
            if (sample.kind === 'diagnostic') recordDiagnostic(sample);
            else costEvents.value.push(sample);
          },
          authorization: activeAuthorization,
          decisions:(items,waiting,invalidate)=>{
            if(!sameTurn())return;
            decisions.value=items;
            awaitingDecision.value=waiting;
            invalidateDecisions=invalidate;
          },
          answering,
          image: attachment || undefined,
          images: attachments,
          choice:
            chosen.value ??
            groups.value.find((group) => group.provider !== localCode)
              ?.options[0]?.choice,
          checkpoint: async (cancel) => {
            if (isStopped()) throw new DOMException('任务已停止', 'AbortError');
            await checkpoint(cancel ?? signal);
            if (isStopped()) throw new DOMException('任务已停止', 'AbortError');
          },
          takeAdjustments: () => isStopped() ? [] : adjustments.splice(0),
          navigationOnly,
          planPage:
            local.value && localPageTools.value && shared.value
              ? (input, cancel) => {
                  if (isStopped()) throw new DOMException('任务已停止', 'AbortError');
                  return planPage(input, cancel, chosen.value);
                }
              : undefined,
          mode: mode.value,
          directory: () =>
            !isStopped()
              ? (props.navigation?.directory?.() ?? [])
              : [],
          navigation: shared.value
            ? () =>
                shared.value && !isStopped()
                  ? props.navigation
                  : undefined
            : undefined,
          plan: (steps) => {
            if (isStopped()) return;
            if (plan.value.join('\n')===steps.join('\n')) return;
            plan.value = steps;
            if (steps.some(step=>step.startsWith('已核实 ')) && !syncing.value)
              void history.capture(true, steps);
          },
          retry: () => {
            if (!isStopped()) retry.value = content;
          },
        },
      );
      acceptResult(result);
    }
  } catch (error) {
    if (!isStopped()) {
      let errorMessage = error instanceof Error
        ? error.message
        : '任务执行失败，请稍后重试';
      if (!local.value && /所选.*模型.*(变化|失效|未启用)/.test(errorMessage))
        void refreshProviders();
      if (pendingWrite.value && pendingWriteStatus.value === 'uncertain') {
        const writeTrace = traces.value.findLast(
          (entry) => entry.status === 'preview',
        );
        if (writeTrace) reportTrace({ ...writeTrace, status: 'uncertain' });
        errorMessage =
          '本次提交或核验未得到确定结果，系统不会重复提交。请输入“复查”只读检查当前状态，或输入“取消”结束跟踪。';
      }
      messages.value.push({
        content: errorMessage,
        role: 'Assistant',
      });
    }
  } finally {
    if (!isStopped()) {
      if (!pendingWrite.value || pendingWriteStatus.value === 'uncertain') {
        lifecycle('settled');
        activeAuthorization?.finish();
      }
      clearAdjustments();
      busy.value = false;
      unpause();
      void history.capture();
      progress.value = '';
      streamingText.value = '';
      await scrollToLatest();
    }
  }
}
</script>

<template>
  <!-- 全站入口保持挂载，业务路由变化时不重置聊天记录。 -->
  <AgentFloatingWindow
    :inline="docked"
    :popup-body="popupBody"
    :expanded="open"
    :user-id="userId"
    :scope-key="scopeKey"
  >
    <button
      v-if="!open"
      class="agent-launcher"
      type="button"
      aria-label="展开AI助手"
      @click="openPanel"
    >
      AI助手
    </button>

    <section
      v-else
      class="agent-panel"
      :class="{ docked, detached: !!popupBody, 'page-sharing': shared }"
      aria-label="AI助手"
      @keydown.esc="closePanels"
    >
      <header class="agent-header">
        <div class="agent-actions">
          <Tooltip
            :title="expanded ? '关闭会话列表' : '打开会话列表'"
            v-bind="headerTip"
            ><button
              type="button"
              class="history-trigger"
              aria-label="会话列表"
              :aria-expanded="expanded"
              @click="
                expanded = !expanded;
                modelOpen = false;
              "
            >
              <IconifyIcon icon="lucide:panel-left" /></button
          ></Tooltip>
          <Tooltip
            title="AI 助手 · 查询数据、分析问题和操作页面"
            v-bind="headerTip"
            ><strong class="agent-title" tabindex="0">AI助手</strong></Tooltip
          >
          <Tooltip :title="currentTitle" v-bind="headerTip"
            ><span class="thread-title" tabindex="0">{{
              currentTitle
            }}</span></Tooltip
          >
        </div>
        <div class="agent-actions">
          <Tooltip
            v-if="docked || popupBody"
            title="返回悬浮窗"
            v-bind="headerTip"
            ><button type="button" aria-label="返回悬浮窗" @click="floating">
              <IconifyIcon icon="lucide:panels-top-left" /></button
          ></Tooltip>
          <Tooltip
            v-else-if="canDock"
            title="嵌入左侧并收缩菜单"
            v-bind="headerTip"
            ><button type="button" aria-label="嵌入左侧" @click="docked = true">
              <IconifyIcon icon="lucide:panel-left-open" /></button
          ></Tooltip>
          <Tooltip v-if="!popupBody" title="在独立窗口中打开" v-bind="headerTip"
            ><button type="button" aria-label="独立窗口" @click="detach">
              <IconifyIcon icon="lucide:external-link" /></button
          ></Tooltip>
          <Tooltip
            :title="
              busy
                ? '任务进行中，请先等待或停止'
                : pendingWrite
                  ? '请先处理待确认操作'
                  : sessions.length >= 30
                    ? '会话已满，请先删除一条'
                    : syncing
                      ? '正在保存会话'
                      : '新建会话'
            "
            v-bind="headerTip"
            ><button
              type="button"
              aria-label="新建会话"
              :disabled="
                busy || syncing || !!pendingWrite || sessions.length >= 30
              "
              @click="switchSession()"
            >
              <IconifyIcon icon="lucide:square-pen" /></button
          ></Tooltip>
          <Tooltip title="收起 AI 助手" v-bind="headerTip"
            ><button
              type="button"
              aria-label="收起AI助手"
              @click="open = false"
            >
              <IconifyIcon icon="lucide:minus" /></button
          ></Tooltip>
        </div>
      </header>
      <div v-if="navigation" class="page-options">
        <label
          class="page-toggle"
          :class="{
            sharing: shared,
            unsupported: shared && navigation.path && !associated,
          }"
          :title="help + (shared ? ' 点击关闭页面辅助。' : '')"
        >
          <input
            v-model="shared"
            type="checkbox"
            :disabled="!!pendingWrite || (busy && !shared)"
            :aria-label="
              shared ? assistance + '，点击关闭页面辅助' : assistance
            "
            :aria-description="help"
          />
          <IconifyIcon icon="lucide:mouse-pointer-click" />
          <span>{{ assistance }}</span>
        </label>
        <select
          v-model="mode"
          aria-label="界面操作模式"
          :disabled="busy || !!pendingWrite || !shared"
          @change="rememberMode"
        >
          <option value="fast">快速操作</option>
          <option value="human">模拟人操作</option>
        </select>
        <label data-agent-exclude class="authorization-toggle" title="仅自动授权任务范围内的普通操作；租户对象禁止操作，删除用户、租户站点、域名及其它高风险操作仍需人工确认。">
          <input v-model="globalAuthorization" type="checkbox" role="switch" aria-label="授权所有操作" :disabled="!userId" @change="changeGlobalAuthorization" />
          <span>授权所有操作</span>
        </label>
        <button v-if="busy && activeAuthorization" data-agent-exclude type="button" class="task-authorization" :aria-pressed="taskAutomatic" @click="taskAutomatic ? activeAuthorization.revoke() : activeAuthorization.grant()">
          {{ taskAutomatic ? '本任务自动授权中' : '仅授权本任务' }}
        </button>
      </div>
      <div v-if="notice" role="status">{{ notice }}</div>
      <section v-if="decisions.length" data-agent-exclude class="decision-list" aria-label="待确认事项">
        <strong>{{ awaitingDecision ? '等待你的决定，模型已暂停' : decisions.some(item => item.preference) ? '有选择待回复，其他工作可继续' : '有操作待确认，其他工作可继续' }}</strong>
        <article v-for="item in decisions" :key="item.id">
          <template v-if="item.preference">
            <b>{{ item.label }}</b>
            <p>3 分钟未回复，助手将自行判断下一步。选择仅表达偏好，不授予操作权限。</p>
            <button v-for="option in item.preference.options" :key="option" type="button"
              data-preference-option @click="choosePreference($event,item,option)">{{ option }}</button>
          </template>
          <template v-else>
          <b>{{ item.label }} · 尚未执行</b>
          <p>{{ item.description }}</p>
          <small>只允许当前对象和内容。状态改变后需要重新确认。</small>
          <div>
            <button type="button" @click="decide($event,item,'allow')">允许本次</button>
            <button type="button" @click="decide($event,item,'deny')">拒绝</button>
            <button v-if="!item.later" type="button" @click="decide($event,item,'later')">稍后处理</button>
            <span v-else>已暂缓</span>
            <button v-if="item.ordinary" type="button" @click="decide($event,item,'task')">允许并授权本任务普通操作</button>
          </div>
          </template>
        </article>
      </section>
      <div class="agent-workspace">
        <button
          v-if="expanded"
          class="drawer-shade"
          aria-label="关闭会话抽屉"
          type="button"
          @click="closePanels"
        ></button>
        <aside
          class="session-list"
          aria-label="会话历史"
          :class="{ revealed: expanded }"
        >
          <div class="thread-head">
            <b>会话</b><span>{{ channelSessions.length }}</span>
            <button
              type="button"
              title="刷新"
              aria-label="刷新会话"
              :disabled="syncing || busy || !!pendingWrite"
              @click="history.transfer(true)"
            >
              <IconifyIcon icon="lucide:refresh-cw" />
            </button>
            <button
              type="button"
              class="history-trigger"
              aria-label="关闭会话列表"
              @click="closePanels"
            >
              <IconifyIcon icon="lucide:x" />
            </button>
          </div>
          <small class="session-tools">仅保存在此浏览器</small>
          <label class="thread-search"
            ><IconifyIcon icon="lucide:search" /><input
              type="search"
              placeholder="搜索标题或消息"
              aria-label="搜索会话"
              v-model="query"
          /></label>
          <div class="thread-scroll">
            <div
              v-for="item in filtered"
              :key="item.id"
              class="thread"
              :class="{ active: current === item.id }"
            >
              <template v-if="editing && editing.id === item.id">
                <div class="thread-edit">
                  <input
                    v-if="editing.action === 'rename'"
                    v-model="editing.title"
                    aria-label="会话名称"
                    maxlength="64"
                    @keydown.enter.exact.prevent="
                      !$event.isComposing && history.confirm()
                    "
                    @keydown.esc.stop="history.cancel()"
                  />
                  <span v-else>删除“{{ item.title }}”及执行记录？</span>
                  <div class="thread-options">
                    <button type="button" @click="history.cancel()">
                      取消
                    </button>
                    <button
                      type="button"
                      :class="{ danger: editing.action === 'delete' }"
                      :disabled="
                        syncing ||
                        busy ||
                        (editing.action === 'rename' && !editing.title.trim())
                      "
                      @click="history.confirm()"
                    >
                      {{
                        editing.action === 'rename' ? '保存名称' : '确认删除'
                      }}
                    </button>
                  </div>
                </div>
              </template>
              <template v-else>
                <button
                  type="button"
                  class="thread-select"
                  :title="item.title"
                  :aria-label="item.title"
                  :aria-current="current === item.id"
                  :disabled="syncing || busy || !!pendingWrite"
                  @click="switchSession(item.id)"
                >
                  <span
                    ><IconifyIcon
                      v-if="item.pinned"
                      icon="lucide:pin"
                      aria-label="已置顶"
                    />{{ item.title }}</span
                  >
                  <small>{{
                    item.messages
                      .at(-1)
                      ?.content.replace(/^模型回复（未调用系统技能）：\s*/, '')
                      .slice(0, 90)
                  }}</small>
                </button>
                <button
                  type="button"
                  class="thread-more"
                  :aria-label="'更多操作 · ' + item.title"
                  :aria-expanded="menuId === item.id"
                  :disabled="syncing || busy || !!pendingWrite"
                  @click="
                    history.cancel();
                    menuId = menuId === item.id ? '' : item.id;
                  "
                >
                  <IconifyIcon icon="lucide:ellipsis" />
                </button>
                <div v-if="menuId === item.id" class="thread-options">
                  <button
                    type="button"
                    @click="
                      menuId = '';
                      history.manage(item.id, 'pin');
                    "
                  >
                    {{ item.pinned ? '取消置顶' : '置顶' }}
                  </button>
                  <button
                    type="button"
                    @click="
                      menuId = '';
                      history.manage(item.id, 'rename');
                    "
                  >
                    重命名
                  </button>
                  <button
                    type="button"
                    class="danger"
                    @click="
                      menuId = '';
                      history.manage(item.id, 'delete');
                    "
                  >
                    删除
                  </button>
                </div>
              </template>
            </div>
            <p v-if="!filtered.length" class="agent-hint">
              {{ query ? '暂无匹配会话' : '发送消息后，会话将保存在这里。' }}
            </p>
          </div>
        </aside>
        <div class="agent-conversation">
          <div v-if="warning" class="session-tools" role="alert">
            {{ warning }}
            <button
              type="button"
              :disabled="busy || syncing || !!pendingWrite"
              @click="history.transfer(true)"
            >
              重新加载
            </button>
          </div>
          <div
            ref="scrollArea"
            class="agent-messages"
            role="log"
            @scroll="trackScroll"
            aria-live="polite"
          >
            <section
              v-if="messages.length === 0 && (!local || ready)"
              class="agent-welcome"
            >
              <IconifyIcon icon="lucide:sparkles" aria-hidden="true" />
              <h3>今天想完成什么任务？</h3>
              <p>
                我可以查询授权数据、分析结果或准备操作预览。写入前会请你确认。
              </p>
            </section>
            <template v-for="(item, index) in messages" :key="index">
              <article
                class="agent-message"
                :class="item.role === 'User' ? 'from-user' : 'from-agent'"
              >
                <span class="agent-speaker">{{
                  item.role === 'User' ? '你' : 'AI助手'
                }}</span>
                <AgentQuestions
                  v-if="
                    item.questions &&
                    index === messages.length - 1 &&
                    hiddenQuestion !== index
                  "
                  :questions="item.questions"
                  :disabled="busy || syncing || !!draft.trim() || !!image"
                  @answer="answerChoice"
                  @dismiss="hiddenQuestion = index"
                />
                <p v-else>{{ item.content }}</p>
                <button
                  v-if="item.action"
                  type="button"
                  class="text-primary"
                  @click="item.action.open()"
                >
                  {{ item.action.label }}
                </button>
                <small v-if="item.source">数据来源：{{ item.source }}</small>
              </article>
              <div class="message-meta" :class="{ own: item.role === 'User' }">
                <time v-if="item.time">{{ item.time }}</time>
                <button
                  type="button"
                  aria-label="复制内容"
                  title="复制内容"
                  @click="copyMessage(index, $event)"
                >
                  <IconifyIcon
                    :icon="copied === index ? 'lucide:check' : 'lucide:copy'"
                    aria-hidden="true"
                  />
                </button>
                <span role="status" v-if="copied === index">已复制</span>
                <span v-if="copyFailed === index" role="alert"
                  >复制失败，请手动选择文字</span
                >
              </div>
              <div
                v-if="
                  activity[index]?.plan.length ||
                  activity[index]?.entries.length
                "
                class="agent-activity"
              >
                <details v-if="activity[index]?.plan.length">
                  <summary>
                    <IconifyIcon
                      class="step-icon"
                      icon="lucide:square-terminal"
                      aria-hidden="true"
                    />已规划 {{ activity[index].plan.length }} 步
                  </summary>
                  <ol>
                    <li v-for="(step, n) in activity[index].plan" :key="n">
                      {{ step }}
                    </li>
                  </ol>
                </details>
                <details
                  v-for="entry in traceGroups(activity[index]?.entries)"
                  :key="entry.id + ':' + entry.skill"
                  class="agent-step"
                  :data-state="entry.status"
                >
                  <summary>
                    <IconifyIcon
                      class="step-icon"
                      icon="lucide:square-terminal"
                      aria-hidden="true"
                    /><span>{{
                      operationLabels[entry.skill] ?? entry.source ?? '执行操作'
                    }}</span>
                    <span class="step-state">{{
                      stepStatus[entry.status]
                    }}</span>
                    <span v-if="entry.items.length>1" class="step-repeats">×{{entry.items.length}}</span>
                  </summary>
                  <ol v-if="entry.items.length>1">
                    <li v-for="step in entry.items" :key="step.id">
                      {{step.detail || step.source || stepStatus[step.status]}}<span v-if="step.count!==undefined"> · {{step.count}} 条</span>
                    </li>
                  </ol>
                  <small v-else>
                    {{entry.detail || entry.source || (props.superAdmin ? entry.skill : '当前任务')}}<span v-if="entry.count!==undefined"> · {{entry.count}} 条</span>
                  </small>
                </details>
              </div>
            </template>
            <article v-if="streamingText" class="agent-message from-agent">
              <span class="agent-speaker">AI助手</span>
              <p>{{ streamingText }}</p>
            </article>
            <LocalIssues
              v-if="
                local &&
                connectionHistory.length > 0 &&
                ((messages.length === 0 && !ready) ||
                  issues.length > 0 ||
                  waiting ||
                  connecting)
              "
              :history="connectionHistory"
              :confirmation="waiting ? localStatus : ''"
              :address="address"
              :issues="issues"
              :retry-at="retryAt"
              :waiting="waiting"
            />
            <small v-if="segments.length>1" data-agent-exclude role="status">已自动续办 · 第 {{segments.length}} 个模型会话，原任务与安全状态保留</small>
            <details v-if="cost.requests || diagnostics.length" class="text-muted-foreground text-xs" data-agent-exclude="cost">
              <summary>本轮 {{cost.requests}} 次请求 · {{(cost.modelMs/1000).toFixed(1)}} 秒模型耗时 · {{cost.measured ? (cost.input+cost.output).toLocaleString()+' Token' : '用量未返回'}}</summary>
              <div>已计量 {{cost.measured}}/{{cost.requests}}，输入 {{cost.input}}（缓存命中 {{cost.hitSamples ? cost.hit : '未知'}}），输出 {{cost.output}}，请求 {{cost.bytes}} 字节。工具 {{cost.tools}} 次，耗时 {{(cost.toolMs/1000).toFixed(1)}} 秒，失败 {{cost.failedTools}} 次，恢复 {{cost.recoveries}} 次。</div>
              <ol v-if="segments.length>1" aria-label="模型会话用量">
                <li v-for="(part,index) in segments" :key="index">第 {{index+1}} 段 · {{part.requests}} 次请求 · {{(part.modelMs/1000).toFixed(1)}} 秒模型耗时 · {{part.measured ? (part.input+part.output).toLocaleString()+' Token' : '用量未返回'}}</li>
              </ol>
              <ol v-if="diagnostics.length" aria-label="本轮诊断">
                <li v-for="(entry, index) in diagnostics" :key="index">{{ entry }}</li>
              </ol>
            </details>
            <p
              v-if="busy && !streamingText"
              class="agent-progress"
              role="status"
            >
              <span>{{ statusText }}</span
              ><small v-if="elapsed >= 3">{{ elapsed }} 秒</small>
            </p>
            <div
              v-if="!busy && (retry || pendingWrite)"
              class="run-buttons inline-actions"
            >
              <button
                v-if="retry && !busy"
                type="button"
                :disabled="syncing || !canChat"
                @click="
                  draft = retry;
                  send();
                "
              >
                重试只读任务
              </button>
              <template v-if="pendingWrite">
                <button
                  type="button"
                  :disabled="syncing || !!draft.trim()"
                  @click="
                    draft =
                      pendingWriteStatus === 'uncertain' ? '复查' : '确认';
                    send();
                  "
                >
                  {{ pendingWriteStatus === 'uncertain' ? '复查' : '确认' }}
                </button>
                <button
                  type="button"
                  :disabled="syncing || !!draft.trim()"
                  @click="
                    draft = '取消';
                    send();
                  "
                >
                  取消
                </button>
              </template>
            </div>
          </div>

          <div v-if="busy && !pendingWrite" class="run-buttons">
            <button type="button" @click="paused ? unpause() : (paused = true)">
              {{ paused ? '继续任务' : '下一步前暂停' }}
            </button>
          </div>
          <div
            v-if="local && providerUnavailable && !providersLoading"
            class="session-tools"
            role="alert"
          >
            所选模型在当前范围不可用，请重新选择模型。
          </div>
          <div class="model-bar">
            <button
              type="button"
              :title="modelLabel"
              class="model-trigger"
              aria-label="模型与连接"
              :aria-expanded="modelOpen"
              @click="modelOpen = !modelOpen"
            >
              <IconifyIcon icon="lucide:cpu" /><span>{{ modelLabel }}</span
              ><small v-if="local && ready"
                >· {{ effortNames[effort] ?? effort }}</small
              ><IconifyIcon
                :icon="modelOpen ? 'lucide:chevron-down' : 'lucide:chevron-up'"
              />
            </button>
            <button
              v-if="modelWarning"
              type="button"
              class="model-warning"
              aria-live="polite"
              @click="handleModelWarning"
            >
              {{ modelWarning }}
            </button>
            <small v-if="syncing">保存中</small>
            <Tooltip v-if="configurationComponent" title="模型配置">
              <button
                type="button"
                aria-label="模型配置"
                @click="
                  popupBody && floating();
                  settingsOpen = true;
                "
              >
                <IconifyIcon icon="lucide:settings" aria-hidden="true" />
              </button>
            </Tooltip>
          </div>
          <div v-show="modelOpen" class="model-options">
            <div class="agent-provider model-picker">
              <input
                v-model="modelSearch"
                type="search"
                aria-label="搜索模型"
                placeholder="搜索供应商、别名或模型 ID"
                @keydown.esc.stop="modelSearch = ''"
              />
              <button
                type="button"
                :disabled="providersLoading || busy || !!pendingWrite"
                @click="refreshProviders"
              >
                刷新目录
              </button>
              <select
                :value="choiceKey"
                @change="
                  chooseModel(($event.target as HTMLSelectElement).value)
                "
                :disabled="
                  busy ||
                  !!pendingWrite ||
                  syncing ||
                  providersLoading ||
                  connecting
                "
                :size="
                  Math.min(
                    6,
                    Math.max(
                      3,
                      matches.reduce((n, g) => n + g.options.length + 1, 1),
                    ),
                  )
                "
                aria-label="选择模型"
              >
                <option v-if="providerUnavailable" :value="choiceKey" disabled>
                  {{ modelLabel }}
                </option>
                <option v-if="!modelSearch.trim()" value="">请选择模型</option>
                <optgroup
                  v-for="group in matches"
                  :key="group.provider"
                  :label="group.label"
                >
                  <option
                    v-for="item in group.options"
                    :key="item.key"
                    :value="item.key"
                  >
                    {{ item.title }}{{ item.isDefault ? '（默认）' : '' }}
                  </option>
                </optgroup>
              </select>
              <small v-if="!matches.length">没有匹配的模型</small>
              <template v-if="local && !ready">
                <ConnectorDownload /><CopyLocalSkill />
              </template>
              <small v-if="!local && providerStatus">{{
                providerStatus
              }}</small>
            </div>
            <div
              v-if="local"
              class="agent-provider local-provider"
              :class="{ 'local-offline': !ready }"
            >
              <template v-if="ready">
                <div class="local-model-row">
                  <ConnectorDownload /><CopyLocalSkill
                    :model="model"
                    :effort="effort"
                  />
                </div>
                <select
                  v-model="effort"
                  aria-label="思考深度"
                  :disabled="busy || connecting || !!pendingWrite"
                >
                  <option
                    v-for="level in selected?.efforts"
                    :key="level"
                    :value="level"
                  >
                    {{ effortNames[level] ?? level }}
                  </option>
                </select>
              </template>
              <button
                v-if="!connecting && (!automatic || ready)"
                type="button"
                class="text-primary"
                :disabled="busy || !!pendingWrite"
                @click="connect()"
              >
                {{ ready ? '刷新模型' : '重新连接' }}
              </button>
              <button
                v-if="automatic || connecting || ready"
                type="button"
                :disabled="busy || !!pendingWrite"
                @click="disconnect"
              >
                {{ ready ? '断开' : '停止连接' }}
              </button>
              <button
                type="button"
                class="address-button"
                :disabled="busy || !!pendingWrite"
                :aria-expanded="addressVisible"
                title="连接地址"
                aria-label="连接地址"
                @click="
                  addressDraft = address;
                  addressWarning = '';
                  addressVisible = !addressVisible;
                "
              >
                <IconifyIcon icon="lucide:network" aria-hidden="true" />
              </button>
              <small v-if="latestStatus" role="status">{{
                latestStatus
              }}</small>
            </div>

            <form
              v-if="local && addressVisible"
              class="agent-provider local-address"
              @submit.prevent="applyAddress"
            >
              <label for="connection-address">连接地址</label>
              <input
                id="connection-address"
                v-model="addressDraft"
                type="text"
                maxlength="80"
                :disabled="busy || !!pendingWrite"
                @input="addressWarning = ''"
              />
              <button
                class="text-primary"
                :disabled="busy || !!pendingWrite"
                type="submit"
              >
                连接
              </button>
              <div class="address-help">
                <span role="status">{{ addressWarning || addressHelp }}</span>
                <button
                  type="button"
                  class="text-primary"
                  @click="addressDraft = localAddress"
                >
                  恢复本机
                </button>
              </div>
            </form>
          </div>
          <div v-if="image || imageError || reading" class="paste-preview">
            <div v-for="(url, index) in images" :key="index" class="screenshot">
              <img :src="url" :alt="'待发送截图 ' + (index + 1)" />
              <button
                type="button"
                :aria-label="'移除截图 ' + (index + 1)"
                @click="images.splice(index, 1)"
              >
                ×
              </button>
            </div>
            <span role="status">{{
              imageError ||
              (reading
                ? '正在读取图片'
                : '发送后仅供当前模型本轮分析，每张不超过 1 MB')
            }}</span>
            <button
              v-if="imageError"
              type="button"
              aria-label="清除提示"
              @click="imageError = ''"
            >
              ×
            </button>
          </div>
          <form class="agent-compose" @submit.prevent="send()">
            <textarea
              v-model="draft"
              aria-label="输入任务"
              maxlength="4000"
              :placeholder="
                acceptingChanges
                  ? '补充要求，回车调整当前任务…'
                  : pendingWrite && pendingWriteStatus === 'preview'
                    ? '可补充要求，发送后原确认失效…'
                    : messages.at(-1)?.questions?.length
                      ? '可直接输入其他要求…'
                      : '输入任务或粘贴截图…'
              "
              rows="1"
              @paste="paste"
              @keydown.enter.exact="submitDraft"
            ></textarea>
            <button
              v-if="acceptingChanges && draft.trim()"
              type="button"
              @click="adjustTask"
              aria-label="发送调整"
              title="发送调整"
              :disabled="reading || !!image"
            >
              <IconifyIcon icon="lucide:arrow-up" aria-hidden="true" />
            </button>
            <Tooltip
              :title="busy ? '停止当前任务' : '发送'"
              v-bind="headerTip"
              placement="top"
            >
              <button
                :type="busy ? 'button' : 'submit'"
                :aria-label="busy ? '停止当前任务' : '发送'"
                :class="{ 'agent-stop': busy, 'is-paused': paused }"
                :disabled="
                  !busy &&
                  (syncing ||
                    reading ||
                    (!draft.trim() && !image) ||
                    (!pendingWrite && !canChat && !localNavigation))
                "
                @click="busy && stop($event)"
              >
                <span v-if="busy" class="stop-square" aria-hidden="true"></span>
                <IconifyIcon v-else icon="lucide:arrow-up" aria-hidden="true" />
              </button>
            </Tooltip>
          </form>
          <button
            v-if="messages.length"
            type="button"
            class="agent-new-thread"
            :disabled="
              busy || syncing || !!pendingWrite || sessions.length >= 30
            "
            @click="switchSession()"
          >
            <IconifyIcon icon="lucide:plus" aria-hidden="true" /> 新对话
          </button>
        </div>
      </div>
    </section>
  </AgentFloatingWindow>
  <component
    v-if="settingsOpen && configurationComponent"
    :is="configurationComponent"
    data-agent-exclude="model-settings"
    @close="settingsOpen = false"
    @saved="refreshProviders"
  />
</template>

<style scoped>
/* 悬浮入口与侧栏始终留在业务布局之上，不占用页面路由。 */
.agent-launcher {
  border: 0;
  border-radius: 62.4375rem;
  background: hsl(var(--primary));
  color: hsl(var(--primary-foreground));
  padding: 0.875rem 1.125rem;
  box-shadow: 0 0.375rem 1.25rem #0003;
  cursor: pointer;
}
.decision-list {
  max-height: 32vh;
  overflow: auto;
  padding: .75rem;
  border-block: thin solid hsl(var(--border));
  overflow-wrap: anywhere;
  background: hsl(var(--card));
}
.decision-list article { padding-block: .5rem; white-space: pre-wrap; }
.decision-list button { padding: .3rem .55rem; margin: .35rem .35rem 0 0; border: 1px solid currentColor; border-radius: .35rem; }
.agent-panel {
  container: assistant / inline-size;
  font-size: 0.8125rem;
  line-height: 1.5;
  display: flex;
  flex-direction: column;
  width: min(
    var(--floating-width, 26.25rem),
    calc(var(--admin-interface-viewport-width, 100vw) - 3rem)
  );
  height: min(
    var(
      --floating-height,
      calc(var(--admin-interface-viewport-height, 100dvh) * 0.9)
    ),
    calc(var(--admin-interface-viewport-height, 100dvh) - 3rem)
  );
  overflow: hidden;
  border: thin solid hsl(var(--border));
  border-radius: 0.875rem;
  color: hsl(var(--foreground));
  background: hsl(var(--card));
  box-shadow: 0 0.625rem 2.1875rem #0003;
}
.agent-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 0.875rem 0.75rem 2.75rem;
  border-bottom: thin solid hsl(var(--border));
}
.agent-header > div:first-child {
  min-width: 0;
  flex: 1;
}
.agent-header small,
.agent-message small {
  color: hsl(var(--muted-foreground));
}
.agent-actions {
  display: flex;
  gap: 0.25rem;
  align-items: center;
}
.agent-actions button {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  font-size: 1rem;
  color: hsl(var(--muted-foreground));
  background: transparent;
  border: 0;
  border-radius: 0.5rem;
  cursor: pointer;
}
.agent-actions button:hover,
.agent-actions button:focus-visible {
  color: hsl(var(--primary));
  background: hsl(var(--primary) / 12%);
}
.agent-provider {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  padding: 0.5rem 1rem;
  font-size: 0.75rem;
  border-bottom: thin solid hsl(var(--border));
}
.agent-provider select {
  min-width: 0;
  flex: 1;
  border: thin solid hsl(var(--border));
  border-radius: 0.375rem;
  padding: 0.25rem;
}
.local-model-row {
  display: flex;
  flex: 1 0 100%;
  min-width: 0;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.agent-provider small {
  flex-basis: 100%;
  color: hsl(var(--muted-foreground));
}
.address-button {
  font-size: 1rem;
  color: hsl(var(--primary));
}
.local-address input {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: thin solid hsl(var(--border));
  border-radius: 0.25rem;
  padding: 0.25rem;
}
.agent-provider select {
  min-width: 6rem;
}
.address-help {
  display: flex;
  gap: 0.5rem;
  flex-basis: 100%;
  color: hsl(var(--muted-foreground));
}
.local-offline {
  flex-wrap: nowrap;
  padding-block: 0.375rem;
}
.local-offline small {
  order: -1;
  flex: 1;
  min-width: 0;
  font-size: inherit;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
.local-offline button {
  flex: none;
  color: hsl(var(--primary));
}
.agent-messages {
  flex: 1;
  overflow-y: auto;
  padding: 1rem;
}
.agent-hint {
  font-size: 0.8125rem;
  line-height: 1.55;
  color: hsl(var(--muted-foreground));
}
.agent-message {
  margin-bottom: 0.875rem;
  padding: 0.625rem 0.75rem;
  border-radius: 0.625rem;
  background: hsl(var(--muted));
  overflow-wrap: anywhere;
}
.agent-message.from-user {
  background: hsl(var(--primary) / 12%);
}
.agent-message p {
  margin: 0.25rem 0;
  white-space: pre-wrap;
}
.agent-speaker {
  font-size: 0.75rem;
  font-weight: 700;
}
.agent-progress {
  color: hsl(var(--primary));
}
.agent-compose button.agent-stop {
  position: relative;
  background: hsl(var(--foreground));
  color: hsl(var(--background));
  border-radius: 50%;
}
.agent-stop::before {
  content: '';
  position: absolute;
  inset: 0.15rem;
  border: 0.125rem solid hsl(var(--background) / 30%);
  border-top-color: currentColor;
  border-right-color: currentColor;
  border-radius: 50%;
  pointer-events: none;
}
@media (prefers-reduced-motion: no-preference) {
  .agent-stop::before {
    animation: agent-running 1.25s linear infinite;
  }
  .agent-stop.is-paused::before {
    animation-play-state: paused;
  }
}
@keyframes agent-running {
  to {
    transform: rotate(1turn);
  }
}
.stop-square {
  width: 0.875rem;
  height: 0.875rem;
  background: currentColor;
  border-radius: 0.125rem;
}
.agent-compose {
  display: flex;
  gap: 0.5rem;
  padding: 0.75rem;
  border-top: thin solid hsl(var(--border));
}
.agent-provider select,
.agent-compose textarea {
  min-width: 0;
  background: hsl(var(--background));
}
.agent-compose textarea {
  flex: 1;
  field-sizing: content;
  resize: none;
  box-sizing: border-box;
  min-height: 2.25rem;
  max-height: 3.5rem;
  overflow-y: auto;
  line-height: 1.25rem;
  font-size: 0.8125rem;
  border: thin solid hsl(var(--border));
  border-radius: 0.5rem;
  padding: 0.4375rem 0.5rem;
}
.agent-compose button {
  display: grid;
  place-items: center;
  flex: 0 0 2.25rem;
  height: 2.25rem;
  font-size: 1rem;
  white-space: nowrap;
  align-self: flex-end;
  border: 0;
  border-radius: 0.5rem;
  background: hsl(var(--primary));
  color: hsl(var(--primary-foreground));
  padding: 0;
  cursor: pointer;
}
.agent-compose button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.agent-header {
  flex: none;
  gap: 0.375rem;
  padding: 0.55rem 0.625rem 0.55rem 2.75rem;
}
.agent-title {
  font-size: 0.875rem;
  white-space: nowrap;
}
.thread-title {
  padding-inline-start: 0.625rem;
  margin-inline-start: 0.375rem;
  min-width: 0;
  color: hsl(var(--muted-foreground));
}
.thread-title,
.thread-select span,
.thread-select small,
.model-trigger span {
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.agent-actions button,
.thread-more,
.thread-head button {
  flex-shrink: 0;
}
.page-options {
  flex-wrap: wrap;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  padding-inline: 0.75rem;
  gap: 0.375rem;
}
.page-options select {
  background: hsl(var(--muted));
  color: inherit;
  font-size: 0.75rem;
  border-radius: 0.375rem;
  padding: 0.25rem;
}
.authorization-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin-inline-start: auto;
  font-size: 0.75rem;
  cursor: pointer;
  white-space: nowrap;
}
.authorization-toggle input {
  appearance: none;
  position: relative;
  inline-size: 1.75rem;
  block-size: 1rem;
  border: 1px solid hsl(var(--border));
  border-radius: 1rem;
  background: hsl(var(--muted));
  cursor: pointer;
}
.authorization-toggle input::before {
  content: '';
  position: absolute;
  inset-block-start: 0.0625rem;
  inset-inline-start: 0.0625rem;
  inline-size: 0.75rem;
  block-size: 0.75rem;
  border-radius: 50%;
  background: hsl(var(--foreground));
}
.authorization-toggle input:checked { background: hsl(var(--primary)); }
.authorization-toggle input:checked::before {
  inset-inline-start: 0.8125rem;
  background: hsl(var(--primary-foreground));
}
.authorization-toggle input:focus-visible { outline: 2px solid hsl(var(--ring)); }
.task-authorization {
  font-size: 0.75rem;
  padding: 0.2rem 0.4rem;
  color: hsl(var(--primary));
  border: 1px solid hsl(var(--border));
  border-radius: 0.375rem;
}
.page-toggle span {
  overflow: hidden;
  text-overflow: ellipsis;
}
.page-toggle {
  max-width: 100%;
  display: flex;
  align-self: flex-start;
  margin: 0.375rem 0;
  align-items: center;
  gap: 0.25rem;
  cursor: pointer;
  border-radius: 1rem;
  padding: 0.25rem 0.5rem;
  font-size: 0.75rem;
  color: hsl(var(--muted-foreground));
  background: hsl(var(--muted));
  white-space: nowrap;
}
.page-toggle input {
  position: absolute;
  opacity: 0;
  width: 1rem;
  height: 1rem;
  cursor: pointer;
}
.page-toggle:focus-within {
  outline: thin solid hsl(var(--primary));
}
.page-toggle.sharing {
  color: #146534;
  background: #22c55e20;
}
.page-toggle.unsupported {
  color: #994300;
  background: #f9731620;
}
:global(.dark .page-toggle.sharing) {
  color: #86efac;
}
:global(.dark .page-toggle.unsupported) {
  color: #fdba74;
}
.agent-panel.docked,
.agent-panel.detached {
  width: 100%;
  height: 100dvh;
  border-radius: 0;
  box-shadow: none;
}
.agent-panel.docked.page-sharing {
  z-index: 2100;
}
.agent-panel.docked {
  position: fixed;
  z-index: 1100;
  inset: 0 auto auto 0;
  width: 23rem;
  height: var(--admin-interface-viewport-height, 100dvh);
}
.docked .agent-header,
.detached .agent-header {
  padding-left: 0.625rem;
}
.agent-workspace {
  display: flex;
  position: relative;
  min-height: 0;
  flex: 1;
}
.agent-conversation {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.session-list {
  background: hsl(var(--card));
  border-inline-end: thin solid hsl(var(--border));
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 0 0 15rem;
  padding: 0.75rem;
  gap: 0.65rem;
}
.thread-head,
.model-bar,
.thread-options,
.run-buttons,
.thread-search,
.session-tools {
  display: flex;
  align-items: center;
  gap: 0.375rem;
}
.thread-head b {
  font-size: 0.875rem;
}
.thread-head span {
  font-size: 0.75rem;
  color: hsl(var(--muted-foreground));
  margin-inline-end: auto;
}
.thread-head button,
.thread-more,
.model-bar button {
  display: flex;
  align-items: center;
  justify-content: center;
  color: hsl(var(--muted-foreground));
  border-radius: 0.375rem;
  min-height: 1.75rem;
  min-width: 1.75rem;
}
.thread-search,
.thread-edit input {
  border: thin solid hsl(var(--border));
  border-radius: 0.5rem;
  background: hsl(var(--background));
  padding: 0.4rem 0.55rem;
}
.thread-search:focus-within {
  border-color: hsl(var(--primary));
}
.thread-search input {
  background: transparent;
  outline: none;
  min-width: 0;
  flex: 1;
}
.thread-scroll {
  overflow-y: auto;
  min-height: 0;
  flex: 1;
}
.thread {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.25rem;
  padding: 0.5rem 0.375rem 0.5rem 0.625rem;
  border-radius: 0.5rem;
  margin-bottom: 0.25rem;
}
.thread-select {
  text-align: left;
  min-width: 0;
  line-height: 1.6;
}
.thread-select span {
  font-weight: 500;
}
.thread-select small {
  font-size: 0.75rem;
  color: hsl(var(--muted-foreground));
}
.thread-select span :deep(svg) {
  display: inline-block;
  margin-right: 0.25rem;
  vertical-align: middle;
}
.thread:hover,
.thread-head button:hover,
.model-bar button:hover,
.thread-more:hover,
.thread-options button:hover {
  background: hsl(var(--muted));
}
.thread.active {
  background: hsl(var(--primary) / 10%);
  color: hsl(var(--primary));
}
.thread-options,
.thread-edit {
  grid-column: 1/-1;
  overflow-wrap: anywhere;
}
.thread-edit input {
  width: 100%;
  color: hsl(var(--foreground));
}
.thread-options {
  justify-content: flex-end;
  font-size: 0.75rem;
  gap: 0.125rem;
  margin-top: 0.25rem;
}
.thread-options button {
  padding: 0.25rem 0.375rem;
  border-radius: 0.375rem;
}
.thread-options .danger {
  color: hsl(var(--destructive));
}
.agent-panel button:disabled {
  opacity: 0.5;
  cursor: default;
}
.session-tools {
  padding: 0.5rem 0.75rem;
  color: hsl(var(--muted-foreground));
  font-size: 0.75rem;
}
.session-tools button {
  color: hsl(var(--primary));
  flex: none;
}
.agent-message {
  font-size: 0.875rem;
  line-height: 1.65;
  background: transparent;
  padding: 0;
  margin: 0;
}
.agent-message.from-user {
  background: hsl(var(--muted));
  padding: 0.55rem 0.875rem;
  margin-left: auto;
  width: fit-content;
  max-width: 88%;
  border-radius: 1.2rem;
}
.agent-speaker {
  display: none;
}
.message-meta,
.paste-preview,
.agent-progress {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: hsl(var(--muted-foreground));
}
.message-meta {
  font-size: 0.75rem;
  margin: 0.35rem 0 0.9rem;
}
.message-meta.own {
  justify-content: flex-end;
}
.message-meta button {
  display: inline-flex;
  font-size: 0.9rem;
  padding: 0.15rem;
}
.message-meta button:hover {
  color: hsl(var(--foreground));
}
.screenshot {
  position: relative;
  flex: none;
}
.screenshot button {
  position: absolute;
  top: 0;
  right: 0;
  border-radius: 50%;
  line-height: 1;
  width: 1.25rem;
  height: 1.25rem;
  background: hsl(var(--foreground));
  color: hsl(var(--background));
}
.paste-preview {
  flex-wrap: wrap;
  max-height: 9rem;
  overflow: auto;
  font-size: 0.75rem;
  padding: 0.375rem 0.75rem;
}
.paste-preview img {
  width: 3.5rem;
  height: 3.5rem;
  object-fit: contain;
  border-radius: 0.5rem;
}
.paste-preview button {
  font-size: 1.2rem;
  margin-left: auto;
}
.agent-progress span {
  font-weight: 500;
  font-size: 0.875rem;
}
.agent-progress small {
  font-size: 0.75rem;
}
@media (prefers-reduced-motion: no-preference) {
  .agent-progress span {
    animation: agent-thinking 1.8s ease-in-out infinite;
  }
}
@keyframes agent-thinking {
  50% {
    opacity: 0.55;
  }
}
.agent-message small,
.agent-activity small {
  font-size: 0.75rem;
  line-height: 1.5;
}
.agent-progress,
.agent-activity,
.run-buttons,
.model-bar {
  font-size: 0.75rem;
  line-height: 1.5;
}
.agent-activity {
  color: hsl(var(--muted-foreground));
  margin: 0 0 0.75rem 0.375rem;
  overflow-wrap: anywhere;
}
.agent-activity details {
  padding: 0.32rem 0;
}
.agent-activity summary {
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  list-style: none;
}
.agent-activity summary:hover {
  color: hsl(var(--foreground));
}
.agent-activity summary::after {
  content: '›';
  transition: transform 0.15s;
}
.agent-activity details[open] summary::after {
  transform: rotate(90deg);
}
.agent-activity ol {
  list-style: decimal;
  padding: 0.25rem 0 0.25rem 1.125rem;
}
.step-icon {
  flex: none;
  font-size: 0.875rem;
}
.agent-step[data-state='running'],
.agent-step[data-state='preview'] {
  color: hsl(var(--primary));
}
.agent-step[data-state='failed'],
.agent-step[data-state='uncertain'] {
  color: hsl(var(--destructive));
}
.step-repeats {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  padding: 0 0.35rem;
  border-radius: 0.375rem;
  background: hsl(var(--muted));
}
.step-state {
  white-space: nowrap;
}
.agent-messages .inline-actions {
  justify-content: flex-start;
  padding: 0;
}
.agent-messages .inline-actions button:first-child {
  background: hsl(var(--primary));
  color: hsl(var(--primary-foreground));
}
.run-buttons {
  justify-content: flex-end;
  padding: 0.375rem 0.75rem;
}
.run-buttons button {
  padding: 0.25rem 0.5rem;
  border: thin solid hsl(var(--border));
  border-radius: 0.375rem;
}
.agent-conversation .agent-messages {
  min-height: 3rem;
  overflow: auto;
  padding: 0.875rem;
}
.model-bar {
  padding: 0.25rem 0.75rem;
  border-top: thin solid hsl(var(--border));
  color: hsl(var(--muted-foreground));
}
.model-bar .model-trigger {
  justify-content: flex-start;
  gap: 0.375rem;
  min-width: 0;
  padding: 0 0.375rem;
  margin-right: auto;
}
.model-bar .model-warning {
  color: hsl(var(--destructive));
  height: auto;
  white-space: normal;
  text-align: left;
  margin-right: auto;
}
.model-trigger small {
  white-space: nowrap;
  font-size: inherit;
}
.model-options {
  max-height: 42%;
  overflow: auto;
  flex-shrink: 0;
  background: hsl(var(--muted) / 28%);
}
.agent-welcome {
  margin: auto;
  max-width: 20rem;
  padding: 1.5rem 1rem;
  text-align: center;
  line-height: 1.65;
  color: hsl(var(--muted-foreground));
}
.agent-welcome > svg {
  margin: 0 auto 0.75rem;
  color: hsl(var(--primary));
  font-size: 1.6rem;
}
.agent-welcome h3 {
  margin: 0 0 0.5rem;
  font-size: 1.05rem;
  font-weight: 600;
  color: hsl(var(--foreground));
}
.agent-new-thread {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  margin: 0 auto 0.625rem;
  padding: 0.25rem 0.625rem;
  border-radius: 0.5rem;
  color: hsl(var(--muted-foreground));
}
.agent-new-thread:hover:not(:disabled) {
  color: hsl(var(--primary));
  background: hsl(var(--muted));
}
.agent-compose {
  padding: 0.25rem 0.75rem 0.625rem;
  border: 0;
}
.drawer-shade,
.agent-panel .history-trigger {
  display: none;
}
@container assistant (width < 42rem) {
  .agent-panel .history-trigger {
    display: grid;
    place-items: center;
  }
  .session-list {
    display: none;
  }
  .session-list.revealed {
    display: flex;
    position: absolute;
    inset: 0 auto 0 0;
    width: min(18rem, 90%);
    z-index: 3;
    box-shadow: 0.25rem 0 1.25rem hsl(var(--foreground) / 10%);
  }
  .drawer-shade {
    display: block;
    position: absolute;
    inset: 0;
    z-index: 2;
    background: hsl(var(--foreground) / 16%);
  }
}
@container assistant (width < 24rem) {
  .thread-title,
  .agent-title {
    display: none;
  }
}
.model-picker input {
  min-width: 0;
  flex: 1;
  border: thin solid hsl(var(--border));
  background: hsl(var(--background));
  border-radius: 0.375rem;
  padding: 0.375rem 0.5rem;
}
.model-picker option {
  padding: 0.25rem 0.5rem;
}
.model-picker select {
  flex: 1 0 100%;
  width: 100%;
  max-width: 100%;
  font-size: 0.8125rem;
}
.model-picker button {
  color: hsl(var(--primary));
}
</style>
