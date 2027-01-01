import { mount, flushPromises } from '@vue/test-utils';
import { reactive } from 'vue';
import { it, expect, vi } from 'vitest';
import Gallery from '../report-chart-gallery.vue';
import Themes from '../report-theme-settings.vue';
import { examples, extensions, families, glyphs } from '../chart-catalog';
import catalog from '../chart-examples/catalog.json';
import { importTheme } from '../report-theme-file';
import { addComponent, newReportDesign } from '../report-design';
import {
  officialThemes,
  presetKeys,
  validChartTheme,
  themeBackground,
} from '../../report-view/visuals/official-themes';
import { chartOption } from '../../report-view/report-chart-option';
import { visualOption } from '../../report-view/visuals/build';
import { graphSvg } from '../../report-view/printing/print-svg';
import type { VisualStyle } from '../../report-view/visuals/options';

vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({ userInfo: null }),
}));

it('官方分类只展开样式，所有可用映射都有本地缩略图，参考项不触发套用', async () => {
  const w = mount(Gallery, { props: { mode: 'PIE' } });
  try {
    expect(
      [...families, ...extensions].every((i) => i.icon || glyphs[i.key]),
    ).toBe(true);
    expect(
      Object.keys(examples).filter(
        (id) => !catalog.some((item) => item.id === id),
      ),
    ).toEqual([]);
    expect(catalog.every((i) => /^[a-z0-9_-]+$/i.test(i.id))).toBe(true);
    for (const type of families) {
      await w.get('[data-visual-kind="' + type.key + '"]').trigger('click');
      await w.get('.reference-toggle').trigger('click');
      expect(w.findAll('[data-example]').length, type.key).toBeGreaterThan(0);
      expect(
        w.findAll('.examples img').every((img) => img.attributes('src')),
      ).toBe(true);
      for (const link of w.findAll('a')) {
        expect(link.attributes('href')).toMatch(
          /^https:\/\/echarts.apache.org\/examples\/zh\/editor.html\?c=/,
        );
        expect(link.text()).toContain('仅供参考');
      }
    }
    expect(w.emitted('choose')).toBeUndefined();
    await w.get('input').setValue('Smoothed Line');
    await w.get('[data-example="line-smooth"]').trigger('click');
    expect(w.emitted('choose')).toEqual([['LINE', 'line-smooth']]);
  } finally {
    w.unmount();
  }
});

it('切换默认、预设和单图自定义后可恢复继承，序列化只包含配置', async () => {
  const design = reactive(newReportDesign('测试'));
  const component = addComponent(design, '');
  component.type = 'LINE';
  component.selectedFields = ['time', 'amount'];
  const w = mount(Themes, { props: { design } });
  const click = (s: string) =>
    w
      .findAll('button')
      .find((b) => b.text() === s)!
      .trigger('click');
  try {
    expect(
      w.get('[data-chart-theme="default"]').attributes('aria-pressed'),
    ).toBe('true');
    expect(w.findAll('[data-chart-theme]')).toHaveLength(14);
    await w.get('.more').trigger('click');
    expect(w.findAll('[data-chart-theme]')).toHaveLength(6);
    await w.get('[data-chart-theme="chalk"]').trigger('click');
    expect(design.styleDefaults?.chartTheme?.preset).toBe('chalk');
    await w.setProps({ component: reactive(component) });
    expect(w.find('[data-chart-theme]').exists()).toBe(false);
    expect(w.text()).toContain('主题 · 跟随报表');
    await click('单独设置');

    await w.get('[data-chart-theme="vintage"]').trigger('click');
    await click('高级自定义');
    await w.get('[aria-label="右移颜色"]').trigger('click');
    await w.get('[aria-label="线宽"]').setValue('6');
    await flushPromises();
    const theme = JSON.parse(JSON.stringify(component.visual?.chartTheme));
    expect(theme.colors[0]).toBe(officialThemes.vintage.colors[1]);
    expect(theme.settings.line.size).toBe(6);
    expect(validChartTheme(theme)).toBe(true);
    expect(importTheme(JSON.stringify(theme))).toEqual(theme);
    await click('完成自定义');
    await click('跟随报表');
    expect(component.visual?.chartTheme).toBeUndefined();
    expect(design.styleDefaults?.chartTheme).toEqual({ preset: 'chalk' });
    expect(component.selectedFields).toEqual(['time', 'amount']);
  } finally {
    w.unmount();
  }
});

