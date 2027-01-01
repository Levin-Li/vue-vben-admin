import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import { graphSvg } from '../printing/print-svg';
import { chartOption } from '../report-chart-option';
import ReportChart from '../report-chart.vue';

const chart = vi.hoisted(() => ({
  renderEcharts: vi.fn(),
  clearEcharts: vi.fn(),
  getChartInstance: vi.fn(),
}));
vi.mock('@vben/runtime/plugins/echarts', () => ({
  EchartsUI: { name: 'EchartsUI', template: '<div></div>' },
  useEcharts: () => chart,
}));

// 首行已由数据集排序，后续行特意不按金额排序，核对交互索引不变。
function horizontal(count: number) {
  const categories = Array.from(
    { length: count },
    (_, i) => '华东区域客户名称' + (i + 1),
  );
  const amounts = categories.map((_, i) => (i === 0 ? 9200 : i));
  return {
    props: {
      type: 'BAR' as const,
      plotMode: 'HORIZONTAL' as const,
      dimensionCount: 1,
      columns: ['公司', '金额'],
      rows: categories.map((name, i) => [name, amounts[i]!]),
    },
    value: { categories, series: [amounts] },
  };
}

describe('横向条形和组合图的坐标可读性', () => {
  it.each([320, 720])(
    '%s 宽度下十行从上往下显示，纸张保留全部名称',
    (width) => {
      const data = horizontal(10);
      const option = chartOption(
        data.props,
        data.value,
        undefined,
        1,
        width,
        200,
        16,
        undefined,
        () => '',
      );
      expect(option.yAxis).toMatchObject({
        inverse: true,
        data: data.value.categories,
        axisLabel: { interval: 0, hideOverlap: false, overflow: 'breakAll' },
      });
      expect(option.series).toMatchObject([{ data: data.value.series[0] }]);
      expect(option.dataZoom).toMatchObject([
        { disabled: true },
        { show: false },
      ]);
      const svg = graphSvg(data, width, 200, false);
      const positions = data.value.categories.map((name) => {
        const text = Array.from(svg.querySelectorAll('text')).find(
          (node) => node.textContent === name,
        );
        expect(text, name).toBeDefined();
        const translate = text!
          .getAttribute('transform')
          ?.match(/translate\([^, ]+[, ]+([\d.]+)/);
        return Number(translate?.[1] ?? text!.getAttribute('y'));
      });
      expect(positions.every((y, i) => i === 0 || y > positions[i - 1]!)).toBe(
        true,
      );
    },
  );

  it('多行缩放条位于右侧，初始行数取决于高度，打印不裁剪', () => {
    const { props, value } = horizontal(50);
    const build = (height: number) =>
      chartOption(
        props,
        value,
        undefined,
        1,
        450,
        height,
        16,
        undefined,
        () => '',
      );
    const small = build(250),
      large = build(480);
    expect(small.dataZoom).toMatchObject([
      { yAxisIndex: 0, startValue: 0 },
      { show: true, orient: 'vertical', right: 0 },
    ]);
    const end = (option: typeof small) =>
      (option.dataZoom as Array<{ endValue: number }>)[0]!.endValue;
    expect(end(large)).toBeGreaterThan(end(small));
    expect(end(large)).toBeLessThan(49);
    expect(
      chartOption(props, value, undefined, 1, 450, 250, 16).dataZoom,
    ).toEqual([]);
  });

  it('柱线量级差异大时分轴，保留两侧的原值和图例名，同量级共轴且显式双轴不变', () => {
    const build = (
      a: number,
      b: number,
      plotMode: 'COMBO' | 'DUAL' = 'COMBO',
    ) =>
      chartOption(
        {
          type: 'BAR',
          dimensionCount: 1,
          plotMode,
          columns: ['月', '金额', '均值'],
          rows: [['一', a, b]],
        },
        { categories: ['一'], series: [[a], [b]] },
        undefined,
        1,
        460,
        260,
        16,
      );
    for (const [a, b] of [
      [9200, 960],
      [-1, 5],
      [2, -50],
    ] as const) {
      const option = build(a, b);
      expect(option.yAxis).toHaveLength(2);
      expect(option.series).toMatchObject([
        { name: '金额', yAxisIndex: 0, data: [a] },
        { name: '均值', yAxisIndex: 1, data: [b] },
      ]);
      const { formatter } = option.legend as {
        formatter: (name: string) => string;
      };
      expect(formatter('金额')).toBe('金额（左轴）');
      expect(formatter('均值')).toBe('均值（右轴）');
    }
    expect(build(30, 65).yAxis).toMatchObject({ type: 'value' });
    expect(build(0, 65).yAxis).toMatchObject({ type: 'value' });
    expect(build(30, 65, 'DUAL').yAxis).toHaveLength(2);
  });

  it('组合图刷新跨量级时重建坐标，保留原分类的缩放，稳定量级继续合并', async () => {
    const on = vi.fn();
    chart.renderEcharts.mockResolvedValue({ on, off: vi.fn() });
    chart.getChartInstance.mockReturnValue({
      getOption: () => ({ dataZoom: [{ start: 25, end: 75 }] }),
    });
    const wrapper = mount(ReportChart, {
      props: {
        type: 'BAR',
        plotMode: 'COMBO',
        columns: ['月', '金额', '均值'],
        rows: [['一', 9200, 960]],
      },
    });
    try {
      await flushPromises();
      on.mock.calls.find(([event]) => event === 'datazoom')![1]();
      await wrapper.setProps({ rows: [['一', 1200, 960]] });
      const latest = () => chart.renderEcharts.mock.calls.at(-1)!;
      expect(latest()).toHaveLength(1);
      expect(latest()[0].yAxis.type).toBe('value');
      expect(latest()[0].dataZoom[0]).toMatchObject({ start: 25, end: 75 });
      await wrapper.setProps({ rows: [['一', 1250, 980]] });
      expect(latest()[1]).toBe(false);
    } finally {
      wrapper.unmount();
    }
  });
});
