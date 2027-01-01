import { flushPromises, mount } from '@vue/test-utils';
import { h, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ReportChart from '../report-chart.vue';
import { chartOption } from '../report-chart-option';
import { chartPalette } from '../visuals/theme';
import { provideChartSwitch } from '../visuals/motion';

const chart = vi.hoisted(() => ({
  renderEcharts: vi.fn(),
  clearEcharts: vi.fn(),
  getChartInstance: vi.fn(),
}));
vi.mock('@vben/runtime/plugins/echarts', () => ({
  EchartsUI: { name: 'EchartsUI', template: '<div data-chart></div>' },
  useEcharts: () => chart,
}));

const props = {
  type: 'BAR' as const,
  columns: ['季度', '收入'],
  rows: [
    ['一', 120],
    ['二', 180],
  ],
};
const latest = () => chart.renderEcharts.mock.calls.at(-1)!;
beforeEach(() => {
  vi.clearAllMocks();
  chart.renderEcharts.mockResolvedValue({ on: vi.fn(), off: vi.fn() });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('报表动画', () => {
  it.each([
    ['LINE', 2000],
    ['BAR', 1200],
    ['PIE', 1500],
  ] as const)('旧定义 %s 默认启用入场及刷新动画', async (type, duration) => {
    const wrapper = mount(ReportChart, { props: { ...props, type } });
    await flushPromises();
    const option = latest()[0];
    expect(option.animation).toBe(true);
    expect(option.series[0]).toMatchObject({
      animationDuration: duration,
      animationEasing: 'cubicOut',
    });
    if (type === 'PIE')
      expect(option.series[0].animationType).toBe('expansion');
    await wrapper.setProps({ rows: [['一', 80]] });
    expect(latest()[1]).toBe(false);
    expect(latest()[0].animationDurationUpdate).toBe(duration);
    wrapper.unmount();
  });

  it('独立控制刷新、切页、全局关闭并保留系列时间设置', async () => {
    const tab = ref(0);
    const rows = ref(props.rows);
    const enabled = ref(true);
    const wrapper = mount({
      setup() {
        provideChartSwitch(tab);
        return () =>
          h(ReportChart, {
            ...props,
            rows: rows.value,
            visual: {
              enabled: enabled.value,
              delay: 400,
              duration: 900,
              easing: 'linear',
              onSwitch: false,
              onRefresh: false,
            },
          });
      },
    });
    await flushPromises();
    expect(latest()[0].series[0]).toMatchObject({
      animation: true,
      animationDelay: 400,
      animationDuration: 900,
      animationEasing: 'linear',
    });
    tab.value++;
    await flushPromises();
    expect(latest()[0].animation).toBe(false);
    rows.value = [['二', 200]];
    await flushPromises();
    expect(latest()[1]).toBe(false);
    expect(latest()[0].animation).toBe(false);
    enabled.value = false;
    await flushPromises();
    expect(latest()[0].animation).toBe(false);
    wrapper.unmount();
  });

  it.each(['FADE', 'GROW'] as const)(
    '显式 %s 接管入场效果，卸载后取消',
    async (effect) => {
      const cancel = vi.fn();
      const animate = vi.fn(() => ({ cancel }));
      const wrapper = mount(ReportChart, { props });
      const element = wrapper.get('[data-chart]').element;
      Object.defineProperty(element, 'animate', { value: animate });
      await wrapper.setProps({ visual: { effect, delay: 60, duration: 750 } });
      await flushPromises();
      expect(latest()[0].animation).toBe(false);
      expect(animate).toHaveBeenCalledWith(
        expect.arrayContaining([
          effect === 'FADE' ? { opacity: 0 } : { transform: 'scale(.1)' },
        ]),
        expect.objectContaining({ delay: 60, duration: 750 }),
      );
      wrapper.unmount();
      expect(cancel).toHaveBeenCalledOnce();
    },
  );

  it('尺寸变化保留缩放，不重播入场动画', async () => {
    let resize: (width: number) => void;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly callback: ResizeObserverCallback) {}
        observe(element: HTMLElement) {
          if (!element.hasAttribute('data-chart')) return;
          resize = (width) =>
            this.callback(
              [{ contentRect: { width, height: 300 } } as ResizeObserverEntry],
              this,
            );
        }
        unobserve() {}
        disconnect() {}
      },
    );
    const on = vi.fn();
    const zoomWindow = { start: 25, end: 75 };
    chart.renderEcharts.mockResolvedValueOnce({ on, off: vi.fn() });
    chart.getChartInstance.mockReturnValueOnce({
      getOption: () => ({ dataZoom: [zoomWindow] }),
    });
    const wrapper = mount(ReportChart, { props });
    await flushPromises();
    expect(latest()[0].animation).toBe(true);
    on.mock.calls.find(([event]) => event === 'datazoom')![1]();
    resize!(620);
    await flushPromises();
    expect(latest()[0].animation).toBe(false);
    expect(latest()[1]).toBe(false);
    expect(latest()[0].dataZoom[0]).toMatchObject(zoomWindow);
    wrapper.unmount();
  });

  it('渐变不会抹去多指标的不同颜色', () => {
    const option = chartOption(
      {
        ...props,
        dimensionCount: 1,
        columns: ['季度', '收入', '支出'],
        visual: { color: '#123456', gradient: true },
      },
      {
        categories: ['一', '二'],
        series: [
          [120, 180],
          [50, 60],
        ],
      },
      undefined,
      1,
      400,
      300,
      16,
    );
    const first = chartPalette('#123456')[0]!;
    const second = chartPalette()[1]!;
    expect(first.color).not.toBe(second.color);
    expect(option.series).toMatchObject([
      {
        itemStyle: {
          color: {
            colorStops: [{ color: '#123456' }, { color: first.endColor }],
          },
        },
      },
      {
        itemStyle: {
          color: {
            colorStops: [{ color: second.color }, { color: second.endColor }],
          },
        },
      },
    ]);
  });

  it('循环保持本地数据，卸载后终止重播', async () => {
    vi.useFakeTimers();
    const wrapper = mount(ReportChart, {
      props: { ...props, visual: { loop: true, duration: 1000, delay: 200 } },
    });
    await flushPromises();
    const element = wrapper.get('[data-chart]').element;
    Object.defineProperties(element, {
      clientWidth: { value: 420 },
      clientHeight: { value: 250 },
    });
    const before = chart.renderEcharts.mock.calls.length;
    await vi.advanceTimersByTimeAsync(2000);
    expect(chart.renderEcharts).toHaveBeenCalledTimes(before + 1);
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(4000);
    expect(chart.renderEcharts).toHaveBeenCalledTimes(before + 1);
  });

  it('静态输出继承柱形样式并禁用动画', () => {
    const option = chartOption(
      {
        ...props,
        dimensionCount: 1,
        visual: {
          barWidth: 20,
          barGap: 15,
          radius: 4,
          color: '#abcdef',
          gradient: true,
        },
      },
      { categories: ['一', '二'], series: [[120, 180]] },
      undefined,
      1,
      400,
      300,
      16,
    );
    expect(option.animation).toBe(false);
    expect(option.series).toMatchObject([
      {
        barWidth: 20,
        barGap: '15%',
        itemStyle: { borderRadius: 4, color: { type: 'linear' } },
      },
    ]);
  });
});
