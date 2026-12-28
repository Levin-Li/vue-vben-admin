import type { ReportComponent, ReportLayoutNode, ReportPageDesign } from '../../api/report-definition-management-service';

import { pruneQueryInputs } from './report-combinations';
import { autoColumns, validSizing } from './report-responsive';

type Container = Extract<ReportLayoutNode, { children: ReportLayoutNode[] }>;

/** 旧网格按行和列投影，仅读取时不改变历史草稿。 */
export function layoutRowsForDesign(design: ReportPageDesign): Container[] {
  if (design.layoutRows) return design.layoutRows as Container[];
  if (design.layout !== 'GRID') return [];
  const groups = new Map<number, ReportComponent[]>();
  for (const component of design.components) {
    if (component.queryOnly) continue;
    const row = groups.get(component.position.y) || [];
    row.push(component);
    groups.set(component.position.y, row);
  }
  return [...groups.entries()].sort(([a], [b]) => a - b).map(([, items], index) => ({
    id: `row${index + 1}`,
    type: 'HORIZONTAL' as const,
    children: items.toSorted((a, b) => a.position.x - b.position.x).map((item) => ({
      type: 'CHART' as const, componentId: item.id, weight: item.position.width,
    })),
  }));
}

function cloneRows(design: ReportPageDesign): Container[] {
  return JSON.parse(JSON.stringify(layoutRowsForDesign(design))) as Container[];
}
function containers(nodes: ReportLayoutNode[]): Container[] {
  return nodes.flatMap((node) => node.type === 'CHART' ? [] : [node, ...containers(node.children)]);
}
function nextId(prefix: string, ids: Iterable<string>) {
  const used = new Set(ids); let index = 1;
  while (used.has(`${prefix}${index}`)) index += 1;
  return `${prefix}${index}`;
}
function canAdd(rows: Container[], parentId?: string): Container | undefined {
  if (!parentId) return undefined;
  return containers(rows).find((item) => item.id === parentId && item.children.length < 12);
}

/** 确认对话框后才修改设计；取消时调用方无需回滚。 */
export function appendLayoutItem(design: ReportPageDesign, item: ReportLayoutNode, parentId?: string): boolean {
  if (design.layout !== 'GRID') return false;
  const rows = cloneRows(design);
  if (parentId) {
    const parent = canAdd(rows, parentId);
    if (!parent) return false;
    parent.children.push(item);
  } else {
    if (rows.length >= 100) return false;
    // 直接添加布局时，该布局本身就是顶层节点，不再额外套一层容器。
    rows.push(item.type === 'CHART'
      ? { ...autoColumns, type: 'HORIZONTAL', id: nextId('row', containers(rows).map((node) => node.id)), children: [item] }
      : item);
  }
  if (!validateLayoutRows(rows, new Set([...design.components.filter(c=>!c.queryOnly).map((c) => c.id), ...(item.type === 'CHART' ? [item.componentId] : [])]))) return false;
  design.layoutRows = rows;
  return true;
}

export function nextContainerId(design: ReportPageDesign): string {
  return nextId('container', containers(layoutRowsForDesign(design)).map((node) => node.id));
}

/** 切换布局方向时保留原有图表、子布局及顺序。 */
export function setLayoutDirection(design: ReportPageDesign, id: string, direction: 'HORIZONTAL' | 'VERTICAL'): boolean {
  const rows = cloneRows(design);
  const target = containers(rows).find((item) => item.id === id);
  if (!target) return false;
  target.type = direction;
  if (!validateLayoutRows(rows, new Set(design.components.filter(c=>!c.queryOnly).map((item) => item.id)))) return false;
  design.layoutRows = rows;
  return true;
}

export function setLayoutPadding(design: ReportPageDesign, id: string, side: 'top' | 'right' | 'bottom' | 'left', value: number): boolean {
  if (!Number.isInteger(value) || value < 0 || value > 64) return false;
  const rows = cloneRows(design);
  const target = containers(rows).find((item) => item.id === id);
  if (!target) return false;
  target.padding = { top: 0, right: 0, bottom: 0, left: 0, ...design.styleDefaults?.layout?.padding, ...target.padding, [side]: value };
  if (!validateLayoutRows(rows, new Set(design.components.filter(c=>!c.queryOnly).map((item) => item.id)))) return false;
  design.layoutRows = rows;
  return true;
}

export function setLayoutRadius(design: ReportPageDesign, id: string, value: number): boolean {
  if (!Number.isInteger(value) || value < 0 || value > 64) return false;
  const rows = cloneRows(design);
  const target = containers(rows).find((item) => item.id === id);
  if (!target) return false;
  target.radius = value;
  if (!validateLayoutRows(rows, new Set(design.components.filter(c=>!c.queryOnly).map((item) => item.id)))) return false;
  design.layoutRows = rows;
  return true;
}

