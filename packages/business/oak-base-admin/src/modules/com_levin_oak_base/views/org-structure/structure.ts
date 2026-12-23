type Row = Record<string, any>;

export function memberScope(row: Row) {
  if (row.id && row.tenantId)
    return { orgId: String(row.id), tenantId: String(row.tenantId) };
}

// 授权树可能从中间节点开始，此时不猜测缺失祖先的层级。
export function hierarchyDepths(roots: Row[]) {
  const depths = new Map<string, number>();
  function visit(nodes: Row[], depth: number) {
    for (const node of nodes) {
      const id = String(node.id || node.value || '');
      if (!id || depths.has(id) || (depth === 1 && node.parentId)) continue;
      depths.set(id, depth);
      if (Array.isArray(node.children)) visit(node.children, depth + 1);
    }
  }
  visit(roots, 1);
  return depths;
}

export async function runLimited<T>(
  items: T[],
  run: (item: T) => Promise<void>,
  active: () => boolean,
) {
  let next = 0;
  async function worker() {
    while (active() && next < items.length) await run(items[next++]!);
  }
  await Promise.all(Array.from({ length: Math.min(3, items.length) }, worker));
}

// 仅接受以本组织结尾的完整节点路径，历史数据缺失路径时回退授权树。
export function pathDepth(row: Row) {
  if (typeof row.nodePath !== 'string' || !row.id) return;
  const ids = row.nodePath.split('/').filter(Boolean);
  if (ids.at(-1) !== row.id || new Set(ids).size !== ids.length) return;
  if (row.parentId && ids.at(-2) !== row.parentId) return;
  return ids.length;
}

// 分页接口已经按组织返回独立记录，剔除可能附带的子集合，防止表格再渲染一次子树。
export function flatRows(rows: Row[]) {
  return rows.map((row) => {
    const copy = { ...row };
    delete copy.children;
    return copy;
  });
}

// 使用授权目录的组织和租户配对，独立候选以同一深度提交给现有选择器。
export function parentCandidates(nodes: Row[], tenantId?: string) {
  const results: Row[] = [];
  const seen = new Set<string>();
  function visit(rows: Row[], inherited?: string) {
    for (const row of rows) {
      if (!row.id || seen.has(row.id)) continue;
      seen.add(row.id);
      const owner = row.tenantId || inherited;
      if (owner && (!tenantId || owner === tenantId)) {
        const item = { ...row, tenantId: owner };
        Reflect.deleteProperty(item, 'children');
        results.push(item);
      }
      if (Array.isArray(row.children)) visit(row.children, owner);
    }
  }
  visit(nodes);
  return results;
}
