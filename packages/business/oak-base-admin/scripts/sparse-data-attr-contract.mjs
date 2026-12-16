// 对单个策略做保守可达性分析；完整原始契约仍保留供旧宿主使用。
function snake(name) {
  let result = '';
  let previousUpper = false;
  // 与运行时还原器一致，按 UTF-16 编码单元处理。
  // eslint-disable-next-line unicorn/prefer-spread
  for (const [i, char] of name.split('').entries()) {
    if (i === 0 && char === '_') continue;
    const lower = char.toLowerCase();
    const upper = char !== lower;
    if (upper && !previousUpper && result && !result.endsWith('_'))
      result += '_';
    result += lower;
    previousUpper = upper;
  }
  return result;
}
export function sparseDataAttrPolicy(source) {
  const result = structuredClone(source);
  const nodes = result.nodes || {};
  const relevant = new Set();
  for (const [id, node] of Object.entries(nodes)) {
    if (
      node.selectorNodeId ||
      (node.fields || []).some((field) => field.groupIds?.length)
    )
      relevant.add(id);
  }
  // 有向图可包含环，迭代至不动点以保留所有通向受控节点的路径。
  let changed = true;
  while (changed) {
    changed = false;
    for (const [id, node] of Object.entries(nodes)) {
      if (relevant.has(id)) continue;
      const refs = [
        node.elementNodeId,
        node.valueNodeId,
        node.selectorNodeId,
        ...(node.fields || []).map((field) => field.nodeId),
      ];
      if (refs.some((ref) => relevant.has(ref))) {
        relevant.add(id);
        changed = true;
      }
    }
  }
  let scalarId = '__data_attr_unrestricted_value';
  while (Object.hasOwn(nodes, scalarId)) scalarId += '_';
  let usesScalar = false;
  for (const node of Object.values(nodes)) {
    if (!node.fields) continue;
    const keep = new Set();
    const names = (field) =>
      [field.name, field.wireName, ...(field.aliases || [])].filter(Boolean);
    for (const field of node.fields) {
      if (
        field.name === 'containsNameOrIdList' ||
        field.groupIds?.length ||
        relevant.has(field.nodeId) ||
        ['forceUpdateFields', 'orderBy', 'selectColumns'].includes(
          field.name,
        ) ||
        names(field).some((name) => /[.[\]]/.test(name))
      )
        keep.add(field);
    }
    // 同名、别名和大小写折叠可能同时命中多个属性；保留碰撞项，避免改变匹配语义。
    let again = true;
    while (again) {
      again = false;
      const folds = (name) => [
        name.toLowerCase(),
        name.toLocaleLowerCase(node.locale || 'en'),
      ];
      const used = new Set(
        [...keep]
          .flatMap((field) => names(field))
          .flatMap((name) => folds(name)),
      );
      for (const field of node.fields)
        if (
          !keep.has(field) &&
          names(field).some((name) =>
            folds(name).some((fold) => used.has(fold)),
          )
        ) {
          keep.add(field);
          again = true;
        }
    }
    node.fields = node.fields.filter((field) => keep.has(field));
    const useSnake =
      node.fields.some((field) => field.name !== field.wireName) &&
      node.fields.every((field) => snake(field.name) === field.wireName);
    node.wireNameRule = useSnake ? 'snake' : 'identity';
    for (const field of node.fields) {
      // 字段组只限制本字段；内部没有独立限制时不携带对象或集合结构。
      if (
        field.name !== 'containsNameOrIdList' &&
        field.groupIds?.length &&
        !relevant.has(field.nodeId)
      ) {
        field.nodeId = scalarId;
        usesScalar = true;
      }
      if (field.wireName === (useSnake ? snake(field.name) : field.name))
        delete field.wireName;
      if (!field.aliases?.length) delete field.aliases;
      if (!field.groupIds?.length) delete field.groupIds;
      if (field.caseInsensitive === null || field.caseInsensitive === undefined)
        delete field.caseInsensitive;
    }
  }
  if (usesScalar) nodes[scalarId] = { kind: 'value' };
  // 从所有正式根及选择器出发，安全移除删除字段后不可再访问的节点。
  const roots = [
    result.responseRoot,
    ...(result.requestRoots || []).map((root) => root.nodeId),
    ...(result.viewRoots?.request || []),
    ...(result.viewRoots?.response || []),
  ].filter(Boolean);
  const reachable = new Set();
  const pending = [...roots];
  while (pending.length > 0) {
    const id = pending.pop();
    if (reachable.has(id)) continue;
    const node = nodes[id];
    if (!node) throw new Error(`字段契约节点缺失：${id}`);
    reachable.add(id);
    pending.push(
      ...[
        node.elementNodeId,
        node.valueNodeId,
        node.selectorNodeId,
        ...(node.fields || []).map((field) => field.nodeId),
      ].filter(Boolean),
    );
  }
  for (const id of Object.keys(nodes))
    if (!reachable.has(id)) Reflect.deleteProperty(nodes, id);
  return result;
}
