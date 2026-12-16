/** 设计稿基准和 PostCSS 一致，偏好值始终存设计单位。 */
export const DESIGN_ROOT_SIZE = 16;

export const DEFAULT_REM_GROWTH = 75;

export function normalizeRemGrowth(value?: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(100, Math.max(0, Math.round(value)))
    : DEFAULT_REM_GROWTH;
}

export function normalizeRemMax(value?: number) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

export const ANT_BODY_MIN = 14;
export const ANT_BODY_MIN_MAX = 18;

export function normalizeAntBodyMin(value?: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(ANT_BODY_MIN_MAX, Math.max(ANT_BODY_MIN, Math.round(value)))
    : ANT_BODY_MIN;
}

// 仅用于随基础字号联动的设计长度，不接收实测尺寸或缩放后的坐标。
export function toDesignRem(value: number) {
  return `${value / DESIGN_ROOT_SIZE}rem`;
}

/** 全局 zoom 只由布局写入。只在视口或指针像素进入布局计算时读取，不用于放大样式。 */
export function interfaceZoom(view?: Window | null) {
  const root =
    view?.document.documentElement ??
    (typeof document === 'undefined' ? null : document.documentElement);
  const zoom = Number(root?.style.zoom);
  return Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
}

/** 主题基准字号及已经计算完成的 CSS 像素无需再缩放。 */
export function toFixedPx(value: number) {
  return `${value}px`;
}

/** 将视口坐标或视觉位移还原为根布局像素。offset/client 尺寸与局部画布缩放不在此换算。 */
export function viewportToLayout(value: number, view?: Window | null) {
  return value / interfaceZoom(view);
}
