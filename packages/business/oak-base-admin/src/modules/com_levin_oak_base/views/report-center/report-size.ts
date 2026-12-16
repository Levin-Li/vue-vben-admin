import type {
  ReportHeight as Height,
  ReportDimensionMode as Mode,
} from '../../api/report-definition-management-service';

export const positive = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0;
export const validRange = (min?: number, max?: number) =>
  (min == null || positive(min)) &&
  (max == null || positive(max)) &&
  (min == null || max == null || min <= max);
export function validDimension(mode?: Mode, rem?: number, percent?: number) {
  return (
    (mode == null || ['AUTO', 'FILL', 'REM', 'PERCENT'].includes(mode)) &&
    (mode === 'REM' ? positive(rem) : rem == null) &&
    (mode === 'PERCENT' ? positive(percent) && percent <= 100 : percent == null)
  );
}
export function validHeight(item: Height) {
  return (
    validDimension(item.heightMode, item.heightRem, item.heightPercent) &&
    validRange(item.minHeightRem, item.maxHeightRem)
  );
}

export function changeHeight(item: Height, mode: Mode) {
  item.heightMode = mode;
  if (mode === 'REM') item.heightRem ??= 24;
  else delete item.heightRem;
  if (mode === 'PERCENT') item.heightPercent ??= 50;
  else delete item.heightPercent;
}

// 只有父容器实际分配了高度才使用百分比。编辑缩略图不参与运行布局。
export function cardSize(
  item: Height,
  bounded: boolean,
  compact = false,
  canvas = false,
) {
  if (compact) return { height: undefined, plot: '11.25rem' };
  let height: string | undefined;
  if (canvas || (item.heightMode === 'FILL' && bounded)) height = '100%';
  else if (item.heightMode === 'PERCENT' && bounded && validHeight(item))
    height = `${item.heightPercent}%`;
  else if (item.heightMode === 'REM' && validHeight(item))
    height = `${item.heightRem}rem`;
  const minHeight =
    !canvas && positive(item.minHeightRem)
      ? `${item.minHeightRem}rem`
      : undefined;
  const maxHeight =
    !canvas && positive(item.maxHeightRem)
      ? `${item.maxHeightRem}rem`
      : undefined;
  return { height, minHeight, maxHeight, plot: height ? '7.5rem' : '16.25rem' };
}
