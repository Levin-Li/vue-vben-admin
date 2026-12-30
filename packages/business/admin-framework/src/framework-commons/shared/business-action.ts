import {bindActivation} from './activation';
import { bindFieldHints, fieldHints, restrictedField, safeControlText } from './control-state';
import { describeRenderedControls } from './control-metadata';
import { browserValue } from './control-value';
import type { ObjectDirective } from 'vue';
import {
  registerOperationSurface,
  type PageOperation,
} from './page-operations';

type State = {
  owner: object;
  path: string;
  id: number;
  mode: string;
  version: unknown;
  hint?: string;
  fieldLabel?: string;
  help?: string;
  required?: boolean;
};
const sensitive =
  /Bearer |sk-[a-z0-9]|[A-Za-z\d_-]{32}|\d{11}|[<>@]|密码|口令|验证码|证件|令牌|密钥|手机|邮箱|身份证|银行卡|password|passcode|token|credential|secret|private.?key|api.?key|authorization|captcha|cookie|pinCode|otp|session/i;
const text = (s: string | null | undefined) =>
  s?.trim().replace(/\s+/g, ' ').slice(0, 120) || '';
// 完整传递数值结果。过长的片段明确标记，绝不在数字中间截断后仍当作完整结果。
function publicHint(value: unknown) {
  return typeof value==='string' && value.length<=120 && !sensitive.test(value) &&
    !/https?:|[\r\n]/i.test(value) ? text(value) || undefined : undefined;
}
function notice(node: HTMLElement) {
  const content = node.innerText?.trim().replace(/\s+/g, ' ') ?? '';
  if (!content || sensitive.test(content)) return '';
  return content.length > 480
    ? '内容过长，未完整展示，请在原页面核验'
    : content;
}
const blocked =
  '[data-sensitive=true],[data-encrypted=true],[data-agent-exclude],[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"],[aria-busy="true"],.ant-btn-loading,.ant-modal-confirm,.ant-popconfirm,.ant-select-disabled,.agent-panel';
