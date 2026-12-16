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
) {
  if (typeof value === 'number')
    return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string') return undefined;
  const last = [
    ...value.matchAll(/(?<![\w.-])(\d+(?:\.\d+)?|\.\d+)(px|rem)\b/g),
  ].at(-1);
  if (!last) return undefined;
  const width = Number(last[1]) * (last[2] === 'rem' ? rootSize : 1);
  return Number.isFinite(width) ? width : undefined;
}
