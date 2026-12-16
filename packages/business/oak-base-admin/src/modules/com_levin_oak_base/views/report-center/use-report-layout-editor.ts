import type { Ref } from 'vue';
import type { ReportComponent, ReportLayoutNode, ReportPageDesign } from '../../api/report-definition-management-service';
import { ref } from 'vue';
import { autoColumns } from './report-responsive';
import { message } from 'ant-design-vue';
import { moveCanvasComponent, moveGridComponent, swapGridComponents } from './report-design';
import { appendLayoutItem, nextContainerId, removeLayoutItem } from './report-layout';

/** 管理画布拖放、网格和容器样式，保持坐标计算与图表数据相互独立。 */
export function useReportLayoutEditor(
  design: Ref<ReportPageDesign>, props: { disabled?: boolean },
  componentsById: Readonly<Ref<Record<string, ReportComponent>>>,
) {
  function addContainer(type: 'HORIZONTAL' | 'VERTICAL', parentId?: string) {
    if (props.disabled || design.value.layout !== 'GRID') return;
    const node: ReportLayoutNode = { id: nextContainerId(design.value), type, children: [], ...(type==='HORIZONTAL'?autoColumns:{}) };
    if (!appendLayoutItem(design.value, node, parentId)) message.warning('容器数量或嵌套层数已达上限');
  }
  function removeNode(node: ReportLayoutNode) { if (!props.disabled) removeLayoutItem(design.value, node); }
  function setChartSpacing(component: ReportComponent, side: 'top' | 'right' | 'bottom' | 'left' | 'radius', value: unknown) {
    if (props.disabled || typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 64) return;
    component.spacing ||= {};
    if (side === 'radius') component.spacing.radius = value;
    else {
      component.spacing.padding ||= { top: 20, right: 24, bottom: 24, left: 24, ...design.value.styleDefaults?.chart?.padding };
      component.spacing.padding[side] = value;
    }
  }
  function changeChartSpacing(id: string, side: 'top' | 'right' | 'bottom' | 'left' | 'radius', value: number) {
    const component = componentsById.value[id];
    if (component) setChartSpacing(component, side, value);
  }
  function setDefaultSpacing(kind: 'layout' | 'chart', side: 'top' | 'right' | 'bottom' | 'left' | 'radius', value: unknown) {
    if (props.disabled || typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 64) return;
    design.value.styleDefaults ||= {};
    if (!design.value.styleDefaults[kind]) design.value.styleDefaults[kind] = {};
    const target = design.value.styleDefaults[kind]!;
    if (side === 'radius') target.radius = value;
    else {
      target.padding ||= kind === 'layout' ? { top: 0, right: 0, bottom: 0, left: 0 } : { top: 20, right: 24, bottom: 24, left: 24 };
      target.padding[side] = value;
    }
  }

  const dragging = ref<number>();

  const gridDragOffset = ref({ x: 0, y: 0 });
  const canvasDragOffset = ref({ x: 0, y: 0 });

  // client 坐标已经属于目标窗口，外层模拟器 transform 不应再次计入。
  function dropPoint(event: DragEvent, target: HTMLElement, offset: { x: number; y: number }) {
    const bounds = target.getBoundingClientRect();
    const sx = target.offsetWidth && bounds.width ? bounds.width / target.offsetWidth : 1;
    const sy = target.offsetHeight && bounds.height ? bounds.height / target.offsetHeight : sx;
    return {
      x: (event.clientX - bounds.left - offset.x) / sx + target.scrollLeft - target.clientLeft,
      y: (event.clientY - bounds.top - offset.y) / sy + target.scrollTop - target.clientTop,
    };
  }

  // 保留抓取点，避免组件在拖放后跳到鼠标左上角。
  function startCanvasDrag(event: DragEvent, index: number) {
    if (props.disabled) return;
    dragging.value = index;
    if (event.currentTarget) {
      const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
      canvasDragOffset.value = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    }
    event.dataTransfer?.setData('text/plain', String(index));
  }

  // 自由画布按拖放位置更新坐标，允许输入框继续进行精确调整。
  function onCanvasDrop(event: DragEvent) {
    if (props.disabled) { dragging.value = undefined; return; }
    if (
      dragging.value === undefined ||
      !event.currentTarget
    )
      return;
    const target = event.currentTarget as HTMLElement;
    const point = dropPoint(event, target, canvasDragOffset.value);
    moveCanvasComponent(design.value, dragging.value, point.x, point.y);
    dragging.value = undefined;
  }

  function onDrop(index: number) {
    if (props.disabled) { dragging.value = undefined; return; }
    if (dragging.value !== undefined && dragging.value !== index
        && !swapGridComponents(design.value, dragging.value, index))
      message.warning('目标位置无法放置，请调整组件尺寸或选择空白区域');
    dragging.value = undefined;
  }

  function startGridDrag(event: DragEvent, index: number) {
    if (props.disabled) return;
    dragging.value = index;
    if (event.currentTarget) {
      const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
      gridDragOffset.value = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    }
    event.dataTransfer?.setData('text/plain', String(index));
  }

  function onGridDrop(event: DragEvent) {
    if (props.disabled) { dragging.value = undefined; return; }
    const index = dragging.value;
    if (index === undefined || !event.currentTarget) return;
    const grid = event.currentTarget as HTMLElement;
    const point = dropPoint(event, grid, gridDragOffset.value);
    const style = (grid.ownerDocument.defaultView || window).getComputedStyle(grid);
    const left = Number.parseFloat(style.paddingLeft) || 0;
    const top = Number.parseFloat(style.paddingTop) || 0;
    const right = Number.parseFloat(style.paddingRight) || 0;
    const columnGap = Number.parseFloat(style.columnGap) || 0;
    const rowGap = Number.parseFloat(style.rowGap) || 0;
    const columnStep = (grid.clientWidth - left - right + columnGap) / 12;
    const x = Math.round((point.x - left) / columnStep);
    const view = grid.ownerDocument.defaultView || window;
    const root = Number.parseFloat(view.getComputedStyle(grid.ownerDocument.documentElement).fontSize) || 16;
    const step = (Number.parseFloat(style.gridAutoRows) || 2.5 * root) + rowGap;
    const tracks = (style.gridTemplateRows || '').split(' ').filter(t => t.endsWith('px')).map(t => Number.parseFloat(t));
    let y = 0;
    let remaining = point.y - top;
    // 自适应行高使用浏览器实际轨道，旧版按行渲染的网格保留原始 y。
    const rows = Array.from(grid.querySelectorAll<HTMLElement>(':scope > [data-grid-y]'));
    if (rows.length) {
      for (const row of rows) {
        y = Number(row.dataset.gridY);
        if (remaining < row.offsetHeight + rowGap / 2) break;
        remaining -= row.offsetHeight + rowGap;
        y += Number(row.dataset.gridSpan);
      }
    } else {
      for (const track of tracks) {
        if (remaining < (track + rowGap) / 2) break;
        remaining -= track + rowGap;
        y++;
      }
      if (y === tracks.length) y += Math.round(remaining / step);
    }
    if (!Number.isFinite(columnStep) || columnStep <= 0 || !moveGridComponent(design.value, index, x, y))
      message.warning('目标位置无法放置，请选择不重叠的网格区域');
    dragging.value = undefined;
  }

  return {
    addContainer,
    removeNode,
    setChartSpacing,
    changeChartSpacing,
    setDefaultSpacing,
    dragging,
    startCanvasDrag,
    onCanvasDrop,
    onDrop,
    startGridDrag,
    onGridDrop,
  };
}
