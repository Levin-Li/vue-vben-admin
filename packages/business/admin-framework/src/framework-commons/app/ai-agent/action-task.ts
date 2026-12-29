import { AgentPlanError } from './skills';

// 同一浏览器文档内各面板共用互斥。刷新后保留中断标志，不持久化参数或业务内容。
const key = 'admin.assistant.pending.v1';
let busy = false;
export async function exclusive<T>(work: () => Promise<T>) {
  if (busy) throw new AgentPlanError('另一项操作尚未结束，请等待并重新观察');
  busy = true;
  try {
    return await work();
  } finally {
    busy = false;
  }
}

export function taskJournal() {
  type Reopen = (el?: HTMLElement) => boolean;
  const attempted = new Map<string, Reopen | undefined>();
  let dispatched: string | undefined;
  let offline = false;
  const interrupted = () => {
    offline = true;
  };
  const pending = () => sessionStorage.getItem(key) !== null;
  function check(signature: string, el?: HTMLElement) {
    if (pending() || offline || navigator.onLine === false ||
        (attempted.has(signature) && !attempted.get(signature)?.(el)))
      throw new AgentPlanError('上次操作未核实或已执行，请复核，禁止重放');
  }
  function begin(signature: string, el?: HTMLElement) {
    check(signature, el);
    sessionStorage.setItem(key, 'pending');
    attempted.set(signature, undefined);
    dispatched = signature;
    window.addEventListener('offline', interrupted);
  }
  function finish(localEdit?: string, editor?: { signature: string; restored: Reopen }) {
    if (dispatched !== undefined && !offline) {
      if (localEdit === dispatched) attempted.delete(dispatched);
      else if (editor?.signature === dispatched) attempted.set(dispatched, editor.restored);
    }
    window.removeEventListener('offline', interrupted);
    dispatched = undefined;
    sessionStorage.removeItem(key);
  }
  function unknown() {
    window.removeEventListener('offline', interrupted);
    return dispatched !== undefined;
  }
  return {
    pending,
    check,
    begin,
    finish,
    unknown,
    interrupted: () => offline || navigator.onLine === false,
  };
}

const dialog = '.ant-modal-confirm,.ant-popconfirm,[role=alertdialog]';
export function watchDecision() {
  const approved = new WeakSet<Element>();
  const seen = new Set<Element>();
  const sample = () => {
    for (const el of document.querySelectorAll(dialog))
      if (el.getClientRects().length) seen.add(el);
  };
  const click = (event: MouseEvent) => {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    const owner = event.target.closest(dialog);
    if (!owner) return;
    seen.add(owner);
    const button = event.target.closest('button');
    if (!button) return;
    if (button.matches('.ant-btn-primary')) approved.add(owner);
    else approved.delete(owner);
  };
  const observer = new MutationObserver(sample);
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener('click', click, true);
  return {
    waiting() {
      sample();
      return [...seen].some(
        (el) => el.isConnected && el.getClientRects().length,
      );
    },
    cancelled: () => [...seen].some((el) => !approved.has(el)),
    close() {
      observer.disconnect();
      document.removeEventListener('click', click, true);
    },
  };
}
