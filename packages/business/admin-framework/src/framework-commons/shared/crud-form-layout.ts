import type { CrudFieldConfig } from './types';

export const DEFAULT_FORM_ROW_HEIGHT = 78;
export const FORM_GRID_COLUMN_GAP = 16;
export const FORM_FIELD_MAX_WIDTH = 480;
export const MAX_SEARCH_COLUMN_COUNT = 7;
export const MIN_FORM_COLUMN_WIDTH = 240;
export const MIN_SEARCH_COLUMN_WIDTH = 280;
export const SEARCH_GRID_COLUMN_GAP = 16;

export function getSearchContentWidth(width: number, left: number, right: number) {
  return Math.max(0, width - left - right);
}
export const FORM_MODAL_RECOMMENDED_MAX_WIDTH_BY_COLUMN = {
  1: 560,
  2: 960,
  3: 1120,
  4: 1280,
  5: 1480,
} as const;

function clampInteger(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) {
    return min;
  }

  return Math.min(Math.max(Math.floor(value), min), max);
}

export function getContainerColumnCount(
  containerWidth: number,
  minColumnWidth = MIN_SEARCH_COLUMN_WIDTH,
  maxColumns = MAX_SEARCH_COLUMN_COUNT,
  columnGap = SEARCH_GRID_COLUMN_GAP,
) {
  const safeWidth = Number.isFinite(containerWidth)
    ? Math.max(containerWidth, 0)
    : 0;
  const columns = Math.floor(
    (safeWidth + columnGap) / (minColumnWidth + columnGap),
  );

  return clampInteger(columns, 1, maxColumns);
}

export function resolveSearchCollapsedCount(
  fieldCount: number,
  columnCount: number,
  collapsedCount: number,
) {
  const totalFields = Math.max(Math.floor(fieldCount || 0), 0);
  const columns = clampInteger(columnCount, 1, MAX_SEARCH_COLUMN_COUNT);
  const lowerBound = Math.min(
    Math.max(Math.floor(collapsedCount || 0), 0),
    totalFields,
  );

  if (columns <= 1 || totalFields <= lowerBound) {
    return lowerBound;
  }

  const fieldsBeforeActionColumn = columns - 1;
  const usedColumnsInActionRow = lowerBound % columns;
  const additionalFields =
    (fieldsBeforeActionColumn - usedColumnsInActionRow + columns) % columns;

  return Math.min(lowerBound + additionalFields, totalFields);
}

export function getResponsiveFormColumnLimit(
  targetCount: number,
  viewportWidth: number,
) {
  const target = clampInteger(targetCount, 1, 5);

  if (viewportWidth < 768) {
    return 1;
  }

  if (viewportWidth < 1024) {
    return Math.min(target, 2);
  }

  if (viewportWidth < 1200) {
    return Math.min(target, 3);
  }

  if (viewportWidth < 1920) {
    return Math.min(target, 4);
  }

  return target;
}

export function getFormGridContentMaxWidth(columns: number) {
  const safeColumns = clampInteger(columns, 1, 5);

  return (
    safeColumns * FORM_FIELD_MAX_WIDTH +
    (safeColumns - 1) * FORM_GRID_COLUMN_GAP
  );
}

export function getFormModalRecommendedMaxWidth(columns: number) {
  const safeColumns = clampInteger(
    columns,
    1,
    5,
  ) as keyof typeof FORM_MODAL_RECOMMENDED_MAX_WIDTH_BY_COLUMN;

  return FORM_MODAL_RECOMMENDED_MAX_WIDTH_BY_COLUMN[safeColumns];
}

// 分步侧栏在桌面横向占用的宽度（含侧栏与表单间距）；窄屏导航位于表单上方。
export function getWizardNavigationWidth(
  active: boolean,
  viewportWidth: number,
) {
  return active && viewportWidth >= 768 ? 168 : 0;
}

/** 保持普通表单列数，仅在视口无法容纳侧栏及最小列宽时回落。 */
export function resolveWizardFormColumns(
  normalColumns: number,
  normalFormWidth: number,
  viewportWidth: number,
  navigationWidth: number,
) {
  if (!navigationWidth) return normalColumns;
  const availableFormWidth = Math.min(
    normalFormWidth,
    viewportWidth - 32 - navigationWidth,
  );
  // 弹窗正文两侧留白不得占用字段自身的最小宽度。
  const usableWidth = Math.max(0, availableFormWidth - 48);
  return Math.min(
    normalColumns,
    getContainerColumnCount(
      usableWidth,
      MIN_FORM_COLUMN_WIDTH,
      normalColumns,
      FORM_GRID_COLUMN_GAP,
    ),
  );
}

/** 非严格页面宽度是上限，随有效表单列数收敛；严格宽度保留页面明确意图。 */
export function resolveFormModalMaxWidth({
  configuredMaxWidth,
  recommendedWidth,
  strict = false,
}: {
  configuredMaxWidth?: number;
  recommendedWidth: number;
  strict?: boolean;
}) {
  if (!configuredMaxWidth || configuredMaxWidth <= 0) {
    return recommendedWidth;
  }

  return strict
    ? configuredMaxWidth
    : Math.min(configuredMaxWidth, recommendedWidth);
}

export function shouldFormFieldSpanFullRow(field: CrudFieldConfig) {
  return field.fullRow === true || field.span === -1;
}

export function getFormFieldColumnSpan(
  field: CrudFieldConfig,
  columns: number,
) {
  if (shouldFormFieldSpanFullRow(field)) {
    return columns;
  }

  return Math.min(Math.max(field.span || 1, 1), columns);
}

