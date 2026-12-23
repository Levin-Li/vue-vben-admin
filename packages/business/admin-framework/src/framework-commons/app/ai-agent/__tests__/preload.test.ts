import { effectScope, nextTick, ref } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useAssistantPreload } from '../preload';
import {
  loadAssistantModules,
  preloadAssistantModules,
  registerAssistantLoader,
} from '../loader';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function setup() {
  const user = ref<string>();
  const home = ref(false);
  const load = vi.fn(async () => {});
  const scope = effectScope();
  const entry = scope.run(() =>
    useAssistantPreload(
      () => user.value,
      () => home.value,
      load,
    ),
  )!;
  return { user, home, load, scope, ...entry };
}
it('首次进入已登录首页才计时，导航后仍延时预载，不主动打开面板', async () => {
  vi.stubGlobal('requestIdleCallback', undefined);
  const ui = setup();
  ui.user.value = 'a';
  await vi.advanceTimersByTimeAsync(35000);
  expect(ui.load).not.toHaveBeenCalled();
  ui.home.value = true;
  await nextTick();
  await vi.advanceTimersByTimeAsync(15000);
  ui.home.value = false;
  await vi.advanceTimersByTimeAsync(14999);
  expect(ui.load).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(ui.load).toHaveBeenCalledOnce();
  expect(ui.activated.value).toBe(false);
  ui.openAssistant();
  expect(ui.load).toHaveBeenCalledOnce();
  expect(ui.activated.value).toBe(true);
  ui.scope.stop();
});
it('主动打开不等待计时器或空闲调度，切换用户和卸载时取消', async () => {
  const cancel = vi.fn();
  vi.stubGlobal(
    'requestIdleCallback',
    vi.fn(() => 12),
  );
  vi.stubGlobal('cancelIdleCallback', cancel);
  const ui = setup();
  ui.home.value = true;
  ui.user.value = 'a';
  await nextTick();
  ui.openAssistant();
  expect(ui.load).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(30000);
  expect(window.requestIdleCallback).not.toHaveBeenCalled();
  ui.user.value = 'b';
  await nextTick();
  expect(ui.activated.value).toBe(false);
  await vi.advanceTimersByTimeAsync(30000);
  ui.openAssistant();
  expect(cancel).toHaveBeenCalledWith(12);
  expect(ui.load).toHaveBeenCalledTimes(2);
  ui.user.value = 'c';
  await nextTick();
  ui.user.value = undefined;
  await vi.advanceTimersByTimeAsync(31000);
  expect(window.requestIdleCallback).toHaveBeenCalledOnce();
  ui.user.value = 'd';
  await nextTick();
  ui.scope.stop();
  await vi.advanceTimersByTimeAsync(31000);
  expect(window.requestIdleCallback).toHaveBeenCalledOnce();
});
it('空闲预载失败不触发注册，不影响主动打开', async () => {
  const register = vi.fn(async () => {});
  const preload = vi.fn().mockRejectedValueOnce(Error('offline'));
  registerAssistantLoader('isolated', register, preload);
  await expect(preloadAssistantModules()).rejects.toThrow('offline');
  expect(register).not.toHaveBeenCalled();
  await loadAssistantModules();
  expect(register).toHaveBeenCalledOnce();
});
