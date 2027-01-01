import type { App } from 'vue';
import { installEnumSelectMetadata } from './enum-option-presentation';
import { AutoComplete, Cascader, Select, TreeSelect } from 'ant-design-vue';
import {
  filterCrudLocalCascaderOption,
  filterCrudLocalSelectOption,
} from './crud-local-search';

/** 只补默认属性，调用方显式远程过滤和自定义搜索继续优先。 */
export function installChoiceDefaults() {
  const defaults = (component: any, values: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(values)) {
      const original = component.props?.[key];
      if (!original) continue;
      component.props[key] = {
        ...original,
        default: key.startsWith('filter') ? () => value : value,
      };
    }
  };
  for (const component of [Select, AutoComplete]) {
    installEnumSelectMetadata(component);
    defaults(component, {
      showSearch: true,
      filterOption: filterCrudLocalSelectOption,
      dropdownMatchSelectWidth: false,
    });
  }
  defaults(TreeSelect, {
    showSearch: true,
    dropdownMatchSelectWidth: false,
    filterTreeNode: (input: string, node: any) =>
      filterCrudLocalSelectOption(input, {
        label: node.title ?? node.label,
        value: node.value,
      }),
  });
  // 级联逐级检查显示名称，任一级命中三种匹配中的一种即可。
  defaults(Cascader, {
    showSearch: () => ({ filter: filterCrudLocalCascaderOption }),
  });
}

let textCanvas: HTMLCanvasElement | undefined;

/** DOM 实测使用真实字体；返回布局像素，不重复应用界面缩放。 */
export function textControlWidth(text: string, font: string, extra = 0) {
  textCanvas ??= document.createElement('canvas');
  const context = textCanvas.getContext('2d');
  if (!context) return extra;
  context.font = font;
  return Math.ceil(context.measureText(text).width + extra);
}

/** 全站 Ant 表单共用最小宽度及浮层增强，监听器随应用卸载回收。 */
export function installFormControlPresentation(app: App) {
  installChoiceDefaults();
  app.onUnmount(observeFormControlPresentation());
}

