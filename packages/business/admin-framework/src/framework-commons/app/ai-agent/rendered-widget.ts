import { activationVersion } from '../../shared/activation';
import { restrictedField, safeControlText } from '../../shared/control-state';

const choice =
  '.ant-radio-wrapper,.ant-radio-button-wrapper,.ant-checkbox-wrapper';
const pageNumber = '.ant-pagination-item';
const selection =
  '.ant-select:not(.ant-select-auto-complete) > .ant-select-selector';
export const widgets = [
  choice,
  pageNumber,
  selection,
  '.ant-collapse-header',
].join(',');

function caption(el: Element) {
  const name =
    el.getAttribute('aria-label') ||
    el.getAttribute('title') ||
    (el as HTMLElement).innerText ||
    el.textContent;
  return safeControlText(name?.trim().replace(/\s+/g, ' '));
}

export function widgetState(el: HTMLElement) {
  if (
    el.matches('.ant-select-tree-title,.ant-tree-title,.ant-cascader-menu-item')
  ) {
    const name = caption(el);
    const row = el.closest(
      '.ant-select-tree-treenode,.ant-tree-treenode,.ant-cascader-menu-item',
    );
    if (!name || !row || restrictedField(el, name)) return null;
    return {
      name,
      kind: '点击',
      expanded: row.getAttribute('aria-expanded') ?? undefined,
      selected: row.matches(
        '.ant-select-tree-treenode-selected,.ant-tree-treenode-selected,.ant-cascader-menu-item-active',
      ),
    };
  }
  if (el.matches(choice)) {
    const input = el.querySelector<HTMLInputElement>(
      'input[type=checkbox],input[type=radio]',
    );
    const name = caption(el) || input?.getAttribute('aria-label');
    if (
      !input ||
      !name ||
      input.disabled ||
      input.matches(':disabled,[aria-disabled=true]') ||
      restrictedField(input, name) ||
      el.matches(
        '.ant-radio-wrapper-disabled,.ant-radio-button-wrapper-disabled,.ant-checkbox-wrapper-disabled',
      )
    )
      return null;
    return { name, kind: '点击', checked: input.checked };
  }
  if (el.matches(pageNumber)) {
    const name = el.innerText?.trim() || el.textContent?.trim();
    if (
      !name ||
      !/^\d{1,7}$/.test(name) ||
      el.closest('.ant-pagination-disabled,[aria-disabled=true]')
    )
      return null;
    return {
      name: '第' + name + '页',
      kind: '点击',
      selected: el.classList.contains('ant-pagination-item-active'),
    };
  }
  if (el.matches(selection)) {
    const input = el.querySelector<HTMLInputElement>('input');
    const group = el.closest('.ant-form-item');
    const name = safeControlText(
      input?.getAttribute('aria-label') ||
        group?.querySelector('label')?.textContent?.trim() ||
        el
          .querySelector('.ant-select-selection-placeholder')
          ?.textContent?.trim() ||
        el.parentElement?.getAttribute('aria-label') ||
        el.querySelector('.ant-select-selection-item')?.textContent?.trim(),
    );
    if (
      !name ||
      !input ||
      restrictedField(input, name) ||
      input.matches(':disabled,[aria-disabled=true]') ||
      el.closest('.ant-select-loading,.ant-select-disabled')
    )
      return null;
    const items = Array.from(
      el.querySelectorAll('.ant-select-selection-item'),
      caption,
    );
    return {
      name,
      kind: '点击',
      expanded: input.getAttribute('aria-expanded') === 'true',
      display:
        items.length && items.every(Boolean)
          ? safeControlText(items.join('、'))
          : undefined,
    };
  }
  if (el.matches('.ant-collapse-header')) {
    const name = caption(el.querySelector('.ant-collapse-header-text') ?? el);
    return name && !el.closest('.ant-collapse-item-disabled')
      ? { name, kind: '点击', expanded: el.getAttribute('aria-expanded') }
      : null;
  }
  if (activationVersion(el) !== undefined) {
    if (el.getAttribute('draggable') === 'true') return;
    // 仅采用明确标题，不把整个卡片、动态 HTML 或子按钮拼成操作名。
    const headings = [
      ...el.querySelectorAll<HTMLElement>(
        'h1,h2,h3,h4,strong,[role=heading],[title],title',
      ),
    ].filter(
      (node) =>
        !node.closest(
          'a,button,[role=button],[hidden],[aria-hidden=true],[data-agent-exclude]',
        ) &&
        (node.tagName === 'title' ||
          (node.getClientRects().length &&
            getComputedStyle(node).visibility === 'visible')),
    );
    const direct = [...el.children].filter(
      (n) =>
        n.tagName === 'SPAN' &&
        !n.childElementCount &&
        n.getClientRects().length &&
        !n.closest('[hidden],[aria-hidden=true],[data-agent-exclude]') &&
        getComputedStyle(n).visibility === 'visible' &&
        caption(n),
    );
    const name =
      safeControlText(
        el.getAttribute('aria-label') || el.getAttribute('title'),
      ) ||
      (!headings.length && direct.length === 1 && caption(direct[0]!)) ||
      (headings.length === 1 && caption(headings[0]!));
    if (
      !name ||
      restrictedField(el, name) ||
      el.querySelector('a[href],iframe,[contenteditable]') ||
      el.closest('a,button,[role=button]') ||
      el.hasAttribute('disabled')
    )
      return null;
    return { name, kind: '点击' };
  }
}

export function widgetStamp(el: HTMLElement) {
  return [
    activationVersion(el),
    el.getAttribute('d'),
    el.getAttribute('transform'),
    el.getAttribute('viewBox'),
    el.matches(widgets) ? widgetState(el) : undefined,
  ];
}
