export function mergeQuery(single: boolean, count: number) {
  return single && count > 0 && count < 5;
}

export function moveColumn(keys: string[], from: string, to: string) {
  const i = keys.indexOf(from),
    j = keys.indexOf(to);
  if (i < 0 || j < 0 || i === j) return keys;
  const next = keys.slice();
  next.splice(i, 1);
  next.splice(j, 0, from);
  return next;
}

export function isDetailRowClick(event: MouseEvent) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.shiftKey ||
    window.getSelection()?.toString().trim()
  )
    return false;
  const el = event.target;
  return (
    el instanceof Element &&
    !el.closest(
      [
        'a',
        'button',
        'label',
        'input',
        'textarea',
        'select',
        'summary',
        'img',
        'video',
        'audio',
        '[contenteditable]',
        '[role="button"]',
        '[role="link"]',
        '[role="switch"]',
        '[role="checkbox"]',
        '[data-no-row-detail]',
        '.ant-checkbox-wrapper',
        '.ant-select',
        '.ant-table-selection-column',
        '.ant-table-row-expand-icon',
        '.ant-switch',
        '.ant-image',
        '.ant-dropdown-trigger',
        '.ant-popover-open',
      ].join(','),
    )
  );
}