export function observeFormControlPresentation() {
  if (typeof document === 'undefined') return () => {};
  let frame = 0;
  let keyboardNavigation = false;
  const popupPositions = new WeakMap<
    HTMLElement,
    { left: string; top: string; width: string }
  >();
  // 保留库在挂载时测得的最小宽度。空态和过渡帧不一定有 listbox 或已展开的输入框。
  const popupSizes = new WeakMap<HTMLElement, {
    trigger?: HTMLElement;
    min: string;
    width: string;
    appliedMin?: string;
    appliedWidth?: string;
  }>();
  const observedTriggers = new Set<HTMLElement>();
  let widths = new WeakMap<HTMLElement, number>();
  let lastRootSize = '';
  const reset = () => {
    widths = new WeakMap();
    schedule();
  };
  const tooltip = document.createElement('div');
  tooltip.className = 'levin-choice-tooltip';
  tooltip.id = 'levin-choice-overflow-tooltip';
  tooltip.setAttribute('role', 'tooltip');
  tooltip.hidden = true;
  document.body.append(tooltip);
  let described: HTMLElement | undefined;
  let previousDescription: string | null = null;
  const hide = () => {
    tooltip.hidden = true;
    if (described) {
      if (previousDescription === null)
        described.removeAttribute('aria-describedby');
      else described.setAttribute('aria-describedby', previousDescription);
    }
    described = undefined;
  };
  const labels =
    '.ant-select-item-option-content, .ant-select-tree-title, .ant-cascader-menu-item-content';
  const popups =
    '.ant-select-dropdown, .ant-select-tree-dropdown, .ant-cascader-dropdown';
  const show = (target: HTMLElement | null) => {
    hide();
    const element = target?.closest<HTMLElement>(`${labels}, [data-enum-description], .ant-select-selection-item`) ||
      target?.closest<HTMLInputElement>('input')?.closest<HTMLElement>('[data-levin-enum-selected]');
    if (!element) return;
    // 下拉已展开时完整选项正在显示，不再重复提示已选值。
    if (element.closest('.ant-select-open')) return;
    let description = element.closest<HTMLElement>('[data-enum-description]')?.dataset.enumDescription;
    const selected = element.closest<HTMLElement>('[data-levin-enum-selected]')?.dataset.levinEnumSelected;
    if (!description && selected) {
      try {
        const items: { label: string; description: string }[] = JSON.parse(selected);
        const text = element.querySelector('.ant-select-selection-item-content')?.textContent || element.textContent;
        description = items.filter(item => element.matches('[data-levin-enum-selected]') || item.label === text?.trim())
          .map(item => `${item.label}：${item.description}`).join('\n');
      } catch { /* 元数据无效时保留原有溢出提示。 */ }
    }
    if (element.scrollWidth <= element.clientWidth + 1) return;
    const text = description || element.textContent;
    if (tooltip.textContent !== text) tooltip.textContent = text;
    tooltip.hidden = false;
    const rect = element.getBoundingClientRect();
    const zoom =
      Number.parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
    const root =
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize) ||
      16;
    tooltip.style.maxWidth = `${Math.min(50 * root, window.innerWidth / zoom - root)}px`;
    const box = tooltip.getBoundingClientRect();
    tooltip.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - box.width - 8)) / zoom}px`;
    tooltip.style.top = `${Math.max(8, rect.bottom + box.height + 8 < window.innerHeight ? rect.bottom + 8 : rect.top - box.height - 8) / zoom}px`;
    described = element;
    previousDescription = element.getAttribute('aria-describedby');
    element.setAttribute('aria-describedby', tooltip.id);
  };
  const pointer = (event: Event) => {
    keyboardNavigation = false;
    show(event.target instanceof HTMLElement ? event.target : null);
  };
  const keydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') hide();
    if (
      ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.key)
    ) {
      keyboardNavigation = true;
      schedule();
    }
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  const update = () => {
    frame = 0;
    if (described?.closest('.ant-select-open')) hide();
    const rootSize = getComputedStyle(document.documentElement).fontSize;
    if (rootSize !== lastRootSize) {
      widths = new WeakMap();
      lastRootSize = rootSize;
    }
    const root = Number.parseFloat(rootSize) || 16;
    const currentTriggers = new Set<HTMLElement>();
    const expandedInputs = Array.from(document.querySelectorAll<HTMLInputElement>(
      '.ant-select input[aria-expanded="true"], .ant-cascader input[aria-expanded="true"]',
    ));
    const length = (value: string) => {
      const match = /^([0-9]+(?:[.][0-9]+)?)(px|rem)$/.exec(value);
      return match ? Number(match[1]) * (match[2] === 'rem' ? root : 1) : 0;
    };
    const visiblePopups = Array.from(document.querySelectorAll<HTMLElement>(popups))
      .filter(node => node.offsetWidth && !node.classList.contains('ant-select-dropdown-hidden'));
    for (const popup of visiblePopups) {

      let width = 2 * root;
      // 级联多列按各列内容总和测算，普通及树选择按最长可见名称。
      const menus = [
        ...popup.querySelectorAll<HTMLElement>('.ant-cascader-menu'),
      ];
      const measure = (container: HTMLElement) => {
        let longest = 0;
        for (const label of container.querySelectorAll<HTMLElement>(labels)) {
          const font = getComputedStyle(label);
          longest = Math.max(
            longest,
            textControlWidth(
              label.textContent || '',
              `${font.fontWeight} ${font.fontSize} ${font.fontFamily}`,
              3 * root,
            ),
          );
          label.closest('[title]')?.removeAttribute('title');
        }
        return longest;
      };
      width = Math.max(
        width,
        menus.length
          ? menus.reduce((total, menu) => total + measure(menu), 0)
          : measure(popup),
      );
      const zoom =
        Number.parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
      const size = popupSizes.get(popup) ?? {
        min: '', width: '', trigger: undefined, appliedMin: undefined, appliedWidth: undefined,
      };
      if (popup.style.minWidth !== size.appliedMin) size.min = popup.style.minWidth;
      if (popup.style.width !== size.appliedWidth) size.width = popup.style.width;
      // 在当前浮层内比对 id，避免复用的列表 id 或正在退出的旧浮层抢走关联。
      const ids = new Set(Array.from(popup.querySelectorAll('[id]'), node => node.id));
      const input = expandedInputs.find(node =>
        ['aria-controls', 'aria-owns'].some(attr =>
          node.getAttribute(attr)?.split(/\s+/).some(id => ids.has(id)),
        ),
      );
      const select = '.ant-select, .ant-cascader';
      const trigger = input?.closest<HTMLElement>(select) ??
        (size.trigger?.isConnected && size.trigger.getBoundingClientRect().width ? size.trigger : undefined) ??
        (visiblePopups.length === 1 && expandedInputs.length === 1
          ? expandedInputs[0]?.closest<HTMLElement>(select) : undefined);
      if (trigger) {
        size.trigger = trigger;
        currentTriggers.add(trigger);
      }
      const triggerWidth = (trigger?.getBoundingClientRect().width ?? 0) / zoom;
      // 未找到触发框时不能用 2rem 覆盖组件已知宽度。显式 rem 下限随缩放重算。
      // Ant 首次写入的像素宽度通常就是触发器当时的宽度。记录为跟随值，窗口缩窄时不沿用旧值。
      const isMeasured = (value: string) =>
        triggerWidth > 0 && value.endsWith('px') && Math.abs(length(value) - triggerWidth) <= 1;
      if (isMeasured(size.min)) size.min = '';
      if (isMeasured(size.width)) size.width = '';
      const floor = Math.max(triggerWidth, length(size.min), length(size.width));
      if (!floor && !size.appliedWidth) continue;
      const maximumWidth = Math.max(0, Math.min(Math.max(50 * root, floor), window.innerWidth / zoom - root));
      const minimumWidth = Math.min(Math.max(2 * root, floor || length(size.appliedMin ?? '')), maximumWidth);
      width = Math.min(Math.max(width, minimumWidth), maximumWidth);
      const setStyle = (
        key: 'width' | 'minWidth' | 'maxWidth' | 'position' | 'left' | 'top',
        value: string,
      ) => {
        if (popup.style[key] !== value) popup.style[key] = value;
      };
      setStyle('width', `${width}px`);
      setStyle('minWidth', `${minimumWidth}px`);
      setStyle('maxWidth', `${maximumWidth}px`);
      size.appliedMin = popup.style.minWidth;
      size.appliedWidth = popup.style.width;
      popupSizes.set(popup, size);
      // rc-align 在根 CSS zoom 下使用的定位坐标可能被再次放大；以触发框的实际边界定位。
      if (trigger) {
        const bounds = trigger.getBoundingClientRect();
        const margin = (root * zoom) / 2;
        const height = popup.offsetHeight * zoom;
        const left = Math.max(
          margin,
          Math.min(bounds.left, window.innerWidth - width * zoom - margin),
        );
        const below = bounds.bottom + 4 * zoom;
        const top =
          below + height <= window.innerHeight - margin
            ? below
            : Math.max(margin, bounds.top - height - 4 * zoom);
        const position = {
          left: `${left / zoom}px`,
          top: `${top / zoom}px`,
          width: `${width}px`,
        };
        popupPositions.set(popup, position);
        setStyle('position', 'fixed');
        setStyle('left', position.left);
        setStyle('top', position.top);
      }
    }
    for (const trigger of observedTriggers) {
      if (!currentTriggers.has(trigger)) {
        resize.unobserve(trigger);
        observedTriggers.delete(trigger);
      }
    }
    for (const trigger of currentTriggers) {
      if (!observedTriggers.has(trigger)) {
        resize.observe(trigger);
        observedTriggers.add(trigger);
      }
    }
    // 在表单边界内应用内容最小宽度，保持用户显式配置且不对搜索框内部重复测量。
    for (const item of document.querySelectorAll<HTMLElement>(
      '.ant-form-item, [data-form-control-item]',
    )) {
      const control = item.querySelector<HTMLElement>(
        '.ant-select, .ant-picker, .ant-input-number, .name-id-input, .ant-input-affix-wrapper, input.ant-input, textarea.ant-input',
      );
      if (!control || widths.has(control)) continue;
      const input = control.matches('input, textarea')
        ? (control as HTMLInputElement)
        : control.querySelector<HTMLInputElement>('input, textarea');
      const placeholder =
        item.dataset.controlPlaceholder ||
        item.querySelector<HTMLElement>('[data-control-placeholder]')?.dataset
          .controlPlaceholder ||
        input?.placeholder ||
        control.querySelector('.ant-select-selection-placeholder')?.textContent;
      const title =
        item.querySelector('.ant-form-item-label')?.textContent ||
        item.getAttribute('aria-label') ||
        '';
      const text = placeholder?.trim() || title.trim();
      if (!text) continue;
      const style = getComputedStyle(input || control);
      if (control.dataset.levinStableWidth === 'true')
        control.style.removeProperty('width');
      const measured = textControlWidth(
        text,
        `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
        3.25 * root,
      );
      // 流式/显式宽度交给原布局；自动固有宽度只在初始化时定一次。
      if (
        (!control.style.width || control.dataset.levinStableWidth === 'true') &&
        !control.classList.contains('w-full')
      ) {
        control.style.width = `${Math.max(measured, control.offsetWidth)}px`;
        control.dataset.levinStableWidth = 'true';
      }
      widths.set(control, measured);
      control.style.setProperty('--levin-control-content-min', `${measured}px`);
      control.classList.add('levin-content-min-control');
    }
    const active = document.activeElement as HTMLElement | null;
    if (keyboardNavigation && active?.getAttribute('aria-activedescendant')) {
      const popup = [...document.querySelectorAll<HTMLElement>(popups)].find(
        (el) => el.offsetWidth > 0,
      );
      show(
        popup?.querySelector(
          '.ant-select-item-option-active .ant-select-item-option-content, .ant-select-tree-treenode-active .ant-select-tree-title',
        ) || null,
      );
    }
  };
  // 提示自身内容不是表单变化，不能反向触发持续重测。
  const changes = new MutationObserver((records) => {
    if (
      records.some(
        (record) =>
          record.target !== tooltip &&
          !tooltip.contains(record.target) &&
          (record.attributeName !== 'style' ||
            (() => {
              const element = record.target as HTMLElement;
              const expected = popupPositions.get(element);
              return (
                (!expected && element.matches(popups)) ||
                (expected &&
                  (element.style.left !== expected.left ||
                    element.style.top !== expected.top ||
                    element.style.width !== expected.width ||
                    element.style.minWidth !== popupSizes.get(element)?.appliedMin ||
                    element.style.position !== 'fixed'))
              );
            })()),
      )
    )
      schedule();
  });
  changes.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      'placeholder',
      'aria-expanded',
      'aria-controls',
      'aria-owns',
      'aria-activedescendant',
      'style',
    ],
  });
  const resize = new ResizeObserver(schedule);
  resize.observe(document.documentElement);
  const rootChanges = new MutationObserver(reset);
  rootChanges.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['style', 'class'],
  });
  document.addEventListener('pointerover', pointer);
  document.addEventListener('keydown', keydown);
  document.addEventListener('focusin', pointer);
  document.addEventListener('pointerout', hide);
  document.addEventListener('focusout', hide);
  window.addEventListener('resize', schedule);
  document.addEventListener('scroll', schedule, true);
  window.addEventListener('levin:form-presentation-reset', reset);
  schedule();
  return () => {
    changes.disconnect();
    rootChanges.disconnect();
    resize.disconnect();
    cancelAnimationFrame(frame);
    hide();
    tooltip.remove();
    document.removeEventListener('keydown', keydown);
    document.removeEventListener('pointerover', pointer);
    document.removeEventListener('focusin', pointer);
    document.removeEventListener('pointerout', hide);
    document.removeEventListener('focusout', hide);
    window.removeEventListener('resize', schedule);
    document.removeEventListener('scroll', schedule, true);
    window.removeEventListener('levin:form-presentation-reset', reset);
  };
}
