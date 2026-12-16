import type { ReportComponent } from '../../api/report-definition-management-service';

type Height = Pick<ReportComponent, 'heightMode' | 'heightRem'>;
type Mode = NonNullable<Height['heightMode']>;

export function validHeight(item: Height) {
  if (item.heightMode === 'REM') {
    const value = item.heightRem;
    return typeof value === 'number' && Number.isFinite(value) && value > 0;
  }
  return (
    (item.heightMode === undefined ||
      item.heightMode === null ||
      item.heightMode === 'AUTO' ||
      item.heightMode === 'FILL') &&
    (item.heightRem === undefined || item.heightRem === null)
  );
}

export function changeHeight(item: Height, mode: Mode) {
  item.heightMode = mode;
  if (mode === 'REM') item.heightRem ??= 24;
  else delete item.heightRem;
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
  else if (item.heightMode === 'REM' && validHeight(item))
    height = `${item.heightRem}rem`;
  return { height, plot: height ? '7.5rem' : '16.25rem' };
}
