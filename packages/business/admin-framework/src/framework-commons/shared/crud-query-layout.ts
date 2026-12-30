/** width、间距和列宽统一以 rem 计算；调用方只在边界由设计像素换算一次。 */
export function queryPanelLayout(widthRem: number, spans: number[]) {
  const gapRem = 1,
    preferredColumnRem = 16,
    minimumColumnRem = 12;
  const safe = Number.isFinite(widthRem) ? Math.max(0, widthRem) : 0;
  const units = spans.reduce(
    (n, span) => n + Math.min(2, Math.max(1, span)),
    1,
  );
  let columns = Math.max(
    1,
    Math.min(units, Math.ceil((safe + gapRem) / (preferredColumnRem + gapRem))),
  );
  while (
    columns > 1 &&
    (safe - (columns - 1) * gapRem) / columns < minimumColumnRem
  )
    columns--;
  let used = 0,
    visible = 0;
  const available = Math.max(1, columns - 1);
  for (const raw of spans) {
    const span = Math.min(columns, Math.max(1, raw));
    if (used + span > available) break;
    used += span;
    visible++;
  }
  // 单列窗口先放查询控件，再显示操作行。
  if (!visible && columns === 1 && spans.length) visible = 1;
  return { columns, visible };
}

/** 保持原控件宽度，仅在需要展开时预留展开按钮。 */
export function inlineQueryVisibleCount(
  widths: number[],
  available: number,
  actions: number,
  disclosure = 40,
  gap = 10,
) {
  const fit = (reserve: number) => {
    let used = 0,
      count = 0;
    for (const width of widths) {
      const next = used + Math.max(0, width) + gap;
      if (next + reserve > available) break;
      used = next;
      count++;
    }
    return count;
  };
  const all = fit(actions);
  return all === widths.length ? all : fit(actions + disclosure);
}

/** 仅单行可容纳时按同倍率分配余量；基准来自自然宽度，禁止递归放大。 */
export function singleRowQueryScale(
  fields: { width: number; fixed?: boolean }[],
  available: number,
  actions: number,
  gap = 10,
) {
  if (!fields.length || !Number.isFinite(available)) return 1;
  const fixed = fields
    .filter((field) => field.fixed)
    .reduce((sum, field) => sum + field.width, 0);
  const flexible = fields
    .filter((field) => !field.fixed)
    .reduce((sum, field) => sum + field.width, 0);
  const remaining =
    available - Math.max(0, actions) - gap * fields.length - fixed;
  if (!flexible || remaining <= flexible) return 1;
  return Math.min(2, remaining / flexible);
}

/** 自然排列的范围输入按完整两端值测量；未知类型按日期时间保守预留。 */
export function naturalQueryRangeWidth(
  format: string | undefined,
  measure: (text: string) => number,
) {
  const extra = measure(' 至 ') + 84;
  if (format === 'date') return 2 * measure('2000-12-31') + extra;
  if (format === 'time') return 2 * measure('23:59:59') + extra;
  return 2 * measure('2000-12-31 23:59:59') + extra;
}

/** 单值日期/日期时间/时间控件的最小宽度，范围取同一基数的两倍。 */
export function naturalQuerySingleWidth(
  format: string | undefined,
  measure: (text: string) => number,
) {
  if (format === 'date') return Math.ceil((2 * measure('2000-12-31') + measure(' 至 ') + 84) / 2);
  if (format === 'time') return Math.ceil((2 * measure('23:59:59') + measure(' 至 ') + 84) / 2);
  return Math.ceil((2 * measure('2000-12-31 23:59:59') + measure(' 至 ') + 84) / 2);
}

/** 标准 CRUD 默认保留列表状态，尊重路由显式关闭。 */
export function defaultCrudKeepAlive(value: unknown) {
  return value !== false;
}

export interface QueryRowRect {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * 可见的查询内容是否已经占用多个视觉行。
 * 以中心点聚成一行的方式判断，避免不同控件高度或文字基线造成的细微 top 差被误判；
 * 容差取可见矩形高度中位数的一半，正常单行的中心偏差远小于它。
 */
export function inlineQueryRectsSpanMultipleRows(
  rects: readonly QueryRowRect[],
) {
  const visible = rects.filter((rect) => rect.bottom - rect.top > 1);
  if (!visible.length) return false;
  const heights = visible
    .map((rect) => rect.bottom - rect.top)
    .sort((a, b) => a - b);
  const tolerance = Math.max(6, heights[Math.floor(heights.length / 2)]! * 0.5);
  const centers = visible
    .map((rect) => (rect.top + rect.bottom) / 2)
    .sort((a, b) => a - b);
  const anchor = centers[0]!;
  return centers.some((center) => center - anchor > tolerance);
}

/** 可见的查询控件是否越过当前表头查询区域的左右边界。 */
export function inlineQueryRectsOverflowHorizontally(
  rects: readonly QueryRowRect[],
  bounds: QueryRowRect,
  tolerance = 1,
) {
  return rects.some(
    (rect) =>
      rect.left < bounds.left - tolerance ||
      rect.right > bounds.right + tolerance,
  );
}

// 分开测量常驻操作和可选的展开控件。不能从整组宽度中扣除假定的间距，
// 边界上会让同一排字段在显示和隐藏展开控件之间往复切换。
export function queryActionSizes(
  buttons: Array<{width: number; margin: number; toggle?: boolean}>,
  columnGap: number,
  zoom: number,
  scale: number,
) {
  const fixed = buttons.filter(b => !b.toggle);
  const toggle = buttons.find(b => b.toggle);
  const width = (b: typeof buttons[number]) => b.width / zoom + b.margin;
  const base = fixed.reduce((sum,b) => sum + width(b),0) +
    Math.max(0, fixed.length - 1) * columnGap;
  return {
    base: Math.max(0, base / scale),
    disclosure: toggle ? Math.max(0,(width(toggle)+(fixed.length?columnGap:0))/scale) : undefined,
  };
}
