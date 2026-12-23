// 只有业务页面持有控件引用。模型不能指定选择器、坐标、路由或任意事件。
type CursorStep =
  | {
      action: 'view';
      target: HTMLElement;
      guard: () => Promise<void>;
      perform: () => Promise<void>;
    }
  | { action: 'click'; target: HTMLButtonElement }
  | { action: 'expand'; target: HTMLInputElement }
  | { action: 'input'; target: HTMLInputElement; value: string };
export async function runVirtualCursor(
  signal: AbortSignal,
  steps: readonly CursorStep[],
) {
  const pointer = document.createElement('div');
  pointer.className = 'agent-virtual-cursor';
  pointer.setAttribute('aria-hidden', 'true');
  pointer.style.cssText =
    'position:fixed;left:0;top:0;pointer-events:none;z-index:2147483646;width:1.45rem;height:1.8rem;background:hsl(var(--primary));clip-path:polygon(0 0,100% 55%,59% 60%,82% 91%,61% 100%,40% 68%,8% 96%);transform:translate(45vw,40vh);opacity:0;will-change:transform;transition:opacity .16s ease,transform .32s ease';
  document.body.append(pointer);
  function check() {
    signal.throwIfAborted();
    if (
      steps.some(
        ({ target: el }) =>
          !el.isConnected ||
          ('disabled' in el && el.disabled) ||
          el.getClientRects().length === 0,
      )
    )
      throw new Error('页面控件已不可用，操作停止');
  }
  async function pause(ms: number) {
    await new Promise((resolve) => setTimeout(resolve, ms));
    check();
  }
  async function move(el: HTMLElement, ratio = 0.5) {
    check();
    // 只移动演示区自己的滚动条，防止滚动网页及触发浏览器的焦点定位。
    const container = el.closest<HTMLElement>('[data-agent-scroll]');
    if (container) {
      const area = container.getBoundingClientRect();
      const pos = el.getBoundingClientRect();
      if (pos.bottom > area.bottom)
        container.scrollTop += pos.bottom - area.bottom;
      else if (pos.top < area.top) container.scrollTop += pos.top - area.top;
    }
    const rect = el.getBoundingClientRect();
    pointer.style.transform = `translate(${rect.left + ratio * rect.width}px,${
      rect.top + rect.height / 2
    }px)`;
    pointer.style.opacity = '1';
    await pause(370);
  }
  try {
    for (const step of steps) {
      if (step.action === 'view') {
        await move(step.target);
        await step.guard();
        check();
        await step.perform();
        continue;
      }
      if (step.action === 'click') {
        await move(step.target);
        step.target.click();
        continue;
      }
      if (step.action === 'input') {
        const { target: input, value: name } = step;
        if (input.type !== 'text') throw new Error('仅可填写已登记文本框');
        await move(input);
        // 只触发输入事件，不将真实键盘焦点从对话框中移走。
        let value = '';
        for (const char of name) {
          check();
          value += char;
          input.value = value;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          await pause(Math.min(65, 950 / name.length));
        }
        continue;
      }
      const width = step.target;
      if (width.type !== 'range') throw new Error('仅可拖动已登记滑块');
      await move(width, 0);
      const rect = width.getBoundingClientRect();
      function drag(type: string, ratio: number) {
        const x = rect.left + ratio * rect.width;
        pointer.style.transform = `translate(${x}px,${rect.top + rect.height / 2}px)`;
        width.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            clientX: x,
            clientY: rect.top + rect.height / 2,
            buttons: type === 'pointerup' ? 0 : 1,
          }),
        );
      }
      drag('pointerdown', 0);
      pointer.style.transition = 'none';
      const start = performance.now();
      let ratio = 0;
      while (ratio < 1) {
        const now = await new Promise<number>((resolve) =>
          requestAnimationFrame(resolve),
        );
        check();
        ratio = Math.min(1, Math.max(0, (now - start) / 720));
        const position = ratio * ratio * (3 - 2 * ratio);
        drag('pointermove', position);
        const previous = width.value;
        width.value = String(
          Number(width.min) +
            (Number(width.max) - Number(width.min)) * position,
        );
        if (previous !== width.value)
          width.dispatchEvent(new Event('input', { bubbles: true }));
      }
      drag('pointerup', 1);
      pointer.style.transition = 'opacity .16s ease, transform .32s ease';
    }
    pointer.style.opacity = '0';
    await pause(170);
  } finally {
    pointer.remove();
  }
}

// 标准页面由已登记动作执行。指针只负责演示，不向 DOM 注入事件。
export async function showPageStep(label: string, root?: HTMLElement) {
  const area = root ?? document;
  const target = [
    ...area.querySelectorAll<HTMLElement>(
      'button,a,[role="menuitem"],[role="tab"],.vben-menu-item',
    ),
  ].find(
    (el) =>
      el.getClientRects().length &&
      (el.getAttribute('aria-label') || el.innerText || '').replace(
        /\s/g,
        '',
      ) === label.replace(/\s/g, ''),
  );
  const anchor =
    target ??
    root ??
    document.querySelector<HTMLElement>('#__vben_main_content');
  if (!anchor?.getClientRects().length) return;
  await runVirtualCursor(new AbortController().signal, [
    {
      action: 'view',
      target: anchor,
      guard: async () => {},
      perform: async () => {},
    },
  ]);
}
