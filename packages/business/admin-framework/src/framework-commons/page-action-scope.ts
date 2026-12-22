// 界面兜底只能触发声明为查询的服务。只跟踪一次事件分发及其 Vue 微任务，
// 不在模型规划或等待响应期间锁定其它页面。请求仍经过原权限及字段保护。
interface Dispatch {
  denied: boolean;
  pending: Promise<boolean>[];
  approved: Set<object>;
}
let active: Dispatch | undefined;

export function withinPageAction() {
  return !!active;
}

export function markPageRead(options: object, allowed: boolean) {
  if (!active) return;
  if (!allowed) denyUnknownRequest();
  active.approved.add(options);
}

export function denyUnknownRequest() {
  if (!active) return;
  active.denied = true;
  throw new Error('页面操作需要专用技能或写入确认，已阻止直接请求');
}

export function dispatchRequest<T>(
  config: object | undefined,
  send: () => Promise<T>,
) {
  const scope = active;
  if (!scope) return send();
  if (!config || !scope.approved.delete(config)) denyUnknownRequest();
  const result = send();
  scope.pending.push(
    result.then(
      () => true,
      () => false,
    ),
  );
  return result;
}

export async function observePageAction(
  perform: () => void,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  if (active) throw new Error('页面操作正在执行');
  const scope: Dispatch = { denied: false, pending: [], approved: new Set() };
  active = scope;
  try {
    perform();
    // 在下一个浏览器事件前结束，避免无关的后续手工点击被算入。
    await Promise.resolve();
    await Promise.resolve();
  } finally {
    active = undefined;
  }
  if (scope.denied) throw new Error('页面请求未经确认，已停止');
  if (!scope.pending.length) return 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop: () => void = () => {};
  try {
    const results = await Promise.race([
      Promise.all(scope.pending),
      new Promise<never>((_, reject) => {
        stop = () => reject(new Error('页面查询中止或超时，请在原页面核对'));
        timer = setTimeout(stop, 12000);
        signal.addEventListener('abort', stop, { once: true });
        if (signal.aborted) stop();
      }),
    ]);
    if (!results.every(Boolean))
      throw new Error('页面查询未成功，请在原页面核对权限和结果');
    return results.length;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}
