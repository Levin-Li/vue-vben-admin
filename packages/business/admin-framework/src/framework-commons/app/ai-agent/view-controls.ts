import { protectedInput } from '../../shared/agent-field-policy';
import type { ViewRequest } from './view-request';
import { observePageAction } from '../../page-action-scope';
import { nextTick } from 'vue';

const tabs =
  '.ant-tabs-nav .ant-tabs-tab > .ant-tabs-tab-btn[role="tab"], [role="tablist"] [role="tab"][aria-selected]';
const folds =
  'details > summary, .ant-collapse-item > .ant-collapse-header[aria-expanded]';
const denied =
  'a,[contenteditable],[inert],[hidden],[aria-hidden="true"],[aria-disabled="true"],:disabled,.ant-tabs-tab-disabled,.ant-collapse-item-disabled,.ant-tree-treenode-disabled,.ant-select-disabled,.agent-panel,.vben-draggable-floating-panel,.ant-popconfirm,.ant-modal-confirm,[data-agent-exclude]';
const nested =
  'button,input,textarea,select,a,[role="button"],[contenteditable]';
const dialog = '.ant-modal,.ant-drawer-open,dialog[open],[role="dialog"]';
const unsafe =
  /凭据|密码|令牌|私钥|密钥|授权|权限|验证码|口令|脚本|认证|审批|支付|退款|签署|转账|收款|发送|手机|邮箱|身份证|银行|账户|收件人|角色|安全|token|secret|password|auth|credential|script|pay|key|cookie|role|otp|email|phone|card|bank/i;
const text = (el: Element | null) =>
  (el?.textContent ?? '').trim().replace(/\s+/g, ' ');
const norm = (s: string) => s.replace(/\s+/g, '');

function visible(el: HTMLElement) {
  if (
    !el.isConnected ||
    !el.getClientRects().length ||
    el.closest(denied)
  )
    return false;
  const style = getComputedStyle(el);
  return (
    style.visibility === 'visible' &&
    style.pointerEvents !== 'none' &&
    style.opacity !== '0'
  );
}
const visibleIn = (scope: ParentNode, selector: string) =>
  Array.from(scope.querySelectorAll<HTMLElement>(selector)).filter(visible);
function dialogs() {
  const all = visibleIn(document, dialog);
  return all.filter(
    (el) => !all.some((other) => other !== el && other.contains(el)),
  );
}
function scopeFor(kind: ViewRequest['kind']) {
  if (
    Array.from(
      document.querySelectorAll<HTMLElement>(
        '.ant-modal-confirm,.ant-popconfirm',
      ),
    ).some((el) => el.getClientRects().length)
  )
    return;
  const open = dialogs();
  if (!open.length)
    return document.querySelector<HTMLElement>('#__vben_main_content');
  if (
    open.length !== 1 ||
    ![
      'tab',
      'expand',
      'collapse',
      'input',
      'select',
      'treeExpand',
      'treeCollapse',
      'treeSelect',
      'page',
      'query',
      'sort',
    ].includes(kind)
  )
    return;
  const modal = open[0]!;
  if (
    unsafe.test(
      text(modal.querySelector('.ant-modal-title,.ant-drawer-title,h1,h2')),
    ) ||
    modal.querySelector('input[type=password]')
  )
    return;
  return modal;
}
export interface ViewControl {
  el: HTMLElement;
  ready: boolean;
  execute?: (verify: () => Promise<void>, signal: AbortSignal) => Promise<void>;
  verify?: (reads: number) => boolean;
}
function unique<T>(items: T[]): T | undefined {
  return items.length === 1 ? items[0] : undefined;
}
function matchesLabel(el: HTMLElement, label: string) {
  const value =
    el.getAttribute('aria-label') || el.getAttribute('title') || text(el);
  return norm(value) === norm(label);
}
function labels(el: HTMLElement) {
  const wrap = el.closest('.ant-form-item,.ant-select,label');
  const group = el.closest('.ant-form-item');
  const input = el.matches('input,select,textarea')
    ? el
    : el.querySelector('input');
  return [
    el.getAttribute('aria-label'),
    input?.getAttribute('aria-label'),
    input?.getAttribute('placeholder'),
    text(wrap?.querySelector('.ant-select-selection-placeholder') ?? null),
    text(group?.querySelector('.ant-form-item-label label') ?? null),
    text((input as HTMLInputElement | null)?.labels?.[0] ?? null),
  ]
    .map((s) => s?.trim().replace(/^[*\s]+|[:：\s]+$/g, ''))
    .filter(Boolean) as string[];
}
function fieldMatches(el: HTMLElement, label: string) {
  const names = labels(el);
  const control = el.querySelector('input') ?? el;
  const hints = [
    control.id,
    control.getAttribute('name'),
    control.getAttribute('autocomplete'),
    ...names,
  ].join(' ');
  return (
    !protectedInput(control, ...names) &&
    !unsafe.test(hints) && names.some((name) => norm(name) === norm(label))
  );
}

