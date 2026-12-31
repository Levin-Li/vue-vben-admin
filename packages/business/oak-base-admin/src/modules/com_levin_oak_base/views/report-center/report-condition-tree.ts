/** 条件树与旧 groupPath 相互转换，组和叶子均拥有独立取反状态。 */
import type { ReportFormula } from '../../api/report-definition-management-service';
export interface ConditionRow { groupPath?: string; activationPath?: Record<string,ReportFormula> }
export interface ConditionLeaf<T extends ConditionRow = ConditionRow> {
  enabledWhen?: ReportFormula; id: string; kind: 'condition'; not: boolean; row: T;
}
export interface ConditionGroup<T extends ConditionRow = ConditionRow> {
  enabledWhen?: ReportFormula; id: string; kind: 'group'; not: boolean; logic: 'AND' | 'OR'; children: ConditionNode<T>[];
}
export type ConditionNode<T extends ConditionRow = ConditionRow> = ConditionGroup<T> | ConditionLeaf<T>;
let sequence = 0;
const nextId = () => String(++sequence);
export const conditionGroup = <T extends ConditionRow>(children: ConditionNode<T>[] = [], logic: 'AND' | 'OR' = 'AND'): ConditionGroup<T> => ({ id: nextId(), kind: 'group', not: false, logic, children });
export const conditionLeaf = <T extends ConditionRow>(row: T): ConditionLeaf<T> => ({ id: nextId(), kind: 'condition', not: false, row });

// 仅折叠用于编码取反的单子项包装，保留真实的单条件逻辑组。
function decode<T extends ConditionRow>(node: ConditionNode<T>): ConditionNode<T> {
  if (node.kind === 'condition') return node;
  node.children = node.children.map(decode);
  if (node.id.startsWith('N') && node.children.length === 1) {
    const child = node.children[0]!;
    child.not = !child.not;
    return child;
  }
  return node;
}

export function readConditionTree<T extends ConditionRow>(rows: T[], any = false): ConditionGroup<T> {
  const root = conditionGroup<T>([], any ? 'OR' : 'AND');
  let previous: string[] = [];
  const stack: ConditionGroup<T>[] = [root];
  for (const row of rows) {
    const parts = row.groupPath?.split('/').filter(Boolean) ?? [];
    let common = 0;
    while (common < previous.length && common < parts.length && previous[common] === parts[common]) common++;
    stack.length = common + 1;
    for (let index = common; index < parts.length; index++) {
      const segment = parts[index]!;
      const group = conditionGroup<T>([], segment.startsWith('O') ? 'OR' : 'AND');
      group.id = segment;
      group.enabledWhen=row.activationPath?.[segment];
      group.not = segment.startsWith('N');
      stack[index]!.children.push(group);
      stack.push(group);
    }
    const leaf=conditionLeaf(row);
    leaf.enabledWhen=row.activationPath?.leaf;
    stack[parts.length]!.children.push(leaf);
    previous = parts;
  }
  root.children = root.children.map(decode);
  if (root.children.length === 1 && root.children[0]!.kind === 'group') return root.children[0] as ConditionGroup<T>;
  return root;
}

export function writeConditionTree<T extends ConditionRow>(root: ConditionGroup<T>, applyPaths = true): T[] {
  const rows: T[] = [];
  const paths: Array<[T,string]> = [];
  let ordinal = 0;
  const rules=new Map<string,ReportFormula>();
  function visit(node: ConditionNode<T>, path: string[], depth: number) {
    if (depth > 16) throw new Error('条件嵌套过深，请减少层级');
    let next = path;
    if (node.not) next = [...next, `N${++ordinal}`];
    if (node.kind === 'condition') {
      if(applyPaths){
        const active:Record<string,ReportFormula>={};
        for(const id of next)if(rules.has(id))active[id]=rules.get(id)!;
        if(node.enabledWhen)active.leaf=node.enabledWhen;
        if(Object.keys(active).length)node.row.activationPath=active;
        else delete node.row.activationPath;
      }
      paths.push([node.row,next.join('/')]);
      rows.push(node.row);
      return;
    }
    // 空组仅保留在编辑树，不能生成空括号或取反谓词。
    if (!node.children.length) return;
    next = [...next, `${node.logic === 'OR' ? 'O' : 'A'}${++ordinal}`];
    if(node.enabledWhen)rules.set(next.at(-1)!,node.enabledWhen);
    node.children.forEach(child => visit(child, next, depth + 1));
  }
  visit(root, [], 0);
  if (!applyPaths) return rows;
  for(const [row,path] of paths){if(path)row.groupPath=path;else delete row.groupPath;}
  return rows;
}

/** 仅删当前组时原位提升孩子，不继承被删除组的取反状态。 */
export function removeConditionNode<T extends ConditionRow>(root: ConditionGroup<T>, id: string, keepChildren = false): boolean {
  for (let index = 0; index < root.children.length; index++) {
    const node = root.children[index]!;
    if (node.id === id) {
      root.children.splice(index, 1, ...(keepChildren && node.kind === 'group' ? node.children : []));
      return true;
    }
    if (node.kind === 'group' && removeConditionNode(node, id, keepChildren)) return true;
  }
  return false;
}

export function findConditionGroup<T extends ConditionRow>(root: ConditionGroup<T>, id: string): ConditionGroup<T> | undefined {
  if (root.id === id) return root;
  for (const child of root.children) if (child.kind === 'group') {
    const found = findConditionGroup(child, id);
    if (found) return found;
  }
  return undefined;
}

/** 展示别名只由稳定来源/关联角色推导，不作为客户端可提交的执行标识。 */
export function wordInitials(name: string): string {
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/).filter(Boolean);
  const initials = words.map(word => word[0]!.toLowerCase()).join('');
  return /^[a-z]/.test(initials) ? initials : 't';
}
export function uniqueQueryAliases(objects: Array<{ key: string; name: string }>): Record<string, string> {
  const used = new Set<string>();
  return Object.fromEntries(objects.map(object => {
    const base = wordInitials(object.name);
    let alias = base, number = 0;
    while (used.has(alias)) alias = `${base}_${++number}`;
    used.add(alias);
    return [object.key, alias];
  }));
}
