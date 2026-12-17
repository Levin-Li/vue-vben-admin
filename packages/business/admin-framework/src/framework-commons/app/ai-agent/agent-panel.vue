<script lang="ts" setup>
import type {
  AgentAvailableProvider,
  AgentExecutionTrace,
  AgentMessage,
  AgentTurnResult,
  AgentWriteContinuation,
} from './chat';
import type { PendingAgentWrite } from './skills';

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

import { useHistory } from './history';
import { pageTitle, type Navigation } from './page';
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
import { agentProviderPreset } from './provider-presets';
import { confirmAgentWrite } from './skills';

const props = defineProps<{
  accessToken?: null | string;
  currentPath?: string;
  navigation?: Navigation;
  scopeKey?: string;
  superAdmin?: boolean;
  userId?: string;
}>();
const effortNames: Record<string, string> = {
  none: '直接回答',
  minimal: '简短',
  low: '快速',
  medium: '标准',
  high: '深入',
  xhigh: '更深入',
  max: '最深入',
};
const reportSteps: Record<string, string> = {
  'com.levin.oak.base.report.catalog': '查看报表可用数据',
  'com.levin.oak.base.report.find': '查找报表',
  'com.levin.oak.base.report.create': '创建报表',
  'com.levin.oak.base.report.edit': '修改报表',
};
const open = ref(false);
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
function applyAddress() {
  const next = addressDraft.value.trim().replace(/\/$/, '');
  if (!validConnectorAddress(next)) {
    addressWarning.value =
      '请粘贴助手窗口复制的地址，例如 https://192.168.1.20:17653';
    return;
  }
  addressWarning.value = '';
  addressVisible.value = false;
  if (next !== address.value) {
    history.select();
    draft.value = '';
    shared.value = false;
    streamingText.value = '';
  }
  void switchAddress(next);
}
const local = computed(() => providerCode.value === localCode);
const canChat = computed(() =>
  local.value
    ? ready.value && !connecting.value
    : !providersLoading.value &&
      availableProviders.value.length > 0 &&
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
  history.select();
  draft.value = '';
  shared.value = false;
  streamingText.value = '';
  addressVisible.value = false;
  if (enabled) void connect();
  else disconnect();
});
const availableProviders = ref<AgentAvailableProvider[]>([]);
const providerUnavailable = computed(
  () =>
    !local.value &&
    Boolean(providerCode.value) &&
    !availableProviders.value.some(
      (item) => item.providerCode === providerCode.value,
    ),
);
const providerStatus = ref('');
const providersLoading = ref(false);
const busy = ref(false);
const progress = ref('');
const streamingText = ref('');
const messages = ref<AgentMessage[]>([]);
const pendingWrite = ref<PendingAgentWrite>();
const continuation = shallowRef<AgentWriteContinuation>();
const traces = ref<AgentExecutionTrace[]>([]);
const history = useHistory(messages, traces, local);
const {
  channelSessions,
  filtered,
  expanded,
  query,
  syncing,
  warning,
  current,
  sessions,
} = history;
const shared = ref(false);
const associated = computed(() => pageTitle(props.navigation));
const plan = ref<string[]>([]);
const retry = ref('');
const paused = ref(false);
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
  history.select(channelSessions.value.find((s) => s.id === id));
  draft.value = '';
  plan.value = [];
  shared.value = false;
  retry.value = '';
  void scrollToLatest();
}
watch(current, (id, old) => {
  if (old && old !== id) {
    shared.value = false;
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
let contextController = new AbortController();

onBeforeUnmount(() => {
  turnSequence += 1;
  history.reset();
  pendingWrite.value?.dismiss?.();
  disconnect();
  contextController.abort();
  turnController?.abort();
});

// 停止只阻止模型和后续技能，不宣称撤销已发出的业务请求。
function stop() {
  unpause();
  turnController?.abort();
  progress.value = '已请求停止，正在收拢已完成结果…';
}

function clearConversation() {
  unpause();
  history.reset();
  shared.value = false;
  retry.value = '';
  plan.value = [];
  addressVisible.value = false;
  addressWarning.value = '';
  addressDraft.value = localAddress;
  disconnect();
  address.value = localAddress;
  contextController.abort();
  turnController?.abort();
  contextController = new AbortController();
  turnSequence += 1;
  messages.value = [];
  traces.value = [];
  continuation.value = undefined;
  pendingWrite.value?.dismiss?.();
  pendingWrite.value = undefined;
  pendingWriteStatus.value = 'preview';
  draft.value = '';
  availableProviders.value = [];
  providerCode.value = '';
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
  providersLoading.value = true;
  providerStatus.value = '正在读取可用模型…';
  try {
    const providers = await loadAgentProviders(contextController.signal);
    if (identity !== activeContextKey()) return;
    availableProviders.value = providers;
    providerStatus.value =
      availableProviders.value.length > 0
        ? ''
        : '可选择本机 Codex，或在 AI 助手模型配置中启用网页模型。';
    if (!providerCode.value) {
      providerCode.value = availableProviders.value[0]?.providerCode || '';
    } else if (providerUnavailable.value) {
      providerStatus.value =
        '所选模型在当前范围不可用，请检查配置或手动选择其他模型';
    }
  } catch {
    if (identity !== activeContextKey()) return;
    availableProviders.value = [];
    providerStatus.value = '网页直连配置查询失败，请重新打开AI助手后重试';
  } finally {
    if (identity === activeContextKey()) providersLoading.value = false;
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
  if (props.accessToken) void refreshProviders();
});

// 身份或租户/域变化时清除旧范围数据，并重新读取可用供应商。
watch(activeContextKey, (identity, previousIdentity) => {
  if (identity !== previousIdentity) {
    clearConversation();
    if (props.accessToken) void refreshProviders();
  }
});

defineExpose({ clearConversation });

async function scrollToLatest() {
  await nextTick();
  scrollArea.value?.scrollTo({
    top: scrollArea.value.scrollHeight,
    behavior: 'smooth',
  });
}

async function send() {
  const content = draft.value.trim();
  if (!current.value && sessions.value.length >= 30) return;
  if (!content || busy.value || syncing.value || content.length > 4000) return;
  retry.value = '';
  if (!pendingWrite.value) plan.value = [];
  // 未取得可用配置时保留输入，避免发送空供应商并产生误导性的聊天错误。
  if (!pendingWrite.value && !canChat.value) return;
  expanded.value = false;
  draft.value = '';
  messages.value.push({ content, role: 'User' });
  busy.value = true;
  const startingIdentity = activeContextKey();
  const currentTurn = ++turnSequence;
  turnController = new AbortController();
  const signal = turnController.signal;
  const reportProgress = (value: string) => {
    if (currentTurn === turnSequence) progress.value = value;
  };
  const reportTrace = (entry: AgentExecutionTrace) => {
    if (currentTurn !== turnSequence) return;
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
    if (currentTurn !== turnSequence || startingIdentity !== activeContextKey())
      return;
    pendingWrite.value = result.pendingWrite;
    continuation.value = result.continueAfterWrite;
    pendingWriteStatus.value = 'preview';
    streamingText.value = '';
    messages.value.push(result.message);
  };
  await scrollToLatest();

  try {
    if (
      signal.aborted ||
      currentTurn !== turnSequence ||
      startingIdentity !== activeContextKey()
    )
      return;
    if (pendingWrite.value) {
      const pending = pendingWrite.value;
      if (content === '取消') {
        const preview = traces.value.findLast(
          (entry) => entry.status === 'preview',
        );
        if (preview) reportTrace({ ...preview, status: 'stopped' });
        pendingWrite.value?.dismiss?.();
        pendingWrite.value = undefined;
        continuation.value = undefined;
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
        if (
          currentTurn === turnSequence &&
          startingIdentity === activeContextKey()
        ) {
          if (verified) {
            continuation.value = undefined;
            pendingWrite.value?.dismiss?.();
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
        pendingWriteStatus.value = 'uncertain';
        progress.value = '正在执行并读回核验…';
        const result = await confirmAgentWrite(pending);
        if (
          currentTurn === turnSequence &&
          startingIdentity === activeContextKey()
        ) {
          pendingWrite.value?.dismiss?.();
          pendingWrite.value = undefined;
          pendingWriteStatus.value = 'preview';
          messages.value.push({
            action: pending.resultAction,
            content: result,
            role: 'Assistant',
            source: pending.source,
          });
          const writeTrace = traces.value.findLast(
            (entry) => entry.status === 'preview',
          );
          if (writeTrace)
            reportTrace({
              ...writeTrace,
              status: 'completed',
              source: pending.source,
            });
          const resume = continuation.value;
          continuation.value = undefined;
          if (resume && !signal.aborted) {
            acceptResult(
              await resume(result, reportProgress, signal, reportTrace),
            );
          } else if (signal.aborted) {
            messages.value.push({
              role: 'Assistant',
              content: '修改已核验完成；已停止后续分析，停止不等于撤销。',
            });
          }
        }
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
      traces.value = [];
      progress.value = '正在保存问题…';
      await history.capture(true);
      if (
        currentTurn !== turnSequence ||
        startingIdentity !== activeContextKey()
      )
        return;
      if (signal.aborted) {
        messages.value.push({ role: 'Assistant', content: '任务已停止' });
        return;
      }
      const result = await runAgentTurn(
        messages.value,
        props.currentPath || '/',
        props.superAdmin === true,
        providerCode.value,
        reportProgress,
        signal,
        reportTrace,
        (text) => {
          if (
            currentTurn === turnSequence &&
            startingIdentity === activeContextKey()
          ) {
            streamingText.value = text;
            void scrollToLatest();
          }
        },
        local.value ? localChat : undefined,
        {
          checkpoint,
          navigation: shared.value
            ? () =>
                shared.value &&
                !turnController?.signal.aborted &&
                startingIdentity === activeContextKey()
                  ? props.navigation
                  : undefined
            : undefined,
          plan: (steps) => {
            if (currentTurn === turnSequence) plan.value = steps;
          },
          retry: () => {
            if (currentTurn === turnSequence) retry.value = content;
          },
        },
      );
      acceptResult(result);
    }
  } catch (error) {
    if (
      currentTurn === turnSequence &&
      startingIdentity === activeContextKey()
    ) {
      let errorMessage =
        error instanceof Error ? error.message : '任务执行失败，请稍后重试';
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
    if (currentTurn === turnSequence) {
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
  <AgentFloatingWindow :expanded="open" :user-id="userId" :scope-key="scopeKey">
    <button
      v-if="!open"
      class="agent-launcher"
      type="button"
      aria-label="展开AI助手"
      @click="openPanel"
    >
      AI助手
    </button>

    <section v-else class="agent-panel" aria-label="AI助手">
      <header class="agent-header">
        <div>
          <strong>AI助手</strong>
          <small>业务处理与故障诊断</small>
        </div>
        <div class="agent-actions">
          <Tooltip v-if="configurationComponent" title="模型配置">
            <button
              type="button"
              aria-label="模型配置"
              @click="settingsOpen = true"
            >
              <IconifyIcon icon="lucide:settings" aria-hidden="true" />
            </button>
          </Tooltip>
          <Tooltip title="收起 AI 助手">
            <button type="button" aria-label="收起AI助手" @click="open = false">
              <IconifyIcon icon="lucide:minus" aria-hidden="true" />
            </button>
          </Tooltip>
        </div>
      </header>

      <div class="session-tools">
        <button
          type="button"
          :disabled="busy || syncing || !!pendingWrite"
          @click="expanded = !expanded"
        >
          会话 ({{ channelSessions.length }})
        </button>
        <button
          type="button"
          :disabled="busy || syncing || !!pendingWrite || sessions.length >= 30"
          @click="switchSession()"
        >
          ＋ 新建
        </button>
        <label v-if="navigation"
          ><input
            v-model="shared"
            type="checkbox"
            :disabled="!!pendingWrite || (busy && !shared)"
          />共享页面{{ associated ? ' · ' + associated : '' }}</label
        >
        <small v-if="syncing">同步中</small>
      </div>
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
      <div v-if="expanded" class="session-list">
        <input
          v-model="query"
          type="search"
          placeholder="搜索标题或消息"
          aria-label="搜索会话"
        />
        <button
          type="button"
          :disabled="syncing"
          @click="history.transfer(true)"
        >
          刷新
        </button>
        <div v-for="item in filtered" :key="item.id" class="session-tools">
          <button
            type="button"
            :aria-current="current === item.id"
            :disabled="syncing"
            @click="switchSession(item.id)"
          >
            {{ item.title }}
          </button>
          <button
            type="button"
            :disabled="syncing"
            @click="history.manage(item.id, 'pin')"
          >
            {{ item.pinned ? '取消置顶' : '置顶' }}
          </button>
          <button
            type="button"
            :disabled="syncing"
            @click="history.manage(item.id, 'rename')"
          >
            重命名
          </button>
          <button
            type="button"
            :disabled="syncing"
            @click="history.manage(item.id, 'delete')"
          >
            删除
          </button>
        </div>
        <p v-if="!filtered.length">暂无匹配会话</p>
      </div>
      <!-- 供应商只是模型引擎选择，是否已配置由后端校验。 -->
      <div class="agent-provider">
        选择模型
        <select
          v-model="providerCode"
          :disabled="busy || !!pendingWrite || providersLoading"
          aria-label="选择模型"
        >
          <option value="">系统默认</option>
          <option :value="localCode">本机 Codex</option>
          <option v-if="providerUnavailable" :value="providerCode">
            {{
              agentProviderPreset(providerCode)?.name ?? providerCode
            }}（不可用）
          </option>
          <option
            v-for="item in availableProviders"
            :key="item.providerCode"
            :value="item.providerCode"
          >
            {{
              agentProviderPreset(item.providerCode)?.name ?? item.providerName
            }}
          </option>
        </select>
        <template v-if="local && !ready">
          <ConnectorDownload /><CopyLocalSkill />
        </template>
        <small v-if="!local && providerStatus">{{ providerStatus }}</small>
      </div>
      <div
        v-if="local"
        class="agent-provider local-provider"
        :class="{ 'local-offline': !ready }"
      >
        <template v-if="ready">
          <div class="local-model-row">
            <select
              v-model="model"
              aria-label="本机模型"
              :disabled="busy || connecting || !!pendingWrite"
            >
              <option v-for="item in models" :key="item.id" :value="item.id">
                {{ item.label }}
              </option>
            </select>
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
        <small v-if="latestStatus" role="status">{{ latestStatus }}</small>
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
        />
        <button
          class="text-primary"
          :disabled="busy || !!pendingWrite"
          type="submit"
        >
          连接
        </button>
        <div class="address-help">
          <span>{{
            addressWarning || '其他电脑请粘贴连接助手复制的加密地址。'
          }}</span>
          <button
            type="button"
            class="text-primary"
            @click="addressDraft = localAddress"
          >
            恢复本机
          </button>
        </div>
      </form>
      <div
        ref="scrollArea"
        class="agent-messages"
        role="log"
        @scroll="trackScroll"
        aria-live="polite"
      >
        <p v-if="messages.length === 0 && !local" class="agent-hint">
          告诉我你要查询或分析什么。我会通过已授权的系统技能获取数据。
        </p>
        <article
          v-for="(item, index) in messages"
          :key="index"
          class="agent-message"
          :class="item.role === 'User' ? 'from-user' : 'from-agent'"
        >
          <span class="agent-speaker">{{
            item.role === 'User' ? '你' : 'AI助手'
          }}</span>
          <p>{{ item.content }}</p>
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
        <article v-if="streamingText" class="agent-message from-agent">
          <span class="agent-speaker">AI助手</span>
          <p>{{ streamingText }}</p>
        </article>
        <LocalIssues
          v-if="
            local &&
            connectionHistory.length > 0 &&
            (messages.length === 0 ||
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
        <p v-if="busy" class="agent-progress" role="status">{{ progress }}</p>
      </div>

      <!-- 执行记录只展示技能元数据和来源，不显示参数、原始数据或模型凭据。 -->
      <details v-if="plan.length" class="agent-traces" :open="busy">
        <summary>执行计划 · {{ plan.length }} 步</summary>
        <ol>
          <li v-for="(step, index) in plan" :key="index">{{ step }}</li>
        </ol>
      </details>
      <details v-if="traces.length > 0" class="agent-traces" :open="busy">
        <summary>执行记录（{{ traces.length }}）</summary>
        <ol>
          <li v-for="entry in traces" :key="`${entry.id}:${entry.skill}`">
            {{ reportSteps[entry.skill] ?? entry.source ?? entry.skill }} ·
            {{
              {
                running: '执行中',
                completed: '已完成',
                failed: '未完成',
                preview: '待确认',
                stopped: '已停止',
                uncertain: '结果待复查',
              }[entry.status]
            }}
            <small v-if="entry.source">来源：{{ entry.source }}</small>
            <small v-if="entry.count !== undefined">{{ entry.count }} 条</small>
          </li>
        </ol>
      </details>
      <button
        v-if="retry && !busy"
        type="button"
        :disabled="syncing"
        @click="
          draft = retry;
          send();
        "
      >
        重试只读任务
      </button>
      <button
        v-if="busy && !pendingWrite"
        type="button"
        @click="paused ? unpause() : (paused = true)"
      >
        {{ paused ? '继续任务' : '下一步前暂停' }}
      </button>
      <button v-if="busy" class="agent-stop" type="button" @click="stop">
        停止当前任务
      </button>

      <form class="agent-compose" @submit.prevent="send">
        <textarea
          v-model="draft"
          aria-label="输入任务"
          maxlength="4000"
          placeholder="例如：分析今天的后端异常"
          rows="1"
          @keydown.enter.exact="submitDraft"
        ></textarea>
        <Tooltip title="发送">
          <button
            aria-label="发送"
            type="submit"
            :disabled="
              busy || syncing || !draft.trim() || (!pendingWrite && !canChat)
            "
          >
            <IconifyIcon icon="lucide:send" aria-hidden="true" />
          </button>
        </Tooltip>
      </form>
    </section>
  </AgentFloatingWindow>
  <component
    v-if="settingsOpen && configurationComponent"
    :is="configurationComponent"
    @close="settingsOpen = false"
    @saved="refreshProviders"
  />
</template>

<style scoped>
/* 悬浮入口与侧栏始终留在业务布局之上，不占用页面路由。 */
.session-tools {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.35rem 0.8rem;
  flex-wrap: wrap;
  font-size: 0.8rem;
  border-bottom: 1px solid hsl(var(--border));
}
.session-tools label {
  margin-inline-start: auto;
}
.session-tools button,
.session-list > button {
  color: hsl(var(--primary));
  cursor: pointer;
}
.session-tools button:disabled {
  opacity: 0.5;
  cursor: default;
}
.session-list {
  max-height: 40%;
  overflow: auto;
  padding: 0.5rem;
}
.session-list input {
  width: 75%;
  border: 1px solid hsl(var(--border));
  padding: 0.3rem;
  margin-right: 0.5rem;
}
.session-list .session-tools button:first-child {
  flex: 1;
  min-width: 4rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}
.session-list button[aria-current='true'] {
  font-weight: 700;
  text-decoration: underline;
}
.agent-launcher {
  border: 0;
  border-radius: 62.4375rem;
  background: hsl(var(--primary));
  color: hsl(var(--primary-foreground));
  padding: 0.875rem 1.125rem;
  box-shadow: 0 0.375rem 1.25rem #0003;
  cursor: pointer;
}
.agent-panel {
  display: flex;
  flex-direction: column;
  width: min(
    var(--floating-width, 26.25rem),
    calc(var(--admin-interface-viewport-width, 100vw) - 3rem)
  );
  height: min(
    var(--floating-height, 42.5rem),
    calc(var(--admin-interface-viewport-height, 100dvh) - 3rem)
  );
  overflow: hidden;
  border: 1px solid hsl(var(--border));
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
  border-bottom: 1px solid hsl(var(--border));
}
.agent-header > div:first-child {
  display: flex;
  flex-direction: column;
}
.agent-header small,
.agent-message small {
  color: hsl(var(--muted-foreground));
}
.agent-actions {
  display: flex;
  gap: 0.25rem;
}
.agent-actions button {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  font-size: 1.125rem;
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
  border-bottom: 1px solid hsl(var(--border));
}
.agent-provider select {
  min-width: 0;
  flex: 1;
  border: 1px solid hsl(var(--border));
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
  border: 1px solid hsl(var(--border));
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
.agent-traces {
  max-height: 8.75rem;
  overflow: auto;
  padding: 0.5rem 1rem;
  font-size: 0.75rem;
  border-top: 1px solid hsl(var(--border));
}
.agent-traces small {
  display: block;
  color: hsl(var(--muted-foreground));
}
.agent-stop {
  margin: 0.25rem 1rem;
  color: hsl(var(--primary));
  background: hsl(var(--muted));
  border: 1px solid hsl(var(--border));
  border-radius: 0.375rem;
  padding: 0.375rem;
  cursor: pointer;
}
.agent-compose {
  display: flex;
  gap: 0.5rem;
  padding: 0.75rem;
  border-top: 1px solid hsl(var(--border));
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
  font-size: 0.875rem;
  border: 1px solid hsl(var(--border));
  border-radius: 0.5rem;
  padding: calc(0.5rem - 1px) 0.5rem;
}
.agent-compose button {
  display: grid;
  place-items: center;
  flex: 0 0 2.25rem;
  height: 2.25rem;
  font-size: 1.125rem;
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
</style>
