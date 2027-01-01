import type { VisualStyle } from '../options';
import { createApp, h, nextTick, ref } from 'vue';
import { expect, it, vi } from 'vitest';
import { provideChartSwitch } from '../motion';
import Visual from '../visual.vue';

const { render, clear, cancel, animate } = vi.hoisted(() => {
  const cancel = vi.fn();
  const animate = vi.fn(() => ({ cancel }));
  const render = vi.fn(async (_option: unknown, _reset: boolean) => ({
    getDom: () => ({ animate }),
  }));
  return { render, clear: vi.fn(), cancel, animate };
});
vi.mock('@vben/runtime/plugins/echarts', () => ({
  EchartsUI: { template: '<div />' },
  useEcharts: () => ({ renderEcharts: render, clearEcharts: clear }),
}));
vi.mock('../metric.vue', () => ({ default: { template: '<div />' } }));

it('刷新、切屏、局部数据和卸载会取消旧动画，循环到期按最新设置重播', async () => {
  vi.useFakeTimers();
  const tab = ref(0),
    partial = ref(false),
    rows = ref([
      ['a', 2],
      ['b', 1],
    ]);
  const style = ref<VisualStyle>({
    kind: 'RANK',
    effect: 'GROW',
    loop: true,
    duration: 200,
    delay: 100,
    onRefresh: false,
    onSwitch: false,
  });
  const host = document.createElement('div');
  const app = createApp({
    setup() {
      provideChartSwitch(tab);
      return () =>
        h(Visual, {
          visual: style.value,
          rows: rows.value,
          partial: partial.value,
        });
    },
  });
  try {
    app.mount(host);
    await nextTick();
    expect(render).toHaveBeenLastCalledWith(
      expect.objectContaining({ animation: true }),
      true,
    );
    expect(animate).toHaveBeenCalledWith(
      expect.arrayContaining([{ transform: 'scale(.1)' }]),
      expect.objectContaining({ delay: 100, duration: 200 }),
    );
    await vi.advanceTimersByTimeAsync(1200);
    expect(render).toHaveBeenCalledTimes(2);
    rows.value = [
      ['b', 4],
      ['a', 3],
    ];
    await nextTick();
    expect(cancel).toHaveBeenCalled();
    expect(render).toHaveBeenLastCalledWith(
      expect.objectContaining({ animation: false }),
      false,
    );
    tab.value++;
    await nextTick();
    expect(render).toHaveBeenLastCalledWith(
      expect.objectContaining({ animation: false }),
      true,
    );
    partial.value = true;
    await nextTick();
    expect(host.textContent).toContain('部分数据');
    await vi.advanceTimersByTimeAsync(5000);
    expect(render).toHaveBeenCalledTimes(4);
    partial.value = false;
    style.value = { kind: 'RIPPLE', delay: 500, loop: false, rippleSpeed: 1 };
    rows.value = [['上海', 2]];
    await nextTick();
    await vi.advanceTimersByTimeAsync(499);
    expect(render).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(1);
    expect(render).toHaveBeenLastCalledWith(
      expect.objectContaining({ animation: true }),
      true,
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(render).toHaveBeenLastCalledWith(
      expect.objectContaining({ animation: false }),
      true,
    );
    style.value = { kind: 'STEP', loop: true };
    await nextTick();
  } finally {
    app.unmount();
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  }
});
