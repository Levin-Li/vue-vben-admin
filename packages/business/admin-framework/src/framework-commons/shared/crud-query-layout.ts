/** 尺寸统一使用界面缩放前的逻辑像素。 */
export function queryPanelLayout(width: number, spans: number[]) {
  const gap = 16,
    preferred = 256,
    minimum = 192;
  const safe = Number.isFinite(width) ? Math.max(0, width) : 0;
  const units = spans.reduce(
    (n, span) => n + Math.min(2, Math.max(1, span)),
    1,
  );
  let columns = Math.max(
    1,
    Math.min(5, units, Math.ceil((safe + gap) / (preferred + gap))),
  );
  while (columns > 1 && (safe - (columns - 1) * gap) / columns < minimum)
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

/** 标准 CRUD 默认保留列表状态，尊重路由显式关闭。 */
export function defaultCrudKeepAlive(value: unknown) {
  return value !== false;
}