function fieldControl(
  root: HTMLElement,
  req: ViewRequest,
): ViewControl | undefined {
  const value = req.value;
  if (!value) return;
  if (req.kind === 'input') {
    const el = unique(
      visibleIn(
        root,
        'input:not([type]),input[type=text],input[type=search],textarea',
      ).filter(
        (e) =>
          !e.closest(
            '.ant-select,.ant-picker,.ant-input-password,.ant-table,.ant-input-number',
          ) && fieldMatches(e, req.label),
      ),
    );
    if (
      !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) ||
      el.readOnly ||
      (el.maxLength >= 0 && el.maxLength < value.length)
    )
      return;
    if (el.value && el.value !== value)
      throw new Error('当前字段已有内容，请先在页面核对，助手不会覆盖。');
    return {
      el,
      ready: el.value === value,
      execute: async (_guard, signal) => {
        await observePageAction(() => {
          el.value = value;
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }, signal);
      },
      verify: () => el.isConnected && el.value === value,
    };
  }
  const el = unique(
    visibleIn(root, 'select,.ant-select:not(.ant-select-multiple)').filter(
      (e) => fieldMatches(e, req.label),
    ),
  );
  if (!el) return;
  if (el instanceof HTMLSelectElement) {
    if (el.multiple) return;
    const option = unique(
      Array.from(el.options).filter(
        (o) =>
          !o.disabled &&
          !o.hidden &&
          !o.closest('optgroup:disabled') &&
          text(o) === value,
      ),
    );
    if (!option) return;
    if (
      el.closest('form') &&
      el.value &&
      el.options[el.selectedIndex] !== option
    )
      throw new Error('当前字段已有内容，请在原表单核对。');
    return {
      el,
      ready: el.options[el.selectedIndex] === option,
      execute: async (_guard, signal) => {
        if (
          !option.isConnected ||
          option.closest('select') !== el ||
          option.disabled ||
          text(option) !== value
        )
          throw new Error('页面选项已变化');
        await observePageAction(() => {
          el.selectedIndex = Array.from(el.options).indexOf(option);
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }, signal);
      },
      verify: () => el.isConnected && el.options[el.selectedIndex] === option,
    };
  }
  const trigger = el.querySelector<HTMLElement>('.ant-select-selector');
  const box = el.querySelector<HTMLInputElement>('input[role=combobox]');
  if (!trigger || !box || box.disabled || !box.isConnected) return;
  const selected = () => text(el.querySelector('.ant-select-selection-item'));
  if (el.closest('form') && selected() && selected() !== value)
    throw new Error('当前字段已有内容，请在原表单核对。');
  return {
    el: box,
    ready: selected() === value,
    execute: async (guard, signal) => {
      const id = box.getAttribute('aria-controls');
      if (!id) throw new Error('未找到当前字段的下拉菜单');
      if (box.getAttribute('aria-expanded') !== 'true') {
        await observePageAction(
          () =>
            trigger.dispatchEvent(
              new MouseEvent('mousedown', { bubbles: true, button: 0 }),
            ),
          signal,
        );
      }
      // 弹层延迟挂载到 body；只认当前输入框 aria-controls 指向的列表。
      for (let i = 0; i < 24; i++) {
        await nextTick();
        await guard();
        signal.throwIfAborted();
        if (
          !visible(el) ||
          box.disabled ||
          !el.contains(box) ||
          box.getAttribute('aria-controls') !== id ||
          scopeFor(req.kind) !== root ||
          !fieldMatches(el, req.label)
        )
          throw new Error('当前字段已变化，已停止。');
        const popup = document
          .getElementById(id)
          ?.closest<HTMLElement>('.ant-select-dropdown');
        if (
          popup &&
          visible(popup) &&
          box.getAttribute('aria-expanded') === 'true'
        ) {
          const options = visibleIn(
            popup,
            '.ant-select-item-option:not(.ant-select-item-option-disabled)',
          );
          const option = unique(
            options.filter(
              (o) =>
                text(o.querySelector('.ant-select-item-option-content')) ===
                value,
            ),
          );
          if (option) {
            await observePageAction(() => option.click(), signal);
            return;
          }
          if (options.length) break;
        }
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      throw new Error('未找到唯一可用的选项，请核对名称。');
    },
    verify: () => el.isConnected && selected() === value,
  };
}