function eligible(el: HTMLElement) {
  if (
    !el.isConnected ||
    el.matches(':disabled') ||
    el.closest(blocked) ||
    !el.getClientRects().length
  )
    return false;
  const css = getComputedStyle(el);
  return (
    css.visibility === 'visible' &&
    css.pointerEvents !== 'none' &&
    css.opacity !== '0'
  );
}
const registry = new Map<HTMLElement, State>();
let serial = 0;
export function createBusinessAction(
  current: () => string | undefined,
): ObjectDirective<HTMLElement> {
  const bind: NonNullable<ObjectDirective<HTMLElement>['mounted']> = (
    el,
    binding,
    vnode,
  ) => {
    const owner = binding.instance,
      path = current() ?? owner?.$route?.path;
    const mode = binding.arg || 'button';
    if (mode === 'activate') {
      bindActivation(el, owner && path && typeof vnode.props?.onClick === 'function' &&
        el.matches?.('article,section,li,div,span,rect') ? path : undefined);
      return;
    }
    const context = binding.value;
    if (mode === 'field' || mode === 'choice') {
      bindFieldHints(el, typeof context?.fieldKey === 'string'
        ? {fieldKey: context.fieldKey, fieldLabel: publicHint(context.fieldLabel),
           help: publicHint(context.help), required: context.required === true || undefined}
        : undefined);
    }
    if (mode === 'context') {
      registry.delete(el);
      bindFieldHints(el, owner && path && el.tagName && context && typeof context === 'object'
        ? { fieldKey: typeof context.fieldKey === 'string' ? context.fieldKey : undefined,
            fieldLabel: publicHint(context.fieldLabel), help: publicHint(context.help),
            required: context.required === true || undefined }
        : undefined);
      return;
    }
    if (
      !owner ||
      !path ||
      !el.tagName ||
      (mode==='hint'&&(!(el instanceof HTMLButtonElement)||el.type!=='button'))||
      (mode !== 'hint' && mode !== 'field' &&
        mode !== 'choice' &&
        (el.tagName !== 'BUTTON' || typeof vnode.props?.onClick !== 'function'))
    ) {
      registry.delete(el);
      return;
    }
    const prev = registry.get(el);
    const version =
      vnode.key ?? el.closest('[data-row-key]')?.getAttribute('data-row-key');
    const unchanged =
      prev &&
      prev.owner === owner &&
      prev.path === path &&
      prev.version === version &&
      prev.mode === mode;
    const meta = binding.value && typeof binding.value === 'object' ? binding.value : {};
    registry.set(el, {
      fieldLabel: publicHint(meta.fieldLabel),
      help: publicHint(meta.help),
      required: meta.required === true || undefined,
      owner,
      path,
      version,
      mode,
      hint:
        typeof binding.value === 'string' && !sensitive.test(binding.value)
          ? text(binding.value)
          : undefined,
      id: unchanged ? prev.id : ++serial,
    });
  };
  return {
    mounted: bind,
    updated: (el, binding, node) => bind(el, binding, node, null),
    beforeUnmount(el) {
      bindActivation(el);
      bindFieldHints(el);
      registry.delete(el);
    },
  };
}
function field(el: HTMLElement, state: State): PageOperation | undefined {
  const toggle = el.matches('[role="switch"],input[type="checkbox"]')
    ? el
    : el.querySelector<HTMLElement>('[role="switch"],input[type="checkbox"]');
  if (toggle instanceof HTMLElement) {
    const label = text(
      el.getAttribute('aria-label') ||
        toggle.getAttribute('aria-label') ||
        el.closest('label')?.innerText ||
        el.closest('.ant-form-item')?.querySelector('label')?.textContent,
    );
    if (
      !label ||
      restrictedField(toggle, label) ||
      toggle.matches(':disabled,[aria-disabled="true"]')
    )
      return;
    const checked = () =>
      toggle instanceof HTMLInputElement
        ? toggle.checked
        : toggle.getAttribute('aria-checked') === 'true';
    return {
      element: toggle,
      key: 'toggle:' + state.id,
      label,
      kind: '选择',
      display: checked() ? '开' : '关',
      options: ['开', '关'],
      run: async (value) => {
        if (
          !['开', '关'].includes(value ?? '') ||
          !eligible(el) ||
          registry.get(el)?.id !== state.id
        )
          return false;
        if (checked() !== (value === '开')) toggle.click();
        await new Promise((resolve) => setTimeout(resolve, 0));
        return checked() === (value === '开');
      },
    };
  }
  const selector =
    el.closest<HTMLElement>('.ant-select') ||
    el.querySelector<HTMLElement>('.ant-select');
  const input = el.matches('input,textarea,select')
    ? el
    : el.querySelector('input,textarea,select');
  if (
    !(
      input instanceof HTMLInputElement ||
      input instanceof HTMLTextAreaElement ||
      input instanceof HTMLSelectElement
    ) ||
    !eligible(selector ?? input) ||
    input.matches(':disabled,[aria-disabled=true]')
  )
    return;
  const title = text(
    el.getAttribute('aria-label') ||
      input.getAttribute('aria-label') ||
      el.closest('label')?.firstChild?.textContent?.trim() ||
      input.labels?.[0]?.innerText ||
      el.closest('.ant-form-item')?.querySelector('label')?.textContent ||
      fieldHints(input)?.fieldLabel || state.fieldLabel ||
      input.getAttribute('placeholder') ||
      selector?.querySelector('.ant-select-selection-placeholder')
        ?.textContent ||
      selector?.querySelector('.ant-select-selection-item')?.textContent,
  );
  if (
    !title || restrictedField(input, title) || restrictedField(input, state.fieldLabel)
  )
    return;

  if (
    !selector &&
    ((!(input instanceof HTMLSelectElement) && input.readOnly) ||
      ![
        'text',
        'search',
        'textarea',
        'number',
        'date',
        'time',
        'datetime-local',
        'month',
        'select-one',
      ].includes(input.type))
  )
    return;
  const selection = () =>
    selector
      ? [...selector.querySelectorAll('.ant-select-selection-item')]
          .map((i) => text(i.getAttribute('title') || i.textContent))
          .filter(Boolean)
      : [];
  const listId =
    input.getAttribute('aria-controls') || input.getAttribute('aria-owns');
  const openList =
    selector && input.getAttribute('aria-expanded') === 'true' && listId
      ? document
          .getElementById(listId)
          ?.closest<HTMLElement>('.ant-select-dropdown')
      : null;
  const options =
    openList && eligible(openList)
      ? [
          ...openList.querySelectorAll<HTMLElement>(
            '.ant-select-item-option:not(.ant-select-item-option-disabled)',
          ),
        ]
          .filter(eligible)
          .map((i) => text(i.textContent))
          .filter((v) => v && !sensitive.test(v))
      : input instanceof HTMLSelectElement
        ? [...input.options]
            .filter(
              (i) =>
                !i.matches(':disabled') &&
                !i.hidden &&
                !sensitive.test(i.label),
            )
            .map((i) => i.label)
        : undefined;
  const display = selector
    ? selection().join('、')
    : input instanceof HTMLSelectElement
      ? (input.selectedOptions[0]?.label ?? '')
      : input.value;
  return {
    element: input,
    key: 'field:' + state.id,
    required: input.required || input.getAttribute('aria-required')==='true' || state.required,
    maxLength: !selector && !(input instanceof HTMLSelectElement) && input.maxLength>0
      ? Math.min(500,input.maxLength) : undefined,
    guidance:state.help,
    label: title,
    format:
      input.type === 'datetime-local'
        ? 'YYYY-MM-DDTHH:mm[:ss]'
        : input.type === 'date'
          ? 'YYYY-MM-DD'
          : input instanceof HTMLInputElement &&
              /^YYYY-MM-DD[THms:\- ]*$/.test(input.placeholder)
            ? input.placeholder
            : undefined,
    readOnly: state.mode !== 'choice',
    display: !sensitive.test(display) && !input.closest('[data-crud-form-field],[data-query-item]')
      ? safeControlText(display) : undefined,
    kind: selector || options ? '选择' : '输入',
    options: options?.slice(0, 30),
    run: async (value = '', check) => {
      if (
        !eligible(selector ?? input) ||
        input.matches(':disabled,[aria-disabled=true]') ||
        registry.get(el)?.id !== state.id ||
        value.length > 500 ||
        sensitive.test(value)
      )
        return false;
      if (selector) {
        if (value && selection().includes(value) && state.mode !== 'choice')
          return true;
        if (input instanceof HTMLInputElement)
          input.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        if (input.getAttribute('aria-expanded') !== 'true')
          (
            selector.querySelector('.ant-select-selector') ?? input
          ).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        let searched = false;
        for (let n = 0; n < 25; n++) {
          const list =
            input.getAttribute('aria-controls') ||
            input.getAttribute('aria-owns');
          const popup =
            list &&
            document.getElementById(list)?.closest('.ant-select-dropdown');
          if (popup) {
            if (!value) return true;
            if (
              n === 2 &&
              input instanceof HTMLInputElement &&
              !input.readOnly &&
              selector.classList.contains('ant-select-show-search')
            ) {
              check?.();
              searched = true;
              input.value = value;
              input.dispatchEvent(new Event('input', { bubbles: true }));
              continue;
            }
            const matches = [
              ...popup.querySelectorAll<HTMLElement>(
                '.ant-select-item-option:not(.ant-select-item-option-disabled)',
              ),
            ].filter(
              (item) => eligible(item) && text(item.textContent) === value,
            );
            if (
              matches.length === 1 &&
              eligible(selector) &&
              !input.matches(':disabled,[aria-disabled=true]') &&
              registry.get(el)?.id === state.id
            ) {
              check?.();
              matches[0]!.click();
              for (let i = 0; i < 20; i++) {
                await new Promise((resolve) => setTimeout(resolve, 35));
                check?.();
                if (
                  selection().includes(value) ||
                  (state.mode === 'choice' &&
                    input.getAttribute('aria-expanded') === 'false' &&
                    !eligible(matches[0]!))
                )
                  return true;
              }
              return false;
            }
          }
          await new Promise((resolve) => setTimeout(resolve, 40));
        }
        // 有部分匹配时保留真实候选供重新选择，不能按片段直接点击。
        const list =
          input.getAttribute('aria-controls') ||
          input.getAttribute('aria-owns');
        const matches =
          list &&
          document
            .getElementById(list)
            ?.closest('.ant-select-dropdown')
            ?.querySelectorAll<HTMLElement>(
              '.ant-select-item-option:not(.ant-select-item-option-disabled)',
            );
        if (
          !(
            matches &&
            Array.from(matches).some(
              (option) =>
                eligible(option) && text(option.textContent).includes(value),
            )
          ) &&
          searched &&
          input instanceof HTMLInputElement &&
          input.value === value &&
          eligible(selector) &&
          registry.get(el)?.id === state.id &&
          input.getAttribute('aria-expanded') === 'true'
        ) {
          check?.();
          input.value = '';
          input.dispatchEvent(new Event('input', { bubbles: true }));
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        return false;
      }
      if (input instanceof HTMLSelectElement) {
        const matches = [...input.options].filter(
          (item) => !item.disabled && item.label === value,
        );
        if (matches.length !== 1) return false;
        input.value = matches[0]!.value;
      } else {
        if (input.maxLength >= 0 && value.length > input.maxLength)
          return false;
        const normalized = browserValue(input, value);
        if (normalized === undefined) return false;
        value = normalized;
        input.focus();
        input.value = value;
        if (input.value !== value) return false;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      input.dispatchEvent(new Event('change', { bubbles: true }));
      input.blur();
      await Promise.resolve();
      return input instanceof HTMLSelectElement
        ? input.selectedOptions[0]?.label === value
        : input.value === value;
    },
  };
}
// 同一行的普通标题只能用于区分重名操作，不对外暴露组件变量、隐藏节点或输入值。
function rowCaption(el: HTMLElement) {
  const parent = el.parentElement;
  if (!parent) return;
  const title = parent.firstElementChild;
  if (
    title instanceof HTMLElement &&
    title.matches('.ant-select') &&
    dialogFor(el) &&
    eligible(title)
  ) {
    const selected = text(
      title.querySelector('.ant-select-selection-item')?.textContent,
    );
    const peers = Array.from(parent.parentElement?.children ?? []).filter(
      (row) =>
        row.firstElementChild?.matches('.ant-select') &&
        row instanceof HTMLElement &&
        eligible(row),
    );
    if (
      selected &&
      !sensitive.test(selected) &&
      peers.length > 1 &&
      peers.includes(parent)
    ) {
      return '第' + (peers.indexOf(parent) + 1) + '组 · ' + selected;
    }
  }
  if (
    !(title instanceof HTMLElement) ||
    title === el ||
    !title.matches('span,strong,label,h3,h4,h5,legend') ||
    title.querySelector(
      'input,textarea,select,button,[hidden],[aria-hidden=true]',
    ) ||
    !eligible(title)
  )
    return;
  const label = text(title.innerText || title.textContent);
  if (!label || sensitive.test(label)) return;
  const section = parent.closest('section');
  const header = section?.firstElementChild;
  if (
    header instanceof HTMLElement &&
    header !== parent &&
    header.matches('button[aria-expanded=true]') &&
    header.getClientRects().length &&
    !header.closest('[hidden],[aria-hidden=true],[inert]') &&
    getComputedStyle(header).visibility !== 'hidden'
  ) {
    const branch = text(header.innerText || header.textContent);
    if (branch && !sensitive.test(branch)) return text(label + ' · ' + branch);
  }
  return label;
}
function dialogFor(el: HTMLElement) {
  return el.closest('[role="dialog"],.ant-modal,.ant-drawer-content');
}
export const businessAction = createBusinessAction(() => undefined);
export function registerBusinessButtons(current: () => string) {
  return registerOperationSurface(() => {
    const path = current();
    const visible = [...registry].filter(
      ([el, state]) => state.path === path && eligible(el),
    );
    const top = visible.map(([el]) => dialogFor(el)).findLast(Boolean);
    // Ant 弹窗外壳 pointer-events 为 none，内容层才接收事件。遮挡判断只看可见性。
    const dialogs = [
      ...document.querySelectorAll<HTMLElement>(
        'dialog[open],[role=dialog],[role=alertdialog],.ant-modal,.ant-drawer-content,.ant-popconfirm',
      ),
    ].filter(
      (el) =>
        !el.closest('.agent-floating-window,.agent-panel') &&
        el.getClientRects().length &&
        getComputedStyle(el).visibility === 'visible',
    );
    const front = dialogs.filter(
      (el) => !dialogs.some((other) => other !== el && el.contains(other)),
    );
    const foreground = front[0];
    if (
      front.length > 1 ||
      (foreground &&
        (!top || !(foreground.contains(top) || top.contains(foreground))))
    )
      return {
        path,
        dialog: true,
        controls: true,
        title:
          (front.length === 1 &&
            text(
              foreground?.querySelector('.ant-modal-title,.ant-drawer-title')
                ?.textContent,
            )) ||
          '当前对话框',
        revision: 'blocked',
        summary:
          front.length > 1
            ? '多个对话框重叠，不能执行后台操作'
            : '当前弹窗只允许操作本次列出的前台控件',
        actions: [],
      };
    const actions: PageOperation[] = [];
    for (const [el, state] of visible) {
      if (dialogFor(el) !== top && !!(top || dialogFor(el))) continue;
      if (state.mode === 'field' || state.mode === 'choice') {
        const item = field(el, state);
        if (item) actions.push({ ...item, target: rowCaption(el) });
        continue;
      }
      if (el instanceof HTMLButtonElement && el.type === 'submit' && el.form)
        continue;
      const label = text(
        el.getAttribute('aria-label') || el.innerText || el.textContent,
      );
      if (!label || sensitive.test(label)) continue;
      if(state.mode==='hint'){
        actions.push({element:el,key:'hint:'+state.id,label,target:rowCaption(el),readOnly:true,
          guidance:publicHint(state.hint)??'此说明不支持自动读取',informationOnly:true,run:()=>false});
        continue;
      }
      const row = el.closest('tr');
      const target = text(
        row
          ? '第' + (row.rowIndex + 1) + '行'
          : rowCaption(el) ||
              state.hint ||
              top?.querySelector('.ant-modal-title,.ant-drawer-title')
                ?.textContent,
      );
      actions.push({
        element: el,
        key: 'button:' + state.id,
        guidance: publicHint(el.getAttribute('title')) ?? publicHint(state.hint),
        display: el.hasAttribute('aria-pressed') ? (el.getAttribute('aria-pressed') === 'true' ? '已选中' : '未选中') :
          el.getAttribute('aria-expanded') === 'true'
            ? '已展开'
            : el.getAttribute('aria-expanded') === 'false'
              ? '已收起'
              : undefined,
        label,
        target,
        readOnly: state.mode === 'local',
        run: () => {
          if (
            !eligible(el) ||
            registry.get(el)?.id !== state.id ||
            current() !== path
          )
            return false;
          el.click();
        },
      });
    }
    describeRenderedControls(actions,item=>item.element,
      ()=>top??document.querySelector('main'),
      target=>eligible(target)&&dialogFor(target)===(top??null),publicHint);
    // 先呈现选择器和表单，再列举大量重复项，保留原顺序以便分页。
    if (top) {
      const frequency = new Map<string, number>();
      for (const item of actions)
        frequency.set(item.label, (frequency.get(item.label) ?? 0) + 1);
      const rank = (item: PageOperation) =>
        item.kind ? 0 : (frequency.get(item.label) ?? 0) > 1 ? 2 : 1;
      actions.sort((a, b) => rank(a) - rank(b));
    }
    const root = top ?? document.querySelector('main');
    if (!actions.length && !root) return;
    const title =
      text(
        top?.querySelector('.ant-modal-title,.ant-drawer-title')?.textContent ||
          document.title,
      ) || '当前页面';
    const selectors =
      'h2,h3,[role="status"],[role="alert"],.ant-alert-message,.ant-table-thead th,.ant-table-placeholder,.ant-form-item-explain-error' +
      (top ? ',p,strong,.ant-form-item-label' : '');
    const lines = [...(root?.querySelectorAll<HTMLElement>(selectors) ?? [])]
      .filter(eligible)
      .map(notice)
      .filter(Boolean);
    const table = root?.querySelector('.ant-table');
    const rows = table?.querySelectorAll('tbody tr.ant-table-row').length;
    const progress = root?.querySelector(
      '.ant-spin-spinning,.ant-btn-loading,[aria-busy="true"]',
    );
    const notices = [
      ...document.querySelectorAll<HTMLElement>(
        '.ant-message-success,.ant-message-error,.ant-message-warning',
      ),
    ]
      .filter(eligible)
      .map(notice)
      .filter(Boolean);
    const summary = progress
      ? '加载中'
      : JSON.stringify({
          title,
          notices: notices.slice(-3),
          visible: [...new Set(lines)].slice(0, 24),
          rows,
        });
    return {
      path,
      controls: true,
      title,
      dialog: !!top,
      actions,
      summary,
      revision: JSON.stringify([
        actions.map((a) => [
          a.key,
          a.label,
          a.target,
          a.element?.closest('tr')?.getAttribute('data-row-key'),
          a.element?.closest('tr')?.innerText,
        ]),
        top
          ? [...top.querySelectorAll<HTMLInputElement>('input,textarea,select')]
              .filter((e) => !sensitive.test(e.type))
              .map((e) => e.value)
          : [],
      ]),
    };
  });
}
