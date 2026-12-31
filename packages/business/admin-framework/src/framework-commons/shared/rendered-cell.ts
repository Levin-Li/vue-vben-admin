// 自定义单元格只能印证上游已经允许展示的普通字段，不能用 DOM 发现新的数据值。
export function matchesRenderedCell(
  root: HTMLElement | null,
  rowKey: unknown,
  field: string,
  expected: string,
) {
  if (!root || rowKey == null || !expected.trim()) return false;
  const cells = [
    ...root.querySelectorAll<HTMLElement>('td[data-crud-column]'),
  ].filter(
    (cell) =>
      cell.dataset.crudColumn === field &&
      cell.closest('tr[data-row-key]')?.getAttribute('data-row-key') ===
        String(rowKey),
  );
  const cell = cells[0];
  const blocked =
    '[hidden],[inert],[aria-hidden=true],[data-sensitive=true],[data-encrypted=true],[data-agent-exclude]';
  if (
    cells.length !== 1 ||
    !cell ||
    cell.closest(blocked) ||
    !cell.getClientRects().length
  )
    return false;
  if (
    cell.querySelector(
      'input,textarea,[contenteditable],[data-sensitive=true],[data-encrypted=true],[data-agent-exclude]',
    )
  )
    return false;
  for (let node: HTMLElement | null = cell; node; node = node.parentElement) {
    const css = getComputedStyle(node);
    if (
      css.visibility !== 'visible' ||
      css.display === 'none' ||
      css.opacity === '0'
    )
      return false;
  }
  return cell.innerText.trim() === expected.trim();
}
