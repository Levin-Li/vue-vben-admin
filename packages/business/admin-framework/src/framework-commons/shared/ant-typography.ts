import {
  DESIGN_ROOT_SIZE,
  normalizeAntBodyMin,
} from '@vben-core/foundation/shared/utils';

// Ant 运行时主题接收布局像素。浏览器负责界面 zoom。
export function antTypography(base: number, minimum?: number) {
  const scale = Number.isFinite(base) && base > 0 ? base / DESIGN_ROOT_SIZE : 1;
  const floor = normalizeAntBodyMin(minimum);
  // 提高下限后，按正文比例给小按钮和输入框留出行高，默认设置保留原控件高度。
  const minHeight = floor > 14 ? Math.ceil((32 * floor) / 14) : 0;
  return {
    fontSize: Math.max(floor, 14 * scale),
    controlHeight: Math.max(32 * scale, minHeight),
  };
}
