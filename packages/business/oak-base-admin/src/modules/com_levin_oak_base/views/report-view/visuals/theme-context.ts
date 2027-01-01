import {
  defaultTheme,
  themeBackground,
  themeColors,
  validChartTheme,
} from './official-themes';
import type { ComputedRef, InjectionKey } from 'vue';
import { resolveVisualColors, type VisualStyle } from './options';
import { computed, inject, provide } from 'vue';
import { resolveChartTheme, useChartTheme } from './theme';

const chartThemeKey: InjectionKey<ComputedRef<string>> =
  Symbol('report-chart-theme');

export function provideChartTheme(read: () => string | undefined) {
  const color = useChartTheme(read);
  provide(chartThemeKey, color);
  return color;
}

export function useVisualTheme(
  read: () => VisualStyle | undefined,
  surface?: () => string | undefined,
) {
  const color = inject(chartThemeKey, undefined);
  const defaults = inject(surfaceKey, undefined);
  return computed<VisualStyle>(() => {
    const visual = resolveVisualColors(read() ?? {});
    const selected = visual.chartTheme ?? defaults?.value?.chartTheme;
    const chartTheme = validChartTheme(selected)
      ? selected
      : defaults?.value?.chartColor
        ? undefined
        : defaultTheme;
    return {
      ...visual,
      chartTheme,
      surfaceColor: surface?.(),
      themeColor: chartTheme
        ? themeColors(chartTheme)[0]
        : (color?.value ?? resolveChartTheme()),
    };
  });
}

type Defaults =
  import('../../../api/report-definition-management-service').ReportPageDesign['styleDefaults'];
type Panel =
  import('../../../api/report-definition-management-service').ReportComponent;
const surfaceKey: InjectionKey<ComputedRef<Defaults>> = Symbol(
  'report-surface-defaults',
);

export function provideSurfaceDefaults(read: () => Defaults) {
  provide(surfaceKey, computed(read));
}

export function useLayoutBackground() {
  const defaults = inject(surfaceKey, undefined);
  return computed(() => defaults?.value?.layoutBackground);
}

export function useChartBackground(
  read: () => Panel | Pick<Panel, 'tone' | 'background' | 'visual'>,
) {
  const defaults = inject(surfaceKey, undefined);
  return computed(() => {
    const item = read();
    if (item.background) return item.background;
    if (item.tone && item.tone !== 'INHERIT' && item.tone !== 'NEUTRAL') return;
    const theme = item.visual?.chartTheme ?? defaults?.value?.chartTheme;
    if (!defaults?.value?.chartBackground && validChartTheme(theme)) {
      return { color: themeBackground(theme) };
    }
    // 老报表没有默认值时继续使用原卡片底色。新增图表在未指定默认值时透明。
    return (
      defaults?.value?.chartBackground ??
      (item.tone === 'INHERIT' ? { color: '#00000000' } : undefined)
    );
  });
}
