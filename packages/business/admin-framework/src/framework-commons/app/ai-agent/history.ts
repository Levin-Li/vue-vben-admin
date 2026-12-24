import type { Ref } from 'vue';
import type {
  AgentExecutionTrace,
  AgentMessage,
  AgentModelChoice,
} from './chat';
import { computed, ref } from 'vue';

interface Session {
  choice?: AgentModelChoice;
  id: string;
  messages: AgentMessage[];
  pinned: boolean;
  title: string;
  traces: AgentExecutionTrace[];
}
export interface Snapshot {
  revision: string;
  threads: Session[];
}
export type HistoryTransport = (
  history: Snapshot | undefined,
  signal: AbortSignal,
) => Promise<Snapshot>;
let sync: HistoryTransport | undefined;
export function registerHistory(transport?: HistoryTransport) {
  sync = transport;
}

function redact(text: string) {
  return text.replace(
    /(?:Bearer\s+|sk-)[\w.-]+|(?:password|api[_-]?key|token|密码|密钥)["']?\s*[:=：]\s*["']?[^\s"',}]+/gi,
    '[已隐藏]',
  );
}

// 仅保存纯文本和步骤状态，预览、函数、业务参数与确认权不能随历史恢复。
export function snapshotSession(session: Session): Session {
  return {
    id: session.id,
    choice: session.choice
      ? {
          providerCode: session.choice.providerCode,
          alias: session.choice.alias,
          modelId: session.choice.modelId,
        }
      : undefined,
    title: redact(session.title).slice(0, 64),
    pinned: session.pinned,
    messages: session.messages
      .slice(-100)
      .map(({ role, content, time, expertId }) => ({
        role,
        ...(role === 'Assistant' &&
        expertId &&
        /^[a-z][a-z0-9-]{1,63}$/.test(expertId)
          ? { expertId }
          : {}),
        ...(time && /^\d{2}:\d{2}$/.test(time) ? { time } : {}),
        content:
          role === 'Assistant' && content.includes('如要执行，请输入“确认”')
            ? '历史操作预览已失效，需要重新发起。'
            : redact(content).slice(0, 4000),
      })),
    traces: session.traces.slice(-24).map(({ id, skill, status }) => ({
      id,
      skill,
      status: status === 'running' || status === 'preview' ? 'stopped' : status,
    })),
  };
}

