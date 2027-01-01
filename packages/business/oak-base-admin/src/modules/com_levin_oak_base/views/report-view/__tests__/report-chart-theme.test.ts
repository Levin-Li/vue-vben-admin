import type { VisualStyle } from '../visuals/options';

import { effectScope, ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';

import { chartOption } from '../report-chart-option';
import {
  chartPalette,
  mixChartColor,
  resolveChartTheme,
  useChartTheme,
} from '../visuals/theme';

describe('报表图表配色', () => {
  it.each(['#146AE3', '#00aa99', '#000000', '#ffffff', '#e2457a'])(
    '%s 保留首色并生成六组不同的渐变色',
    (base) => {
      const palette = chartPalette(base);
      expect(palette).toHaveLength(6);
      expect(palette[0]!.color).toBe(base);
      expect(
        new Set(palette.map((entry) => entry.color.toLowerCase())).size,
      ).toBe(6);
      for (const { color, endColor } of palette) {
        expect(color).toMatch(/^#[a-f\d]{6}$/i);
        expect(endColor).toMatch(/^#[a-f\d]{6}$/i);
        expect(color.toLowerCase()).not.toBe(endColor.toLowerCase());
      }
      expect(chartPalette(base)).toEqual(palette);
    },
  );

  it('报表固定色优先，取消设置后继续跟随系统，打印可同步解析当前颜色', async () => {
    const style = document.documentElement.style;
    const saved = style.getPropertyValue('--primary');
    const scope = effectScope();
    try {
      style.setProperty('--primary', '240 100% 50%');
      const fixed = ref<string>();
      const theme = scope.run(() => useChartTheme(() => fixed.value))!;
      expect(theme.value).toBe('#0000ff');
      style.setProperty('--primary', '120deg 100% 50%');
      await vi.waitFor(() => expect(theme.value).toBe('#00ff00'));
      fixed.value = '#102030';
      style.setProperty('--primary', '#ff3366');
      await vi.waitFor(() => expect(resolveChartTheme()).toBe('#ff3366'));
      expect(theme.value).toBe('#102030');
      expect(resolveChartTheme(fixed.value)).toBe(theme.value);
      fixed.value = undefined;
      await vi.waitFor(() => expect(theme.value).toBe('#ff3366'));
      expect(resolveChartTheme('var(--foreign)')).toBe(theme.value);
    } finally {
      scope.stop();
      if (saved) style.setProperty('--primary', saved);
      else style.removeProperty('--primary');
    }
  });

  it('普通图和扩展图共用报表色，单图可以独立覆盖渐变和热力范围', () => {
    const themeColor = '#1888ff';
    const color = '#eb4656',
      endColor = '#ffe8d5';
    const option = (visual: VisualStyle, plotMode?: 'HEATMAP') =>
      chartOption(
        {
          type: 'BAR',
          columns: ['地区', '数量'],
          rows: [['甲', 2]],
          dimensionCount: 1,
          visual,
          plotMode,
        },
        { categories: ['甲'], series: [[2]] },
        undefined,
        1,
        400,
        250,
        16,
      );
    expect(option({ themeColor }).color).toEqual(
      chartPalette(themeColor).map((entry) => entry.color),
    );
    expect(
      option({ themeColor, color, endColor, gradient: true }).series,
    ).toMatchObject([
      {
        itemStyle: { color: { colorStops: [{ color }, { color: endColor }] } },
      },
    ]);
    expect(option({ themeColor }, 'HEATMAP').visualMap).toMatchObject({
      inRange: {
        color: [mixChartColor(themeColor, '#ffffff', 88), themeColor],
      },
    });
    expect(
      option({ themeColor, color, endColor }, 'HEATMAP').visualMap,
    ).toMatchObject({
      inRange: { color: [endColor, color] },
    });
  });
});

it('固定报表颜色不覆盖单独选择的系统色', async () => {
  const { resolveVisualColors } = await import('../visuals/options');
  const value = { themeColor: '#123456', color: 'SYSTEM', itemStyles: [{ color: '#abcabc', endColor: 'SYSTEM' }] };
  expect(resolveVisualColors(value, '#789abc')).toEqual({
    themeColor: '#123456', color: '#789abc', itemStyles: [{ color: '#abcabc', endColor: '#789abc' }],
  });
  expect(value.itemStyles[0]?.endColor).toBe('SYSTEM');
});