function treeControl(
  root: HTMLElement,
  req: ViewRequest,
): ViewControl | undefined {
  const node = unique(
    visibleIn(root, '.ant-tree-treenode,[role=treeitem]').filter((n) => {
      if (
        n.closest(
          '.ant-tree-select-dropdown,.ant-select-dropdown,.ant-tree-checkable',
        ) ||
        n.querySelector('.ant-tree-checkbox,[role=checkbox],input,button,a')
      )
        return false;
      const title = n.querySelector('.ant-tree-title') ?? n;
      return matchesLabel(title as HTMLElement, req.label);
    }),
  );
  if (!node || unsafe.test(req.label)) return;
  if (req.kind === 'treeSelect') {
    const el =
      node.querySelector<HTMLElement>('.ant-tree-node-content-wrapper') ?? node;
    if (!visible(el) || node.closest('form')) return;
    const selected = () =>
      node.getAttribute('aria-selected') === 'true' ||
      el.classList.contains('ant-tree-node-selected') ||
      node.classList.contains('ant-tree-treenode-selected');
    if (!node.hasAttribute('aria-selected') && el === node) return;
    return {
      el,
      ready: selected(),
      verify: () => node.isConnected && selected(),
    };
  }
  const el =
    node.querySelector<HTMLElement>(
      '.ant-tree-switcher:not(.ant-tree-switcher-noop)',
    ) ?? node;
  const ready = () => {
    const open =
      node.getAttribute('aria-expanded') ??
      (el.classList.contains('ant-tree-switcher_open')
        ? 'true'
        : el.classList.contains('ant-tree-switcher_close')
          ? 'false'
          : '');
    return open === (req.kind === 'treeExpand' ? 'true' : 'false');
  };
  if (el === node || !visible(el)) return;
  return { el, ready: ready(), verify: () => node.isConnected && ready() };
}

