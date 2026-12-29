export function point(
  area: { frame?: HTMLIFrameElement; root: HTMLElement },
  el: HTMLElement,
  x = 0.5,
  y = 0.5,
): { clientX: number; clientY: number } | undefined {
  const rect = el.getBoundingClientRect();
  const clientX = rect.left + x * rect.width,
    clientY = rect.top + y * rect.height;
  const hit = el.ownerDocument.elementFromPoint(clientX, clientY);
  // 仅助手挡住中心时，检查控件仍露出的边缘。图像坐标不能移动。
  if (
    x === 0.5 &&
    y === 0.5 &&
    !area.frame &&
    !el.matches('img,canvas') &&
    hit?.closest(
      '.agent-panel,.agent-floating-window,.vben-draggable-floating-panel',
    ) &&
    !el.contains(hit)
  ) {
    for (const side of [0.9, 0.1]) {
      const edge = point(area, el, side, y);
      if (edge) return edge;
    }
  }
  if (!hit || !el.contains(hit)) return;
  if (area.frame) {
    const f = area.frame,
      box = f.getBoundingClientRect();
    if (
      document.elementFromPoint(
        box.left + ((f.clientLeft + clientX) * box.width) / f.offsetWidth,
        box.top + ((f.clientTop + clientY) * box.height) / f.offsetHeight,
      ) !== f
    )
      return;
  }
  return { clientX, clientY };
}
