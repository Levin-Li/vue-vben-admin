import type { CrudPageDisplayConfig } from './types';

/** 当前分页完整展示时，只保留表格横向滚动。 */
export function resolveCrudListHeight(
  list: CrudPageDisplayConfig['list'],
  fullscreen = false,
) {
  const showAllPageRows = list?.showAllPageRows === true;
  return { showAllPageRows, pageScrollable: showAllPageRows && !fullscreen };
}

export function getCrudListScroll(
  showAllPageRows: boolean,
  availableHeight: number,
) {
  return showAllPageRows
    ? { x: 'max-content' }
    : {
        x: 'max-content',
        y:
          Number.isFinite(availableHeight) && availableHeight > 0
            ? availableHeight
            : 160,
      };
}

/** 以主内容区的内容盒为界。上方统计区、标题和间隙均已体现在列表起点里。 */
export function remainingListHeight(main: HTMLElement, page: HTMLElement, zoom: number) {
  const bounds = main.getBoundingClientRect();
  const style = getComputedStyle(main);
  const inset = (Number.parseFloat(style.borderBottomWidth) || 0) +
    (Number.parseFloat(style.paddingBottom) || 0);
  const bottom = Math.min(window.innerHeight, bounds.bottom - inset * zoom);
  const top = page.getBoundingClientRect().top + main.scrollTop * zoom;
  return Math.max(0, Math.floor((bottom - top) / zoom));
}

/** 统计卡片等在 CRUD 外部，行高变化时列表自身的 ResizeObserver 不一定会触发。 */
export function observeListViewport(page: HTMLElement, update: (height?: number) => void, zoom: () => number) {
  const main = page.closest<HTMLElement>('main[data-vben-layout]');
  if (!main) return;
  const measure = () => update(remainingListHeight(main, page, zoom()));
  const resize = new ResizeObserver(measure);
  const changes = new MutationObserver(() => bind());

  const bind = () => {
    resize.disconnect();
    changes.disconnect();
    const mode = main.dataset.vbenLayout;
    const active = mode === 'header-sidebar-nav' || mode === 'mixed-nav';
    changes.observe(main, {
      attributes: true,
      attributeFilter: ['data-vben-layout'],
      childList: active,
    });
    if (!active) {
      update();
      return;
    }

    resize.observe(main);
    // 只监听沿途容器的直接子节点和前置区域，避免表格数据变化触发整页监听。
    let node: HTMLElement = page;
    while (node !== main && node.parentElement) {
      const parent = node.parentElement;
      if (parent !== main) changes.observe(parent, { childList: true });
      for (let prev = node.previousElementSibling; prev; prev = prev.previousElementSibling) {
        resize.observe(prev);
      }
      node = parent;
    }
    measure();
  };
  bind();
  return () => {
    resize.disconnect();
    changes.disconnect();
  };
}