it('官方主题导入只读取支持的颜色和图例，不接收函数或资源地址', () => {
  expect(
    importTheme(
      JSON.stringify({
        themeName: '主题',
        version: 1,
        theme: {
          color: ['#fff', '#123456'],
          backgroundColor: 'rgba(0,0,0,0)',
          formatter: 'ignored',
        },
      }),
    ),
  ).toEqual({
    name: '主题',
    preset: 'default',
    colors: ['#ffffff', '#123456'],
    background: 'transparent',
  });
  for (const payload of [
    { preset: 'unknown' },
    { preset: 'dark', colors: ['#123456', 'url(x)'] },
    { preset: 'default', settings: { line: { size: 9 } } },
    { preset: 'v5', script: 'bad' },
    { preset: 'v5', colors: Array(21).fill('#fafafa') },
  ])
    expect(validChartTheme(payload)).toBe(false);
  expect(() => importTheme('alert(1)')).toThrow();
  expect(themeBackground({ preset: 'chalk' })).toBe('#293441');
  expect(themeBackground({ preset: 'chalk', background: 'transparent' })).toBe(
    '#00000000',
  );
});

const values = { categories: ['华东', '华南', '西北'], series: [[32, 52, 16]] };
const props = {
  type: 'PIE' as const,
  dimensionCount: 1,
  columns: ['地区', '金额'],
  rows: [
    ['华东', 32],
    ['华南', 52],
    ['西北', 16],
  ],
  pieStyle: { type: 'ROSE' as const, holePercent: 12 },
};
it.each(presetKeys)(
  '预览和打印共用官方 %s 色板，玫瑰扇区保持数据顺序',
  (preset) => {
    const visual: VisualStyle = { chartTheme: { preset } };
    const opt = chartOption(
      { ...props, visual },
      values,
      undefined,
      1,
      480,
      280,
      16,
    );
    expect(opt.color).toEqual(officialThemes[preset].colors);
    expect(opt.series).toMatchObject([
      {
        roseType: 'radius',
        data: [{ value: 32 }, { value: 52 }, { value: 16 }],
      },
    ]);
    const svg = graphSvg(
      { props: { ...props, visual }, value: values },
      480,
      280,
      false,
    );
    expect(svg.outerHTML.toLowerCase()).toContain(
      officialThemes[preset].colors[0].toLowerCase(),
    );
    expect(
      visualOption({ ...visual, kind: 'ROSE' }, props.rows, true).color,
    ).toEqual(opt.color);
  },
);
it('折线可使用平滑、直线、堆叠及渐变面积，不替换原始数据', () => {
  for (const variant of [
    'line-smooth',
    'line-simple',
    'line-stack',
    'area-stack',
    'area-basic',
    'area-stack-gradient',
  ] as const) {
    const opt = chartOption(
      {
        ...props,
        type: 'LINE',
        visual: { chartTheme: { preset: 'default' }, lineVariant: variant },
        plotMode: variant.startsWith('area') ? 'AREA' : undefined,
      },
      values,
      undefined,
      1,
      480,
      280,
      16,
    );
    const series = Array.isArray(opt.series) ? opt.series[0] : undefined;
    expect(series).toMatchObject({
      type: 'line',
      smooth: ['line-smooth', 'area-stack-gradient'].includes(variant),
      data: values.series[0],
    });
    if (variant.includes('stack'))
      expect(series).toMatchObject({ stack: 'total' });
  }
});