export function findViewControl(request: ViewRequest): ViewControl | undefined {
  const root = scopeFor(request.kind);
  if (!root) return;
  const { kind, label } = request;
  if (kind === 'input' || kind === 'select') return fieldControl(root, request);
  if (kind.startsWith('tree')) return treeControl(root, request);
  if (kind === 'page') {
    const area = unique(visibleIn(root, '.ant-pagination'));
    if (!area || area.closest('form')) return;
    const active = () =>
      Number(text(area.querySelector('.ant-pagination-item-active')));
    const n = active();
    if (!Number.isSafeInteger(n) || n < 1) return;
    const next =
      label === '下一页'
        ? n + 1
        : label === '上一页'
          ? n - 1
          : label === '首页'
            ? 1
            : Number(label.match(/\d+/)?.[0]);
    if (!Number.isSafeInteger(next) || next < 1) return;
    const selector =
      label === '下一页'
        ? '.ant-pagination-next'
        : label === '上一页'
          ? '.ant-pagination-prev'
          : '.ant-pagination-item-' + next;
    const el = unique(
      visibleIn(area, selector).filter(
        (e) =>
          !e.classList.contains('ant-pagination-disabled') &&
          !e.querySelector('a[href],button[disabled]'),
      ),
    );
    if (!el) return;
    return {
      el,
      ready: n === next,
      verify: () => area.isConnected && active() === next,
    };
  }
  if (kind === 'sort') {
    const el = unique(
      visibleIn(root, 'th.ant-table-column-has-sorters').filter(
        (e) =>
          text(e.querySelector('.ant-table-column-title')) === label &&
          !e.querySelector(nested),
      ),
    );
    if (!el || el.closest('form')) return;
    const direction = request.value === '升序' ? 'ascending' : 'descending';
    if (
      (el.getAttribute('aria-sort') ?? 'none') !==
        (direction === 'ascending' ? 'none' : 'ascending') &&
      el.getAttribute('aria-sort') !== direction
    )
      return;
    return {
      el,
      ready: el.getAttribute('aria-sort') === direction,
      verify: () =>
        el.isConnected && el.getAttribute('aria-sort') === direction,
    };
  }
  if (kind === 'query' || kind === 'detail' || kind === 'dialog') {
    const rows = visibleIn(root, 'tr.ant-table-row,tbody > tr[data-row-key]');
    const area = request.row ? rows[request.row - 1] : root;
    if (!area || (request.row && visibleIn(root, 'tbody').length !== 1)) return;
    const el = unique(
      visibleIn(area, 'button[type=button]').filter(
        (e) =>
          !e.closest(
            'form,.ant-modal-footer,.ant-popover,.ant-picker-dropdown,.ant-dropdown',
          ) &&
          !e.matches(
            '.ant-btn-dangerous,.ant-btn-loading,[formaction],[form],[onclick],[aria-busy=true]',
          ) &&
          !e.querySelector(nested) &&
          matchesLabel(e, label) &&
          (!text(e) || norm(text(e)) === norm(label)) &&
          (e.classList.contains('ant-btn') ||
            e.getAttribute('aria-haspopup') === 'dialog'),
      ),
    );
    if (!el) return;
    const rowKey = request.row ? area.getAttribute('data-row-key') : null;
    if (request.row && !rowKey) return;
    return {
      el,
      ready: false,
      verify: (reads) =>
        kind === 'query'
          ? reads > 0
          : dialogs().length === 1 &&
            (!rowKey || area.getAttribute('data-row-key') === rowKey),
    };
  }
  const matches = visibleIn(root, kind === 'tab' ? tabs : folds).filter(
    (el) =>
      !el.closest('form,.ant-table') &&
      ['DIV', 'SUMMARY'].includes(el.tagName) &&
      !el.querySelector(nested) &&
      matchesLabel(el, label),
  );
  const el = unique(matches);
  if (!el) return;
  const name = kind === 'tab' ? 'aria-selected' : 'aria-expanded';
  if (
    el.tagName !== 'SUMMARY' &&
    !['true', 'false'].includes(el.getAttribute(name) ?? '')
  )
    return;
  const open =
    el.tagName === 'SUMMARY'
      ? el.parentElement!.hasAttribute('open')
      : el.getAttribute(name) === 'true';
  return { el, ready: open === (kind !== 'collapse') };
}
