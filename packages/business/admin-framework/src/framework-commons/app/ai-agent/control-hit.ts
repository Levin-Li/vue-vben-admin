import { activationVersion } from '../../shared/activation';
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
  if (!hit || !el.contains(hit)) {
    // SVG 折线中心常常是空白。按原路径变换到屏幕坐标，仍须命中同一个元素。
    if (
      !area.frame &&
      x === 0.5 &&
      y === 0.5 &&
      el.matches('path[role=button],polyline[role=button],line[role=button]')
    ) {
      const curve = el as unknown as SVGGeometryElement;
      try {
        const transform = curve.getScreenCTM();
        const length = curve.getTotalLength();
        if (!transform || !Number.isFinite(length) || length <= 0) return;
        for (const ratio of [0.5, 0.25, 0.75]) {
          const p = curve
            .getPointAtLength(length * ratio)
            .matrixTransform(transform);
          if (el.ownerDocument.elementFromPoint(p.x, p.y) === el)
            return { clientX: p.x, clientY: p.y };
        }
      } catch {
        return;
      }
    }
    return;
  }
  // 卡片内可能另有下载、删除等独立动作。若实际命中子控件，不能把点击发给外层。
  if (activationVersion(el) !== undefined && hit !== el) {
    const nested = hit.closest(
      'button,a,input,select,textarea,[role=button],[role=checkbox],[role=switch],[contenteditable]',
    );
    if (nested && el.contains(nested)) return;
  }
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