it('手选背景优先，显式透明不会恢复深色底，单图可覆盖再恢复继承', async () => {
  const { h, nextTick } = await import('vue');
  const { provideSurfaceDefaults, useChartBackground, useVisualTheme } =
    await import('../../report-view/visuals/theme-context');
  const design = reactive(newReportDesign('继承'));
  design.styleDefaults = { chartTheme: { preset: 'chalk' } };
  const chart = reactive(addComponent(design, ''));
  const probe = {
    setup() {
      const surface = useChartBackground(() => chart);
      const theme = useVisualTheme(
        () => chart.visual,
        () => surface.value?.color,
      );
      return () =>
        h(
          'span',
          [theme.value.chartTheme?.preset, surface.value?.color].join(' '),
        );
    },
  };
  const wrapper = mount({
    setup() {
      provideSurfaceDefaults(() => design.styleDefaults);
      return () => h(probe);
    },
  });
  try {
    expect(wrapper.text()).toBe('chalk #293441');
    design.styleDefaults.chartBackground = { color: '#ffffff' };
    await nextTick();
    expect(wrapper.text()).toBe('chalk #ffffff');
    chart.background = { color: '#00000000' };
    chart.visual = { chartTheme: { preset: 'vintage' } };
    await nextTick();
    expect(wrapper.text()).toBe('vintage #00000000');
    delete chart.background;
    delete design.styleDefaults.chartBackground;
    await nextTick();
    expect(wrapper.text()).toBe('vintage #fef8ef');
    delete chart.visual.chartTheme;
    await nextTick();
    expect(wrapper.text()).toBe('chalk #293441');
  } finally {
    wrapper.unmount();
  }
});

it('默认圆角和平滑，单图主题参数和标签颜色在交互与打印模式一致', () => {
  const visual: VisualStyle = {
    chartTheme: {
      preset: 'chalk',
      legend: 'bottom',
      text: '#ffffee',
      settings: { line: { labels: true, size: 5 } },
    },
  };
  for (const interactive of [true, false]) {
    const option = chartOption(
      { ...props, type: 'LINE', visual },
      values,
      undefined,
      1,
      540,
      300,
      16,
      undefined,
      interactive ? () => '' : undefined,
    );
    expect(option.legend).toMatchObject({
      show: true,
      bottom: 0,
      textStyle: { color: '#ffffee' },
    });
    expect(option.series).toMatchObject([
      {
        smooth: true,
        label: { show: true, color: '#ffffee' },
        lineStyle: { width: 5 },
      },
    ]);
    const bar = chartOption(
      { ...props, type: 'BAR', visual },
      values,
      undefined,
      1,
      540,
      300,
      16,
    );
    expect(bar.series).toMatchObject([
      { itemStyle: { borderRadius: [4.8, 4.8, 0, 0] } },
    ]);
  }
});

it('卡片装饰随标识稳定，切换显示值不读业务值', async () => {
  const { default: Corner } =
    await import('../../report-view/visuals/metric-corner.vue');
  const w = mount(Corner, { props: { seed: 'card-01', ink: '#5070dd' } });
  try {
    const svg = w.get('svg').html();
    expect(w.attributes('aria-hidden')).toBe('true');
    await w.setProps({ ink: '#ababab' });
    expect(w.get('svg').html()).toBe(svg);
    await w.setProps({ seed: 'card-02' });
    expect(w.get('svg').html()).not.toBe(svg);
  } finally {
    w.unmount();
  }
});

it('整张报表取消不落盘，应用只替换默认方案，单图主题和背景仍独立', async () => {
  const { default: Defaults } = await import('../report-theme-defaults.vue');
  const design = reactive(newReportDesign('统一外观'));
  design.styleDefaults = {
    chartColor: '#2563EB',
    chartBackground: { color: '#fcfaf8' },
  };
  const chart = addComponent(design, '');
  chart.visual = { chartTheme: { preset: 'vintage' } };
  chart.background = { color: '#00000000' };
  const before = JSON.stringify(design);
  const w = mount(Defaults, {
    props: { design },
    global: {
      stubs: {
        ReportThemeSamples: true,
      },
    },
  });
  try {
    for (const action of ['cancel', 'apply']) {
      await w.get('.open-theme').trigger('click');
      await w.get('[data-chart-theme="macarons"]').trigger('click');
      expect(JSON.stringify(design)).toBe(before);
      await w.get(action === 'cancel' ? '.ant-modal-footer .ant-btn-default' : '.ant-modal-footer .ant-btn-primary').trigger('click');
      if (action === 'cancel') expect(JSON.stringify(design)).toBe(before);
    }
    expect(design.styleDefaults).toEqual({
      chartTheme: { preset: 'macarons' },
      chartBackground: { color: '#fcfaf8' },
    });
    expect(design.components).toEqual(JSON.parse(before).components);
    expect(w.emitted('editing')).toEqual([[true], [false], [true], [false]]);
  } finally {
    w.unmount();
  }
});