export function useHistory(
  messages: Ref<AgentMessage[]>,
  traces: Ref<AgentExecutionTrace[]>,
  local: Ref<boolean> = ref(false),
  selection?: {
    storageKey?: () => string;
    preferenceKey?: () => string;
    read: () => AgentModelChoice | undefined;
    restore: (choice: AgentModelChoice | undefined) => void;
  },
) {
  const sessions = ref<Session[]>([]);
  const current = ref('');
  const query = ref('');
  const expanded = ref(false);
  const editing = ref<{
    id: string;
    action: 'delete' | 'rename';
    title: string;
  }>();
  function cancel() {
    editing.value = undefined;
  }
  const syncing = ref(false);
  const warning = ref('');
  let controller = new AbortController();
  let revision = '';
  const channelSessions = computed(() =>
    sessions.value.filter(
      (item) => item.id.startsWith('local-') === local.value,
    ),
  );
  const filtered = computed(() => {
    const term = query.value.trim().toLocaleLowerCase();
    return channelSessions.value
      .filter(
        (s) =>
          s.title.toLocaleLowerCase().includes(term) ||
          s.messages.some((m) => m.content.toLocaleLowerCase().includes(term)),
      )
      .toSorted((a, b) => Number(b.pinned) - Number(a.pinned));
  });
  // 仅记录选中的不透明 ID；正文和执行权不落本地存储。
  function remember(id: string) {
    const key = selection?.preferenceKey?.();
    if (!key) return;
    try {
      localStorage.setItem(key, id);
    } catch {
      /* 隐私模式仍可使用当前会话 */
    }
  }
  function restore() {
    const key = selection?.preferenceKey?.();
    let id: string | null = null;
    try {
      if (key) id = localStorage.getItem(key);
    } catch {
      /* 使用当前通道最近一条 */
    }
    select(
      id === null
        ? channelSessions.value[0]
        : channelSessions.value.find((s) => s.id === id),
    );
  }
  function activate(session?: Session) {
    select(session);
    remember(current.value);
  }
  function select(session?: Session) {
    if (
      session &&
      !channelSessions.value.some((item) => item.id === session.id)
    )
      return;
    cancel();
    current.value = session?.id ?? '';
    if (session) selection?.restore(session.choice);
    messages.value = session ? [...session.messages] : [];
    traces.value = session ? [...session.traces] : [];
    expanded.value = false;
    query.value = '';
  }
  function reset() {
    controller.abort();
    controller = new AbortController();
    revision = '';
    sessions.value = [];
    warning.value = '';
    syncing.value = false;
    select();
  }
  function localSnapshot(key: string, input?: Snapshot): Snapshot {
    const data = localStorage.getItem(key);
    const snapshot: Snapshot = data
      ? JSON.parse(data)
      : { revision: 'empty', threads: [] };
    if (!input) return snapshot;
    if (input.revision !== snapshot.revision)
      throw new Error('其他标签页已修改会话');
    const next = { threads: input.threads, revision: crypto.randomUUID() };
    localStorage.setItem(key, JSON.stringify(next));
    return next;
  }
  async function transfer(load: boolean) {
    const storage = selection?.storageKey;
    const key = storage?.();
    if (storage && !key) return;
    if ((!storage && !sync) || syncing.value || (!load && !revision)) return;
    const { signal } = controller;
    syncing.value = true;
    try {
      const input = load
        ? undefined
        : { revision, threads: sessions.value.map(snapshotSession) };
      if (
        input &&
        new TextEncoder().encode(JSON.stringify(input)).length > 510000
      ) {
        warning.value = '历史容量已满，请删除部分会话后重试保存';
        return;
      }
      const result = key
        ? localSnapshot(key, input)
        : await sync!(input, signal);
      if (signal.aborted) return;
      if (!result?.revision || !Array.isArray(result.threads))
        throw new Error();
      if (load) {
        sessions.value = result.threads.map(snapshotSession);
        restore();
      }
      revision = result.revision;
      warning.value = '';
    } catch {
      if (!signal.aborted)
        warning.value = key
          ? '浏览器保存失败或其他标签页已更新。重新加载会丢弃未保存的更改。'
          : '历史未同步，可能存在其他设备更新。重新加载会丢弃本地更改。';
    } finally {
      if (!signal.aborted) syncing.value = false;
    }
  }
  function capture(running = false, stages: string[] = []) {
    // 在原账号范围的中断提示中保存进度，不序列化表单、控件引用或审批能力。
    const progress = stages
      .filter((s) => /^(?:已核实|待办) [一-龥]{1,12}$/.test(s))
      .join('、');
    const previous = channelSessions.value.find((s) => s.id === current.value);
    const id =
      previous?.id ??
      (local.value ? 'local-' : 'web-') +
        Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
          byte.toString(16).padStart(2, '0'),
        ).join('');
    current.value = id;
    remember(id);
    const next = snapshotSession({
      id,
      choice: selection?.read(),
      pinned: previous?.pinned ?? false,
      title:
        previous?.title ??
        (messages.value[0]?.content.trim().slice(0, 32) || '新会话'),
      messages: running
        ? [
            ...messages.value,
            {
              role: 'Assistant',
              content:
                '该任务尚无最终结果，请核对已执行的操作。历史记录不会自动继续。' +
                (progress ? ' 上次进度为 ' + progress : ' ').trimEnd(),
            },
          ]
        : messages.value,
      traces: traces.value,
    });
    sessions.value = [next, ...sessions.value.filter((s) => s.id !== id)];
    return transfer(false);
  }
  function saveChoice() {
    const session = channelSessions.value.find(
      (item) => item.id === current.value,
    );
    if (!session || syncing.value || !selection) return;
    session.choice = selection.read();
    void transfer(false);
  }
  function manage(id: string, action: 'delete' | 'pin' | 'rename') {
    const session = channelSessions.value.find((s) => s.id === id);
    if (!session || syncing.value) return;
    if (action !== 'pin') {
      editing.value = { id, action, title: session.title };
      return;
    }
    cancel();
    session.pinned = !session.pinned;
    void transfer(false);
  }
  function confirm() {
    const edit = editing.value;
    if (!edit || syncing.value) return;
    const session = channelSessions.value.find((item) => item.id === edit.id);
    if (!session) return;
    if (edit.action === 'delete') {
      sessions.value = sessions.value.filter((item) => item.id !== edit.id);
      if (current.value === edit.id) activate(channelSessions.value[0]);
    } else {
      const title = edit.title.trim();
      if (!title || title.length > 64) return;
      session.title = redact(title).slice(0, 64);
    }
    cancel();
    void transfer(false);
  }
  return {
    activate,
    restore,
    cancel,
    confirm,
    editing,
    capture,
    saveChoice,
    channelSessions,
    current,
    expanded,
    filtered,
    manage,
    query,
    reset,
    select,
    sessions,
    syncing,
    transfer,
    warning,
  };
}
