import type { CSSProperties } from 'vue';
import type {
  ReportLayoutNode,
  ReportWidth,
} from '../../api/report-definition-management-service';
import {
  positive,
  validDimension,
  validHeight,
  validRange,
} from './report-size';

export type Group = Exclude<ReportLayoutNode, { type: 'CHART' }>;
export const autoColumns = {
  layoutMode: 'AUTO' as const,
  minColumnWidthRem: 24,
  maxColumns: 4,
};

export function validSizing(node: ReportLayoutNode) {
  if (
    !validDimension(node.widthMode, node.widthRem, node.widthPercent) ||
    !validRange(node.minWidthRem, node.maxWidthRem)
  )
    return false;
  if (node.type === 'CHART') return true;
  const rules=node.breakpoints;
  if (rules && (!Array.isArray(rules) || rules.length>8 ||
      rules.some(r=> !r || !Number.isFinite(r.maxRem) || r.maxRem<1 || r.maxRem>10000 ||
        !Number.isInteger(r.columns) || r.columns<1 || r.columns>12) ||
      new Set(rules.map(r=>r.maxRem)).size!==rules.length)) return false;
  if (
    !validHeight(node) ||
    (node.widthMode != null && node.width != null) ||
    (node.heightMode != null && node.height != null)
  )
    return false;
  if (
    node.layoutMode != null &&
    !['WEIGHT', 'AUTO', 'WRAP'].includes(node.layoutMode)
  )
    return false;
  if (
    node.minColumnWidthRem != null &&
    (!positive(node.minColumnWidthRem) || node.minColumnWidthRem > 10000)
  )
    return false;
  if (
    node.maxColumns != null &&
    (!Number.isInteger(node.maxColumns) ||
      node.maxColumns < 1 ||
      node.maxColumns > 12)
  )
    return false;
  return [node.rowGapRem, node.columnGapRem].every(
    (n) => n == null || (Number.isFinite(n) && n >= 0 && n <= 16),
  );
}

export function changeWidth(
  node: ReportLayoutNode,
  mode: ReportWidth['widthMode'],
) {
  const legacy = node.type === 'CHART' ? undefined : node.width;
  if (node.type !== 'CHART') delete node.width;
  node.widthMode = mode;
  if (mode === 'REM') node.widthRem ??= legacy ? legacy / 16 : 24;
  else delete node.widthRem;
  if (mode === 'PERCENT') node.widthPercent ??= 50;
  else delete node.widthPercent;
}
const rem = (n?: number) => (positive(n) ? `${n}rem` : undefined);
const columnGap = (node: Group) => node.columnGapRem ?? (node.gap ?? 12) / 16;
const rowGap = (node: Group) => node.rowGapRem ?? (node.gap ?? 12) / 16;
const columns = (node: Group) =>
  Math.max(1, Math.min(12, node.maxColumns ?? 4));
const autoGrid = (node: Group) =>
  node.type === 'HORIZONTAL' &&
  node.layoutMode === 'AUTO' &&
  node.children.every(
    (child) =>
      (!child.widthMode || child.widthMode === 'AUTO') &&
      (child.type === 'CHART' || !child.width),
  );
export function flowStyle(node: Group): CSSProperties {
  const style: CSSProperties = {
    rowGap: `${rowGap(node)}rem`,
    columnGap: `${columnGap(node)}rem`,
    containerType: 'inline-size',
  };
  if (node.type === 'VERTICAL') return style;
  const count = columns(node);
  if (autoGrid(node)) {
    // 用容器自身的内容宽度分列。上限按扣除列间距后的等分宽度实现。
    const track = `max(${node.minColumnWidthRem ?? 24}rem, calc((100% - ${(count - 1) * columnGap(node)}rem) / ${count}))`;
    return {
      ...style,
      display: 'grid',
      gridTemplateColumns: `repeat(auto-fit,minmax(min(100%, ${track}),1fr))`,
      gridAutoRows: 'minmax(0, auto)',
    };
  }
  if (node.layoutMode === 'WRAP' || node.layoutMode === 'AUTO')
    style.flexWrap = 'wrap';
  return style;
}
export function cellStyle(
  node: ReportLayoutNode,
  parent?: Group,
): CSSProperties {
  const horizontal = parent?.type === 'HORIZONTAL';
  const wrap =
    horizontal &&
    (parent.layoutMode === 'WRAP' || parent.layoutMode === 'AUTO');
  const gap = horizontal
    ? Math.max(0, parent.children.length - 1) * columnGap(parent)
    : 0;
  const min = node.minWidthRem;
  const style: CSSProperties = {
    minWidth: min ? `min(100%, ${min}rem)` : 0,
    maxWidth: node.maxWidthRem ? `min(100%, ${node.maxWidthRem}rem)` : '100%',
  };
  let width =
    node.type !== 'CHART' && node.width ? rem(node.width / 16) : undefined;
  if (node.widthMode === 'REM') width = rem(node.widthRem);
  if (node.widthMode === 'PERCENT' && node.widthPercent)
    width = `calc((100% - ${gap}rem) * ${node.widthPercent / 100})`;
  style.width = width;
  if (!parent) return style;
  if (!horizontal) {
    if (node.widthMode === 'FILL') style.width = '100%';
    return style;
  }
  if (autoGrid(parent)) return style;
  if (width && wrap && node.widthMode === 'PERCENT') {
    // 百分比列没有足够空间时换行，独占一行的列可以用完余宽。
    style.minWidth = `min(100%, ${min ?? parent.minColumnWidthRem ?? 24}rem)`;
    const total = parent.children.reduce(
      (sum, child) => sum + (child.widthPercent ?? 0),
      0,
    );
    style.flex = total >= 100 ? '1 0 auto' : '0 0 auto';
  } else if (width) style.flex = '0 0 auto';
  else if (node.widthMode === 'FILL') {
    style.flex = `${node.weight || 1} 1 0%`;
    if (wrap && !min)
      style.minWidth = `min(100%, ${parent.minColumnWidthRem ?? 24}rem)`;
  } else if (wrap) {
    const count = columns(parent);
    style.flex = `1 1 max(${parent.minColumnWidthRem ?? 24}rem,calc((100% - ${(count - 1) * columnGap(parent)}rem) / ${count}))`;
  } else if (!parent.horizontalAlign) style.flex = `${node.weight || 1} 1 0%`;
  return style;
}
export function groupHeight(node: Group, bounded: boolean): CSSProperties {
  const height = node.height
    ? rem(node.height / 16)
    : node.heightMode === 'REM'
      ? rem(node.heightRem)
      : bounded && node.heightMode === 'PERCENT'
        ? `${node.heightPercent}%`
        : undefined;
  return {
    height,
    minHeight: rem(node.minHeightRem),
    maxHeight: rem(node.maxHeightRem),
    overflow: height || bounded || node.maxHeightRem ? 'auto' : undefined,
  };
}
