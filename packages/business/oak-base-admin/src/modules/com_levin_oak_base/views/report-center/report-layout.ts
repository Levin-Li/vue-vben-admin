import type { ReportComponent, ReportLayoutNode, ReportPageDesign } from '../../api/report-definition-management-service';

type Container = Extract<ReportLayoutNode, { children: ReportLayoutNode[] }>;

/** 旧网格按行和列投影，仅读取时不改变历史草稿。 */
export function layoutRowsForDesign(design: ReportPageDesign): Container[] {
  if (design.layoutRows) return design.layoutRows as Container[];
  if (design.layout !== 'GRID') return [];
  const groups = new Map<number, ReportComponent[]>();
  for (const component of design.components) {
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
    rows.push({ type: 'HORIZONTAL', id: nextId('row', containers(rows).map((node) => node.id)), children: [item] });
  }
  if (!validateLayoutRows(rows, new Set([...design.components.map((c) => c.id), ...(item.type === 'CHART' ? [item.componentId] : [])]))) return false;
  design.layoutRows = rows;
  return true;
}

export function nextContainerId(design: ReportPageDesign): string {
  return nextId('container', containers(layoutRowsForDesign(design)).map((node) => node.id));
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
  design.layoutRows = rows.filter((row) => row.children.length);
  design.components = design.components.filter((component) => !removed.includes(component.id));
  design.parameters = design.parameters.filter((parameter) => !parameter.owner || !removed.includes(parameter.owner));
  if (design.layoutRows.length === 0) delete design.layoutRows;
  return removed;
}

/** 与后端使用相同的数量、类型、深度和唯一图表引用约束。 */
export function validateLayoutRows(rows: ReportLayoutNode[], componentIds: Set<string>): boolean {
  if (!Array.isArray(rows) || !rows.length || rows.length > 100) return false;
  const ids = new Set<string>(), charts = new Set<string>(); let count = 0;
  const walk = (node: ReportLayoutNode, depth: number): boolean => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return false;
    if (++count > 250 || depth > 6 || (node.weight != null && (!Number.isInteger(node.weight) || node.weight < 1 || node.weight > 12))) return false;
    if (node.type === 'CHART') {
      if (!componentIds.has(node.componentId) || charts.has(node.componentId)) return false;
      charts.add(node.componentId); return true;
    }
    if (!['HORIZONTAL', 'VERTICAL'].includes(node.type) || !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(node.id) || ids.has(node.id) || !Array.isArray(node.children) || node.children.length > 12) return false;
    ids.add(node.id); return node.children.every((child) => walk(child, depth + 1));
  };
  return rows.every((row) => row && row.type === 'HORIZONTAL' && Array.isArray(row.children) && row.children.length > 0 && walk(row, 1)) && charts.size === componentIds.size;
}