/** 删除容器时同时移除其中图表；删除最后一个子项时移除空行。 */
export function removeLayoutItem(design: ReportPageDesign, target: ReportLayoutNode): string[] {
  const rows = cloneRows(design); const removed: string[] = [];
  const collect = (node: ReportLayoutNode) => { if (node.type === 'CHART') removed.push(node.componentId); else node.children.forEach(collect); };
  const same = (a: ReportLayoutNode, b: ReportLayoutNode) => a.type === 'CHART' && b.type === 'CHART'
    ? a.componentId === b.componentId : a.type !== 'CHART' && b.type !== 'CHART' && a.id === b.id;
  const visit = (nodes: ReportLayoutNode[]): boolean => {
    const index = nodes.findIndex((node) => same(node, target));
    if (index >= 0) { collect(nodes[index]!); nodes.splice(index, 1); return true; }
    return nodes.some((node) => node.type !== 'CHART' && visit(node.children));
  };
  if (!visit(rows)) return [];
  // 空布局可以承载标题或背景，删除其他项目时不得顺带丢弃。
  design.layoutRows = rows;
  design.components = design.components.filter((component) => !removed.includes(component.id));
  for (const source of design.components) {
    if (source.interactions) source.interactions = source.interactions.filter(action => !removed.includes(action.target));
  }
  if(design.dashboard) {
    for (const tab of design.dashboard.tabs) tab.componentIds=tab.componentIds.filter(id=>!removed.includes(id));
    design.dashboard.tabs=design.dashboard.tabs.filter(tab=>tab.componentIds.length);
    if(design.dashboard.tabs.length<2)design.dashboard.rotateSeconds=0;
  }
  design.parameters = design.parameters.filter((parameter) => !parameter.owner || !removed.includes(parameter.owner));
  if (design.layoutRows.length === 0) delete design.layoutRows;
  pruneQueryInputs(design);
  return removed;
}

/** 对齐值转换成受限的 Flex 样式，未配置时沿用原排列。 */
export function layoutAlignment(node: Extract<ReportLayoutNode, { children: ReportLayoutNode[] }>) {
  const css = (value?: 'START' | 'CENTER' | 'END') => value === 'START' ? 'flex-start' : value === 'CENTER' ? 'center' : value === 'END' ? 'flex-end' : undefined;
  return node.type === 'HORIZONTAL'
    ? { justifyContent: css(node.horizontalAlign), alignItems: css(node.verticalAlign) }
    : { justifyContent: css(node.verticalAlign), alignItems: css(node.horizontalAlign) };
}

/** 只在子树中没有图表时显示布局标题。 */
export function layoutHasChart(node: ReportLayoutNode): boolean {
  return node.type === 'CHART' || node.children.some(layoutHasChart);
}

/** 与后端使用相同的数量、类型、深度和唯一图表引用约束。 */
export function validateLayoutRows(rows: ReportLayoutNode[], componentIds: Set<string>): boolean {
  if (!Array.isArray(rows) || !rows.length || rows.length > 100) return false;
  const ids = new Set<string>(), charts = new Set<string>(); let count = 0;
  const walk = (node: ReportLayoutNode, depth: number): boolean => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return false;
    if (!validSizing(node)) return false;
    if (++count > 250 || depth > 6 || (node.weight != null && (!Number.isInteger(node.weight) || node.weight < 1 || node.weight > 12))) return false;
    if (node.type === 'CHART') {
      if (!componentIds.has(node.componentId) || charts.has(node.componentId)) return false;
      charts.add(node.componentId); return true;
    }
    if (!['HORIZONTAL', 'VERTICAL'].includes(node.type) || !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(node.id) || ids.has(node.id) || !Array.isArray(node.children) || node.children.length > 12) return false;
    if (node.gap != null && (!Number.isInteger(node.gap) || node.gap < 0 || node.gap > 256)) return false;
    if ([node.horizontalAlign, node.verticalAlign].some((value) => value != null && !['START', 'CENTER', 'END'].includes(value))) return false;
    if (node.title != null && (!node.title.trim() || node.title.length > 128 || /[\x00-\x1f\x7f]/.test(node.title))) return false;
    if (node.radius != null && (!Number.isInteger(node.radius) || node.radius < 0 || node.radius > 64)) return false;
    if ([node.width, node.height].some((value) => value != null && (!Number.isInteger(value) || value < 1 || value > 10000))) return false;
    if (node.padding && (Object.keys(node.padding).some((key) => !['top', 'right', 'bottom', 'left'].includes(key)) || ['top', 'right', 'bottom', 'left'].some((key) => !Number.isInteger(node.padding![key as keyof typeof node.padding]) || node.padding![key as keyof typeof node.padding] < 0 || node.padding![key as keyof typeof node.padding] > 64))) return false;
    ids.add(node.id); return node.children.every((child) => walk(child, depth + 1));
  };
  return rows.every((row) => row && row.type !== 'CHART' && Array.isArray(row.children) && walk(row, 1)) && charts.size === componentIds.size;
}