export function sortFormLayoutFields(fields: CrudFieldConfig[]): CrudFieldConfig[] {
  const groupOrder = new Map<string, number>();
  const groupFirstIndex = new Map<string, number>();
  for (const [index, field] of fields.entries()) {
    if (field.layoutGroup && !groupOrder.has(field.layoutGroup)) {
      groupOrder.set(field.layoutGroup, index);
      groupFirstIndex.set(field.layoutGroup, index);
    }
    if (field.layoutGroup && field.layoutGroupOrder !== undefined) {
      groupOrder.set(field.layoutGroup, field.layoutGroupOrder);
    }
  }

  return fields
    .map((field, index) => ({
      field,
      grouped: Boolean(field.layoutGroup),
      groupIndex: field.layoutGroup
        ? (groupOrder.get(field.layoutGroup) ?? fields.length)
        : 0,
      index,
      order: field.layoutOrder ?? index,
    }))
    .toSorted((a, b) => {
      if (a.grouped !== b.grouped) return a.grouped ? -1 : 1;

      const groupDiff = a.groupIndex - b.groupIndex;

      if (groupDiff !== 0) {
        return groupDiff;
      }

      if (a.grouped && a.field.layoutGroup !== b.field.layoutGroup) {
        return (
          (groupFirstIndex.get(a.field.layoutGroup || '') ?? a.index) -
          (groupFirstIndex.get(b.field.layoutGroup || '') ?? b.index)
        );
      }

      const orderDiff = a.order - b.order;
      return orderDiff === 0 ? a.index - b.index : orderDiff;
    })
    .map((entry) => entry.field);
}

export function estimateFormVisualRows(
  fields: CrudFieldConfig[],
  columns: number,
) {
  let usedColumns = 0;
  let currentRowWeight = 0;
  let rows = 0;

  function flushRow() {
    if (usedColumns > 0) {
      rows += currentRowWeight || 1;
      usedColumns = 0;
      currentRowWeight = 0;
    }
  }

  for (const field of fields) {
    if (field.layoutNewRow) {
      flushRow();
    }

    const span = getFormFieldColumnSpan(field, columns);
    const weight = 1;

    if (usedColumns > 0 && usedColumns + span > columns) {
      flushRow();
    }

    usedColumns += span;
    currentRowWeight = Math.max(currentRowWeight, weight);

    if (span === columns || usedColumns >= columns) {
      flushRow();
    }
  }

  flushRow();

  return rows;
}

export function resolveFormColumnCount({
  configuredMaxColumns,
  minimumItemCount = 0,
  fields,
  modalAvailableWidth,
  viewportHeight,
  viewportWidth,
}: {
  configuredMaxColumns?: number;
  minimumItemCount?: number;
  fields: CrudFieldConfig[];
  modalAvailableWidth: number;
  viewportHeight: number;
  viewportWidth: number;
}) {
  const totalWeight = Math.max(fields.length, minimumItemCount);
  // 操作与正文共用数量档位，不将操作追加为字段。正文仍按跨列和换行估算。
  const visualRows = (count: number) => Math.max(
    estimateFormVisualRows(fields, count),
    Math.ceil(minimumItemCount / count),
  );
  const normalizedConfiguredMaxColumns =
    configuredMaxColumns !== undefined && Number.isFinite(configuredMaxColumns)
      ? configuredMaxColumns
      : 5;
  const maxColumns = getResponsiveFormColumnLimit(
    Math.min(Math.max(normalizedConfiguredMaxColumns, 1), 5),
    viewportWidth,
  );
  let columns = 1;

  if (totalWeight > 30) {
    columns = 5;
  } else if (totalWeight > 18) {
    columns = 4;
  } else if (totalWeight > 10) {
    columns = 3;
  } else if (totalWeight > 6) {
    columns = 2;
  }

  columns = Math.min(columns, maxColumns);

  while (columns > 1 && visualRows(columns) < 3) {
    columns -= 1;
  }

  while (
    columns > 1 &&
    modalAvailableWidth < getFormModalRecommendedMaxWidth(columns)
  ) {
    columns -= 1;
  }

  while (
    columns < maxColumns &&
    visualRows(columns) * DEFAULT_FORM_ROW_HEIGHT >
      viewportHeight * 0.75
  ) {
    const nextColumns = columns + 1;
    if (modalAvailableWidth < getFormModalRecommendedMaxWidth(nextColumns)) {
      break;
    }

    columns = nextColumns;
  }

  return columns;
}


/** 输入为去除界面缩放后的布局尺寸，按表单设计基准规划列数。 */
export function resolveDetailDrawerLayout({
  actionCount,
  configuredMaxColumns,
  configuredMaxWidth,
  fields,
  rootSize,
  viewportHeight,
  viewportWidth,
}: {
  actionCount: number;
  configuredMaxColumns?: number;
  configuredMaxWidth?: number;
  fields: CrudFieldConfig[];
  rootSize: number;
  viewportHeight: number;
  viewportWidth: number;
}) {
  const scale = rootSize / 16;
  const available = Math.min(
    viewportWidth * 0.8,
    configuredMaxWidth || getFormModalRecommendedMaxWidth(4) * scale,
  );
  const columns = resolveFormColumnCount({
    fields,
    minimumItemCount: actionCount,
    configuredMaxColumns,
    modalAvailableWidth: available / scale,
    viewportWidth: viewportWidth / scale,
    viewportHeight: viewportHeight / scale,
  });
  const width = Math.min(available, getFormModalRecommendedMaxWidth(columns) * scale);
  return { columns, width: `${width / rootSize}rem` };
}
