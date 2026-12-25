import type { GradientTarget } from '@vben-core/foundation/preferences';
import { TinyColor } from '@vben-core/foundation/shared/color';

export interface DefaultBackgroundPreview {
  color: string;
  transparency: number;
  image?: string;
  native?: boolean;
}

// 只读取本应用现有渲染部位，主题材质不转换为可编辑或持久化的任意 CSS。
const selectors: Partial<Record<GradientTarget, string>> = {
  baseBackground: '.galaxy-layout',
  contentBackground: 'main[data-vben-layout]',
  sidebar: 'aside.layout-sidebar',
  tabbarBackground: '.layout-tabbar',
  menuBackground: '.layout-sidebar-scrollbar',
  menuHover: 'aside.layout-sidebar .vben-menu-item:not(.is-active)',
  header: 'header.bg-header',
  headerMenuBackground: 'header.bg-header .vben-menu',
  headerMenuTheme:
    'header.bg-header .vben-menu-item, header.bg-header .vben-sub-menu-content',
  footerBackground: '.galaxy-layout footer',
  crudToolbar: '.vben-crud-page .vben-crud-list-toolbar',
  crudQuery: '.vben-crud-page .vben-crud-search-section',
  crudHeader:
    '.vben-crud-page .ant-table-thead th:not(.ant-table-cell-scrollbar)',
  crudRows: '.vben-crud-page .ant-table-tbody > tr.ant-table-row > td',
  tableHover: '.vben-crud-page .ant-table-tbody > tr.ant-table-row > td',
};

// 现代主题可能输出 color(srgb)，统一转换成选择器可编辑的 HEX 和透明度。
export function parseBackgroundPreview(
  color: string,
  image?: string,
): DefaultBackgroundPreview {
  const srgb = color.match(
    /^color\(srgb\s+([\d.e+-]+)\s+([\d.e+-]+)\s+([\d.e+-]+)(?:\s*\/\s*([\d.e+-]+))?\)$/i,
  );
  const parsed = srgb
    ? new TinyColor({
        r: Number(srgb[1]) * 255,
        g: Number(srgb[2]) * 255,
        b: Number(srgb[3]) * 255,
        a: Number(srgb[4] ?? 1),
      })
    : new TinyColor(color.replace(/deg\b/g, ''));
  let value = parsed;
  if (!value.isValid && typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('2d');
    if (context) {
      context.fillStyle = '#010203';
      context.fillStyle = color;
      if (context.fillStyle !== '#010203') {
        context.fillRect(0, 0, 1, 1);
        const pixel = context.getImageData(0, 0, 1, 1).data;
        value = new TinyColor({
          r: pixel[0]!,
          g: pixel[1]!,
          b: pixel[2]!,
          a: pixel[3]! / 255,
        });
      }
    }
  }
  if (!value.isValid) value = new TinyColor('#ffffff');
  return {
    color: value.toHexString(),
    transparency: Math.round((1 - value.getAlpha()) * 100),
    ...(image && image !== 'none' ? { image } : {}),
  };
}

// 不存在的区域直接使用主题令牌回退，不挂载采样 DOM 或业务组件。
export function readDefaultBackgroundPreviews(
  targets: GradientTarget[],
  isDefault: (target: GradientTarget) => boolean,
  fallbackFor: (target: GradientTarget) => DefaultBackgroundPreview,
): Partial<Record<GradientTarget, DefaultBackgroundPreview>> {
  if (typeof document === 'undefined') return {};
  const layout = document.querySelector<HTMLElement>('.galaxy-layout');
  if (!layout) return {};
  const result: Partial<Record<GradientTarget, DefaultBackgroundPreview>> = {};
  for (const target of targets) {
    if (!isDefault(target)) continue;
    const fallback = fallbackFor(target);
    let element = selectors[target]
      ? document.querySelector<HTMLElement>(selectors[target]!)
      : null;
    if (target === 'headerMenuTheme')
      element =
        document.querySelector<HTMLElement>(
          'header.bg-header .vben-menu-item.is-active, header.bg-header .vben-sub-menu.is-active > .vben-sub-menu-content, header.bg-header .vben-sub-menu-content.is-active',
        ) || element;
    if (!element) {
      result[target] = fallback;
      continue;
    }
    const style = getComputedStyle(element);
    let color = style.backgroundColor;
    let image = style.backgroundImage;
    if (target === 'menuHover') {
      color =
        style.getPropertyValue('--menu-item-hover-background-color').trim() ||
        new TinyColor(fallback.color).toRgbString();
      image = 'none';
    }
    if (
      target === 'headerMenuTheme' &&
      !element.classList.contains('is-active')
    ) {
      color =
        style.getPropertyValue('--menu-item-active-background-color').trim() ||
        new TinyColor(fallback.color).toRgbString();
      image = fallback.image || 'none';
    }
    if (target === 'tableHover') {
      color =
        getComputedStyle(layout)
          .getPropertyValue('--dark-table-row-hover-color')
          .trim() ||
        style.getPropertyValue('--record-hover').trim() ||
        '#f8fafe';
      image = 'none';
    }
    result[target] = parseBackgroundPreview(color, image);
  }
  return result;
}
