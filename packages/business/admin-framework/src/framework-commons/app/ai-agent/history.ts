import type { Ref } from 'vue';
import type { AgentExecutionTrace, AgentMessage } from './chat';
import { computed, ref } from 'vue';

interface Session {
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
    title: redact(session.title).slice(0, 64),
    pinned: session.pinned,
    messages: session.messages.slice(-100).map(({ role, content }) => ({
      role,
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
) {
  const sessions = ref<Session[]>([]);
  const current = ref('');
  const query = ref('');
  const expanded = ref(false);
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
  function select(session?: Session) {
    if (
      session &&
      !channelSessions.value.some((item) => item.id === session.id)
    )
      return;
    current.value = session?.id ?? '';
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
  async function transfer(load: boolean) {
    if (!sync || syncing.value || (!load && !revision)) return;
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
        warning.value = '历史容量已满，请删除部分会话后重试同步';
        return;
      }
      const result = await sync(input, signal);
      if (signal.aborted) return;
      if (!result?.revision || !Array.isArray(result.threads))
        throw new Error();
      if (load) {
        sessions.value = result.threads.map(snapshotSession);
        select(channelSessions.value[0]);
      }
      revision = result.revision;
      warning.value = '';
    } catch {
      if (!signal.aborted)
        warning.value =
          '历史未同步，可能存在其他设备更新。重新加载会丢弃本地更改。';
    } finally {
      if (!signal.aborted) syncing.value = false;
    }
  }
  function capture(running = false) {
    const previous = channelSessions.value.find((s) => s.id === current.value);
    const id =
      previous?.id ??
      (local.value ? 'local-' : 'web-') +
        Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
          byte.toString(16).padStart(2, '0'),
        ).join('');
    current.value = id;
    const next = snapshotSession({
      id,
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
                '该任务尚无最终结果，请核对已执行的操作。历史记录不会自动继续。',
            },
          ]
        : messages.value,
      traces: traces.value,
    });
    sessions.value = [next, ...sessions.value.filter((s) => s.id !== id)];
    return transfer(false);
  }
  function manage(id: string, action: 'delete' | 'pin' | 'rename') {
    const session = channelSessions.value.find((s) => s.id === id);
    if (!session || syncing.value) return;
    if (action === 'delete') {
      if (!window.confirm('删除这段会话和执行记录？')) return;
      sessions.value = sessions.value.filter((s) => s.id !== id);
      if (current.value === id) select(channelSessions.value[0]);
    } else if (action === 'pin') session.pinned = !session.pinned;
    else {
      const title = window.prompt('会话名称', session.title)?.trim();
      if (!title) return;
      session.title = redact(title).slice(0, 64);
    }
    void transfer(false);
  }
  return {
    capture,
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
