import { useEffectiveRootFontSize } from '@vben-core/foundation/composables';
import { DESIGN_ROOT_SIZE } from '@vben-core/foundation/shared/utils';

export {
  interfaceZoom,
  toDesignRem,
  toFixedPx,
  viewportToLayout,
} from '@vben-core/foundation/shared/utils';

// Ant 接受数字或 CSS 长度。只将视口单位限制在 zoom 后的逻辑视口内。
export function modalLength(value: number | string) {
  if (
    typeof value === 'number' ||
    value.includes('--admin-interface-viewport-')
  )
    return value;
  return value.replaceAll(/(\d+(?:\.\d+)?|\.\d+)v(w|h)\b/g, (_, size, axis) => {
    const name = axis === 'w' ? 'width' : 'height';
    return `calc(var(--admin-interface-viewport-${name}, 100v${axis}) * ${Number(size) / 100})`;
  });
}

// 仅用于内置设计宽度，外部传入的像素配置仍按其原有单位解析。
export function designModalWidth(width: `${number}rem`) {
  return modalLength(`min(${width}, calc(100vw - 2rem))`);
}

// 根据弹窗上限规划列数。显式 rem 使用当前根字号，旧 px 和数字已经是布局像素。
export function getConfiguredModalMaxWidthPx(
  value?: number | string,
  rootSize = DESIGN_ROOT_SIZE,
  viewport?: { width: number; height: number },
  axis: 'height' | 'width' = 'width',
) {
  if (typeof value === 'number')
    return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string') return undefined;
  // 页面设置中的单一相对长度以可用逻辑视口为准。复合 CSS 表达式继续沿用内置上限。
  const relative = value
    .trim()
    .match(/^(\d+(?:\.\d+)?|\.\d+)(%|vw|vh|vmin|vmax)$/i);
  if (viewport && relative) {
    const { width, height } = viewport;
    const bases = {
      '%': viewport[axis],
      vw: width,
      vh: height,
      vmin: Math.min(width, height),
      vmax: Math.max(width, height),
    };
    const unit = relative[2]!.toLowerCase() as keyof typeof bases;
    const result = (Number(relative[1]) * bases[unit]) / 100;
    return Number.isFinite(result) ? result : undefined;
  }
  const last = [
    ...value.matchAll(/(?<![\w.-])(\d+(?:\.\d+)?|\.\d+)(px|rem)\b/g),
  ].at(-1);
  if (!last) return undefined;
  const width = Number(last[1]) * (last[2] === 'rem' ? rootSize : 1);
  return Number.isFinite(width) ? width : undefined;
}

// 仅给要求数字布局宽度的表格组件使用。不要传入 DOM 实测值或已保存的 REM。
export function useTableDesignPixels() {
  const root = useEffectiveRootFontSize();
  return (value: number) => Math.round((value * root.value) / DESIGN_ROOT_SIZE);
}
