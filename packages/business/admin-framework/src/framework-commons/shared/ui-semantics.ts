import type { Directive } from 'vue';

// 仅公共界面组件声明自身的纯可见性效果，业务页不为助手登记。
// DOM 文本和属性不能自行获得此能力；实际元素必须由受信任组件登记。
const localControls = new WeakSet<HTMLElement>();
export function registerLocalUiControl(element: HTMLElement) {
  localControls.add(element);
  return () => localControls.delete(element);
}
export function isLocalUiControl(element: HTMLElement) {
  if (localControls.has(element)) return true;
  if (element.matches('input[type=checkbox],input[type=radio]')) {
    const wrapper = element.closest<HTMLElement>(
      'label,.ant-checkbox-wrapper,.ant-radio-wrapper',
    );
    return !!wrapper && localControls.has(wrapper);
  }
  return false;
}
export const vUiLocal: Directive<HTMLElement, boolean | undefined> = {
  mounted(element, binding) {
    if (binding.value !== false) localControls.add(element);
  },
  updated(element, binding) {
    if (binding.value === false) localControls.delete(element);
    else localControls.add(element);
  },
  unmounted(element) {
    localControls.delete(element);
  },
};

// 受控本地编辑器的快照只留在浏览器。入口仍按原风险确认；不能由 DOM 属性声明可重放。
export function localEditorCycle(current: () => object) {
  let active: { owner: object; before: string; after?: string } | undefined;
  return {
    open() {
      const owner = current();
      active = { owner, before: JSON.stringify(owner) };
    },
    close(applied: boolean) {
      if (!active || active.after !== undefined || current() !== active.owner)
        return;
      const after = JSON.stringify(current());
      if (applied || after === active.before) active.after = after;
      else active = undefined;
    },
    capture() {
      const owner = current(),
        before = JSON.stringify(owner),
        prior = active;
      return () => {
        const opened = active;
        if (
          !opened ||
          opened === prior ||
          opened.owner !== owner ||
          opened.before !== before ||
          opened.after !== undefined
        )
          return;
        return () =>
          active === opened &&
          current() === owner &&
          opened.after !== undefined &&
          JSON.stringify(current()) === opened.after;
      };
    },
  };
}

const editors = new WeakMap<HTMLElement, ReturnType<typeof localEditorCycle>>();
export const vLocalEditor: Directive<
  HTMLElement,
  ReturnType<typeof localEditorCycle>
> = {
  mounted(el, { value }) {
    editors.set(el, value);
  },
  updated(el, { value }) {
    editors.set(el, value);
  },
  unmounted(el) {
    editors.delete(el);
  },
};

export function captureEditorOpen(el?: HTMLElement) {
  if (!(el instanceof HTMLButtonElement) || el.type !== 'button') return;
  const editor = editors.get(el);
  if (!editor) return;
  const capture = editor.capture();
  return () => {
    const restored = capture();
    if (restored)
      return (target?: HTMLElement) =>
        // 条件渲染可能重建按钮，不能把同名或另一个编辑会话当成原入口。
        target instanceof HTMLButtonElement &&
        target.type === 'button' &&
        target.isConnected &&
        editors.get(target) === editor &&
        restored();
  };
}
