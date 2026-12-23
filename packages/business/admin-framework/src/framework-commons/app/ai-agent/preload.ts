import { onScopeDispose, ref, watch } from 'vue';

// 首页仅作为起点，后续站内导航不取消倒计时。退出、锁屏和卸载取消尚未开始的工作。
export function useAssistantPreload(
  session: () => string | undefined,
  onHome: () => boolean,
  preload: () => Promise<unknown>,
) {
  const activated = ref(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let idle: number | undefined;
  let started = false;

  function cancel() {
    clearTimeout(timer);
    timer = undefined;
    if (idle !== undefined) window.cancelIdleCallback?.(idle);
    idle = undefined;
  }

  function start() {
    cancel();
    if (started || !session()) return;
    started = true;
    // 预加载失败不发通知。用户打开时仍走正常加载和错误恢复流程。
    void preload().catch(() => {});
  }

  watch(
    session,
    () => {
      cancel();
      started = false;
      activated.value = false;
    },
    { flush: 'sync' },
  );
  watch(
    [session, onHome],
    ([user, home]) => {
      if (
        !user ||
        !home ||
        started ||
        timer !== undefined ||
        idle !== undefined
      )
        return;
      timer = setTimeout(() => {
        timer = undefined;
        if (typeof window.requestIdleCallback === 'function') {
          idle = window.requestIdleCallback(start, { timeout: 2000 });
        } else start();
      }, 30_000);
    },
    { immediate: true },
  );
  onScopeDispose(cancel);

  function openAssistant() {
    start();
    activated.value = true;
  }
  return { activated, openAssistant };
}
