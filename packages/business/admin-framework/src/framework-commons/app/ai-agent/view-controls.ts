import type { ViewRequest } from './view-request';

const tabs = '.ant-tabs-nav .ant-tabs-tab > .ant-tabs-tab-btn[role="tab"]';
const folds =
  'details > summary, .ant-collapse-item > .ant-collapse-header[aria-expanded]';
const denied =
  'form, a, [contenteditable], [inert], [hidden], [aria-hidden="true"], [aria-disabled="true"], .ant-tabs-tab-disabled, .ant-collapse-item-disabled, .agent-panel, .ant-modal, .ant-drawer, [role="dialog"], .ant-table, .vben-draggable-floating-panel';
const nested =
  'button, input, textarea, select, a, [role="button"], [contenteditable]';

function visible(el: HTMLElement) {
  if (!el.isConnected || !el.getClientRects().length || el.closest(denied))
    return false;
  const style = getComputedStyle(el);
  return (
    style.visibility === 'visible' &&
    style.pointerEvents !== 'none' &&
    style.opacity !== '0'
  );
}

export function findViewControl(request: ViewRequest) {
  const root = document.querySelector('#__vben_main_content');
  if (
    !root ||
    Array.from(
      document.querySelectorAll<HTMLElement>(
        '.ant-modal, .ant-drawer-open, dialog[open], .ant-popconfirm',
      ),
    ).some((item) => item.getClientRects().length > 0)
  )
    return;
  const matches = Array.from(
    root.querySelectorAll<HTMLElement>(request.kind === 'tab' ? tabs : folds),
  ).filter(
    (el) =>
      visible(el) &&
      ['DIV', 'SUMMARY'].includes(el.tagName) &&
      !el.querySelector(nested) &&
      (el.innerText ?? el.textContent)?.trim() === request.label,
  );
  if (matches.length !== 1) return;
  const el = matches[0]!;
  const name = request.kind === 'tab' ? 'aria-selected' : 'aria-expanded';
  if (
    el.tagName !== 'SUMMARY' &&
    !['true', 'false'].includes(el.getAttribute(name) ?? '')
  )
    return;
  const open =
    el.tagName === 'SUMMARY'
      ? el.parentElement!.hasAttribute('open')
      : el.getAttribute(name) === 'true';
  return { el, ready: open === (request.kind !== 'collapse') };
}
