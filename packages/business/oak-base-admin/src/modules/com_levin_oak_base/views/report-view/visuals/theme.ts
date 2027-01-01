import type { ComputedRef } from 'vue';

import { color as colors } from 'echarts/core';
import { computed, onScopeDispose, ref } from 'vue';

// 服务端、独立文件和无样式表的预览沿用旧图表首色。正式页面优先读取系统主题。
const fallback = '#6d5df5';
const hex = /^#[\da-f]{6}$/i;

function systemColor() {
  if (typeof document === 'undefined' || !document.defaultView) return fallback;
  const primary = document.defaultView
    .getComputedStyle(document.documentElement)
    .getPropertyValue('--primary')
    .trim();
  if (hex.test(primary)) return primary;
  // 框架的 CSS 变量存储 HSL 三元组，ECharts 的解析器使用逗号分隔。
  const match =
    /^(?:hsl\()?([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%\)?$/i.exec(
      primary,
    );
  if (!match) return fallback;
  const [, hue, saturation, lightness] = match;
  const value = '#' + colors.toHex(`hsl(${hue},${saturation}%,${lightness}%)`);
  return hex.test(value) ? value : fallback;
}

export function resolveChartTheme(color?: string): string {
  return color && hex.test(color) ? color : systemColor();
}

// 多张卡片共用一个根元素监听。最后一个作用域离开后释放，固定报表色不参与系统变化。
const primary = ref(fallback);
let observer: MutationObserver | undefined;
let consumers = 0;
export function useChartTheme(
  getColor: () => string | undefined,
): ComputedRef<string> {
  if (typeof document !== 'undefined') {
    if (consumers++ === 0) {
      primary.value = systemColor();
      if (typeof MutationObserver !== 'undefined') {
        observer = new MutationObserver(() => {
          primary.value = systemColor();
        });
        observer.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['style', 'class', 'data-theme', 'data-theme-mode'],
        });
      }
    }
    onScopeDispose(() => {
      if (--consumers === 0) {
        observer?.disconnect();
        observer = undefined;
      }
    });
  }
  return computed(() => {
    const fixed = getColor();
    return fixed && hex.test(fixed) ? fixed : primary.value;
  });
}

// 色阶在打印与浏览器中都返回六位十六进制，避免依赖 CSS 变量或浏览器画布。
export function mixChartColor(
  color: string,
  target: string,
  percent: number,
): string {
  const from = colors.parse(color);
  const to = colors.parse(target);
  const ratio = Math.max(0, Math.min(100, percent)) / 100;
  return (
    '#' +
    from
      .slice(0, 3)
      .map((v, i) =>
        Math.round(v + (to[i]! - v) * ratio)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

export function chartPalette(
  base?: string,
): Array<{ color: string; endColor: string }> {
  const primary = resolveChartTheme(base);
  const rgb = colors.parse(primary).slice(0, 3);
  const neutral = Math.max(...rgb) - Math.min(...rgb) < 16;
  // 以主色旋转色相。低饱和度主色没有稳定的色相，辅助色按蓝色展开。
  const tone = (offset: number, saturation: number, level: number) =>
    '#' +
    colors.toHex(
      colors.modifyHSL(
        primary,
        (h) => ((neutral ? 212 : h) + offset + 360) % 360,
        saturation,
        level,
      ),
    );
  return [0, -54, 37, 163, -28, 90].map((offset, index) => {
    const color = index
      ? tone(
          offset,
          index === 3 ? 0.88 : 0.68,
          index === 1 || index === 5 ? 0.38 : 0.53,
        )
      : primary;
    const endColor = tone(
      offset - 16,
      0.75,
      colors.lum(color, 0) > 0.55 ? 0.39 : 0.62,
    );
    return { color, endColor };
  });
}

// 背景和显式系统色不受某一张报表的固定主题色覆盖。
export function currentSystemColor() {
  return consumers ? primary.value : systemColor();
}
