import type { VisualStyle } from '../visuals/options';

import { mount } from '@vue/test-utils';
import { h, nextTick, ref } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { metricSvg, singleSvg } from '../printing/print-metric';
import { metricEase, metricReading } from '../visuals/metric-reading';
import Metric from '../visuals/metric.vue';
import { provideChartSwitch } from '../visuals/motion';

const global = {
  stubs: {
    ATooltip: { inheritAttrs: false, template: '<slot />' },
    IconifyIcon: true,
  },
};
function setup(visual: VisualStyle, rows: unknown[][] = [[80]], still = false) {
  let run: FrameRequestCallback | undefined;
  vi.spyOn(performance, 'now').mockReturnValue(0);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    run = cb;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    run = undefined;
  });
  const wrapper = mount(Metric, { props: { visual, rows, still }, global });
  const step = async (time: number) => {
    await nextTick();
    run?.(time);
    await nextTick();
  };
  return { wrapper, step };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('报表指标', () => {
  it('翻牌整数位补零，保留负号、精度、业务提示和单位覆盖', () => {
    const format = { kind: 'MONEY' } as const;
    expect(
      metricReading('-10001.2000', format, {
        kind: 'FLIP',
        digits: 6,
        unit: '万元',
        prefix: '约',
        suffix: '整',
      }),
    ).toMatchObject({
      text: '约-010001.2000万元整',
      hint: '约-1万0001.2000万元整',
    });
    expect(
      metricReading('+10000.1500000', format, { kind: 'FLIP', digits: 6 }).text,
    ).toBe('+010000.15元');
    expect(metricReading('12345678901234567890.0010', format, {}).text).toBe(
      '1234,5678,9012,3456,7890.0010元',
    );
  });
  it('按字段格式区分增长率与原值，屏幕与打印均保留百分数、缺值和金额分组', async () => {
    const visual = { kind: 'CARD', yoy: true, mom: true } as const;
    const percent = { kind: 'PLAIN', unit: '%' } as const;
    const formats = [
      { kind: 'MONEY' } as const,
      percent,
      { kind: 'MONEY' } as const,
    ];
    const rows = [['120000123.45', '28.11', '-10001.20']];
    const wrapper = mount(Metric, {
      props: { visual, formats, rows, still: true },
      global,
    });
    expect(wrapper.text()).toBe('1,2000,0123.45元同比 28.11%环比 -1,0001.20元');
    expect(
      metricSvg({ visual, formats, rows }, 480, 220, false).textContent,
    ).toContain('同比 28.11%   环比 -1,0001.20元');
    const empty = [[1, null, 0]];
    await wrapper.setProps({ rows: empty });
    expect(wrapper.text()).toContain('同比 —环比 0元');
    expect(
      metricSvg({ visual, formats, rows: empty }, 480, 220, false).textContent,
    ).toContain('同比 —');
    expect(metricReading(null, percent, visual).text).toBe('—');
    expect(metricReading(0, percent, { suffix: '%' }).text).toBe('0%');
    expect(metricReading(-28.11, percent, { unit: '%' }).text).toBe('-28.11%');
    wrapper.unmount();
  });
  it('翻牌每个数字独占一格，单值组合打印沿用补位和单位', () => {
    const visual = { kind: 'FLIP', digits: 6 } as const;
    const formats = [{ kind: 'QUANTITY', unit: '笔' } as const];
    const rows = [[100]];
    const wrapper = mount(Metric, {
      props: { visual, formats, rows, still: true },
      global,
    });
    expect(wrapper.get('.flip').text()).toBe('000100');
    expect(wrapper.findAll('.flip i')).toHaveLength(6);
    const svg = singleSvg(
      { indicators: [{ title: '订单', visual, rows, formats }] },
      300,
      220,
      false,
    );
    expect(svg.textContent).toBe('订单000100笔');
    expect(
      metricReading('28.11', { kind: 'PLAIN', unit: '%' }, visual).text,
    ).toBe('000028.11%');
    wrapper.unmount();
  });
  it.each(['CARD', 'FLIP', 'RING', 'PROGRESS', 'LIQUID', 'DIAL'] as const)(
    '%s 默认启用，延迟过后按线性缓动到达终值',
    async (kind) => {
      const { wrapper, step } = setup({ kind, easing: 'linear', delay: 100 });
      const duration = ['FLIP', 'LIQUID'].includes(kind) ? 2000 : 1500;
      await step(90);
      expect(wrapper.get('.reading').text()).toBe('0');
      await step(100 + duration / 2);
      expect(wrapper.get('.reading').text()).toBe('40');
      if (kind === 'PROGRESS')
        expect(wrapper.get('.track div').attributes('style')).toContain('40%');
      if (kind === 'RING')
        expect(
          wrapper.get('[stroke-dasharray]').attributes('stroke-dasharray'),
        ).toBe('40 100');
      if (kind === 'LIQUID') expect(wrapper.findAll('.waves')).toHaveLength(2);
      if (kind === 'DIAL')
        expect(wrapper.get('[d^="M96"]').attributes('transform')).toBe(
          'rotate(-24 100 100)',
        );
      await step(100 + duration);
      expect(wrapper.get('.reading').text()).toBe('80');
      expect(wrapper.find('.waves').exists()).toBe(false);
      wrapper.unmount();
    },
  );
  it('原有指标支持格式图标、非数值和关闭刷新动画', async () => {
    const { wrapper, step } = setup({ onRefresh: false });
    await step(0);
    expect(wrapper.get('.reading').text()).toBe('0');
    await wrapper.setProps({
      ruleIcon: '▲',
      rows: [['120000123.4500']],
      formats: [{ kind: 'MONEY' }],
    });
    expect(wrapper.get('.reading').text()).toBe('▲1,2000,0123.4500元');
    await wrapper.setProps({ rows: [['***']] });
    expect(wrapper.text()).toBe('▲***');
    wrapper.unmount();
  });
  it('按行顺序绘制趋势，使用末行与原始对比值，打印禁止动画', async () => {
    const { wrapper } = setup(
      { kind: 'CARD', yoy: true, mom: true, trend: true },
      [[3], [1], [2, 0, -9]],
      true,
    );
    await nextTick();
    expect(wrapper.text()).toBe('2同比 0环比 -9');
    expect(wrapper.get('.trend path').attributes('d')).toBe(
      'M2 4 L100 36 L198 20',
    );
    await wrapper.setProps({
      visual: { kind: 'CARD', mom: true, enabled: false },
      rows: [[55, -1]],
    });
    expect(wrapper.text()).toBe('55环比 -1');
    wrapper.unmount();
  });
  it('关闭切屏动画覆盖重建和复用', async () => {
    const index = ref(0);
    const key = ref(0);
    const wrapper = mount(
      {
        setup() {
          provideChartSwitch(index);
          return () =>
            h(Metric, {
              key: key.value,
              visual: { onSwitch: false },
              rows: [[92]],
            });
        },
      },
      { global },
    );
    await nextTick();
    expect(wrapper.get('.reading').text()).toBe('0');
    index.value++;
    await nextTick();
    expect(wrapper.get('.reading').text()).toBe('92');
    key.value++;
    await nextTick();
    expect(wrapper.get('.reading').text()).toBe('92');
    wrapper.unmount();
  });
  it('刷新从上次读数过渡，完成时保留原始大数精度', async () => {
    const { wrapper, step } = setup({ kind: 'CARD', easing: 'linear' });
    await step(1500);
    await wrapper.setProps({ rows: [[60]] });
    await step(750);
    expect(wrapper.get('.reading').text()).toBe('70');
    expect(wrapper.get('.sr-only').text()).toBe('60');
    await wrapper.setProps({ rows: [['12345678901234567890.0100']] });
    await step(1500);
    expect(wrapper.text()).toBe('12345678901234567890.0100');
    wrapper.unmount();
  });
  it('循环重播并清理定时器', async () => {
    vi.useFakeTimers();
    const { wrapper, step } = setup({ loop: true });
    await step(1500);
    expect(wrapper.get('.reading').text()).toBe('80');
    await vi.advanceTimersByTimeAsync(600);
    expect(wrapper.get('.reading').text()).toBe('0');
    await step(1500);
    wrapper.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('缓动曲线保持端点', () => {
    for (const ease of ['cubicInOut', 'bounceOut', 'cubicOut'] as const) {
      expect(metricEase(0, ease)).toBe(0);
      expect(metricEase(1, ease)).toBe(1);
    }
  });
});
