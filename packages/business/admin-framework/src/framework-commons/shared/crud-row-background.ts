import type { Ref } from 'vue';
import { watch } from 'vue';
import { viewportToLayout } from '@vben-core/foundation/shared/utils';

const properties = [
  '--crud-row-background-size',
  '--crud-row-background-position',
  '--crud-row-background-attachment',
] as const;
const viewportSelector =
  '.ant-table-body, .ant-table-content, .vxe-table--body-wrapper';

// 只共享行的绘制坐标，不提供单元格配置；所有列在当前可见行内连续过渡。
export function paintCrudRowBackground(root: HTMLElement): Set<HTMLElement> {
  const measured: { cell: HTMLElement; size: string; position: string }[] = [];
  const viewports = [...root.querySelectorAll<HTMLElement>(viewportSelector)];
  for (const table of root.querySelectorAll<HTMLTableElement>('table')) {
    if (!table.closest('.ant-table, .vxe-table') && table.parentElement)
      viewports.push(table.parentElement);
  }
  for (const viewport of viewports) {
    if (
      viewport.closest('.vben-crud-page') !== root ||
      viewport.clientWidth <= 0
    )
      continue;
    // 固定列可能使用独立 body，仍以同一张表最宽的主体视口为画布。
    const frame = viewport.closest(
      '.ant-table, .vxe-table--render-default, .vxe-table',
    );
    const canvas = [
      ...(frame?.querySelectorAll<HTMLElement>(viewportSelector) ?? [viewport]),
    ].reduce(
      (widest, candidate) =>
        candidate.clientWidth > widest.clientWidth ? candidate : widest,
      viewport,
    );
    const bounds = canvas.getBoundingClientRect();
    const rows = viewport.querySelectorAll<HTMLElement>(
      '.ant-table-tbody > tr.ant-table-row, .vxe-body--row, table tbody > tr',
    );
    for (const row of rows) {
      if (row.closest('.vben-crud-page') !== root || row.offsetHeight <= 0)
        continue;
      const rowBounds = row.getBoundingClientRect();
      if (rowBounds.bottom < bounds.top || rowBounds.top > bounds.bottom)
        continue;
      for (const child of row.children) {
        if (child.tagName !== 'TD') continue;
        const cell = child as HTMLElement;
        const cellBounds = cell.getBoundingClientRect();
        if (cellBounds.right < bounds.left || cellBounds.left > bounds.right)
          continue;
        // client/offset 尺寸已是布局像素，只有视口坐标差需要消除根倍率。
        const offset =
          viewportToLayout(
            cellBounds.left - bounds.left,
            root.ownerDocument.defaultView,
          ) - canvas.clientLeft;
        measured.push({
          cell,
          size: `${canvas.clientWidth}px ${row.offsetHeight}px`,
          position: `${-offset}px 0px`,
        });
      }
    }
  }
  // 先完成所有测量再写样式，避免宽表在滚动时反复强制布局。
  for (const { cell, size, position } of measured) {
    for (const [name, value] of [
      [properties[0], size],
      [properties[1], position],
      [properties[2], 'scroll'],
    ] as const) {
      if (cell.style.getPropertyValue(name) !== value)
        cell.style.setProperty(name, value);
    }
  }
  return new Set(measured.map(({ cell }) => cell));
}

// 只在渐变生效且页面活跃时监听，卸载或关闭后取消资源并清除临时坐标。
export function useCrudRowBackground(
  root: Ref<HTMLElement | null>,
  enabled: () => boolean,
) {
  watch(
    [root, enabled],
    ([element, active], _previous, cleanup) => {
      if (!element || !active) return;
      let frame = 0;
      const painted = new Set<HTMLElement>();
      const schedule = () => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (!element.isConnected) return;
          for (const cell of painted)
            if (!cell.isConnected) painted.delete(cell);
          for (const cell of paintCrudRowBackground(element)) painted.add(cell);
        });
      };
      const mutation = new MutationObserver(schedule);
      mutation.observe(element, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style'],
      });
      const resize =
        typeof ResizeObserver === 'undefined'
          ? undefined
          : new ResizeObserver(schedule);
      resize?.observe(element);
      element.addEventListener('scroll', schedule, true);
      window.addEventListener('resize', schedule);
      schedule();
      cleanup(() => {
        mutation.disconnect();
        resize?.disconnect();
        element.removeEventListener('scroll', schedule, true);
        window.removeEventListener('resize', schedule);
        if (frame) cancelAnimationFrame(frame);
        for (const cell of painted)
          for (const property of properties)
            cell.style.removeProperty(property);
      });
    },
    { immediate: true, flush: 'post' },
  );
}
