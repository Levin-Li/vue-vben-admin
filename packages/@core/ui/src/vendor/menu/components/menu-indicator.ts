/** 将视觉矩形换算为菜单内的 CSS 坐标，兼容祖先元素缩放。 */
export function menuIndicatorStyle(root: HTMLElement, target: HTMLElement) {
  const bounds = root.getBoundingClientRect();
  const item = target.getBoundingClientRect();
  const scaleX = (root.offsetWidth && bounds.width / root.offsetWidth) || 1;
  const scaleY =
    (root.offsetHeight && bounds.height / root.offsetHeight) || scaleX;
  return {
    width: `${item.width / scaleX}px`,
    height: `${item.height / scaleY}px`,
    opacity: '1',
    transform: `translate(${(item.left - bounds.left) / scaleX}px, ${(item.top - bounds.top) / scaleY}px)`,
  };
}
