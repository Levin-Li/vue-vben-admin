// 仅存在于本轮执行内存中。界面拿到一次性回调，模型只能看到脱敏后的状态。
export type DecisionCard = {
  id: string;
  label: string;
  description: string;
  ordinary: boolean;
  later: boolean;
  decide: (choice: 'allow' | 'deny' | 'later' | 'task') => void;
};
type Target = Pick<DecisionCard, 'label' | 'description' | 'ordinary'> & {
  resource: string;
  binding: string;
  scope: string;
};
type Entry = { card: DecisionCard; target: Target; approved: boolean };
export type DecisionView = (
  cards: DecisionCard[],
  waiting: boolean,
  invalidate: () => void,
) => void;
export type Decisions = ReturnType<typeof decisionQueue>;
export function decisionQueue(
  show: DecisionView,
  signal?: AbortSignal,
  grant?: () => void,
) {
  const requests = new Map<string, Entry>();
  const denied: Target[] = [];
  const notices: Array<{ id: string; status: string }> = [];
  let wake: (() => void) | undefined;
  let closed = false;
  const same = (a: Target, b: Pick<Target, 'binding' | 'resource' | 'label'>) =>
    a.resource === b.resource &&
    (a.binding === b.binding ||
      a.label.replace(/\s+/g, '') === b.label.replace(/\s+/g, ''));
  const pending = () => [...requests.values()].filter((r) => !r.approved);
  function publish() {
    show(
      pending().map((r) => ({ ...r.card })),
      !!wake,
      invalidate,
    );
  }
  function notify() {
    const resolve = wake;
    wake = undefined;
    publish();
    resolve?.();
  }
  function invalidate() {
    for (const id of requests.keys()) notices.push({ id, status: 'expired' });
    requests.clear();
    notify();
  }
  // 真实表单在等待期间被人工修改，旧决定不应在相同按钮上继续生效。
  function edited(event: Event) {
    if (
      requests.size &&
      event.isTrusted &&
      event.target instanceof Element &&
      !event.target.closest('.agent-panel,.agent-floating-window')
    )
      invalidate();
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('input', edited, true);
    document.addEventListener('change', edited, true);
  }
  function close() {
    if (closed) return;
    closed = true;
    if (typeof document !== 'undefined') {
      document.removeEventListener('input', edited, true);
      document.removeEventListener('change', edited, true);
    }
    signal?.removeEventListener('abort', close);
    invalidate();
    denied.length = 0;
    notices.length = 0;
  }
  signal?.addEventListener('abort', close, { once: true });
  function check(t: Target, automatic: boolean) {
    signal?.throwIfAborted();
    if (closed) throw Error('任务已结束');
    if (denied.some((d) => same(d, t))) return { status: 'denied' } as const;
    for (const [id, entry] of requests) {
      const old = entry.target;
      if (!same(old, t)) continue;
      if (
        old.scope !== t.scope ||
        old.binding !== t.binding ||
        old.label !== t.label ||
        old.description !== t.description ||
        old.ordinary !== t.ordinary
      ) {
        requests.delete(id);
        notify();
        return { status: 'expired', confirmationId: id } as const;
      }
      if (!entry.approved)
        return { status: 'confirmation_required', confirmationId: id } as const;
      requests.delete(id);
      publish();
      return { status: 'approved', confirmationId: id } as const;
    }
    if (automatic) return { status: 'automatic' } as const;
    const id = crypto.randomUUID();
    const entry: Entry = {
      target: t,
      approved: false,
      card: {
        id,
        label: t.label,
        description: t.description,
        ordinary: t.ordinary,
        later: false,
        decide(choice) {
          if (
            closed ||
            signal?.aborted ||
            requests.get(id) !== entry ||
            entry.approved
          )
            return;
          if (choice === 'later') {
            entry.card.later = true;
            publish();
            return;
          }
          if (choice === 'deny') {
            denied.push({ ...t, description: '', scope: '' });
            requests.delete(id);
          } else {
            if (choice === 'task') {
              if (!t.ordinary) return;
              grant?.();
            }
            entry.approved = true;
          }
          notices.push({
            id,
            status: entry.approved ? 'approved_once' : 'denied',
          });
          notify();
        },
      },
    };
    requests.set(id, entry);
    publish();
    return { status: 'confirmation_required', confirmationId: id } as const;
  }
  function withdraw(ids: string[]) {
    const removed = ids.filter((id) => requests.delete(id));
    if (removed.length) notify();
    return removed;
  }
  function wait() {
    if (!pending().length || closed || notices.length) return Promise.resolve();
    return new Promise<void>((resolve) => {
      wake = resolve;
      publish();
    });
  }
  return {
    check,
    wait,
    close,
    invalidate,
    withdraw,
    refused: (resource: string, binding: string, label: string) =>
      denied.some((d) => same(d, { resource, binding, label })),
    userDecided: () =>
      notices.some(
        (n) => n.status === 'approved_once' || n.status === 'denied',
      ),
    denialCount: () => denied.length,
    hasPending: () => pending().length > 0,
    changed: () => !!notices.length,
    updates: () => notices.splice(0),
    summary: () =>
      [...requests].map(([id, r]) => ({
        id,
        status: r.approved ? 'approved_once' : 'pending',
      })),
  };
}
