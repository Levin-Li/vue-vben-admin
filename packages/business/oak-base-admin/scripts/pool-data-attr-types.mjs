import { createHash } from 'node:crypto';

import { sparseDataAttrPolicy } from './sparse-data-attr-contract.mjs';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const scalarType = createHash('md5').update('java.lang.Object').digest('hex');

/** 对有限图进行分区细化；相同类型和相同可达结构复用，递归引用不展开。 */
export function poolDataAttrPolicies(policies, typeIndex) {
  const records = [];
  const positions = new Map();
  const compactPolicies = new Map();
  const key = (policyId, nodeId) => `${policyId}\0${nodeId}`;
  for (const policy of policies) {
    const compact = sparseDataAttrPolicy(policy);
    compactPolicies.set(policy.id, compact);
    for (const [nodeId, source] of Object.entries(compact.nodes)) {
      const typeId =
        typeIndex[policy.id]?.[nodeId] ||
        (source.kind === 'value' &&
        nodeId.startsWith('__data_attr_unrestricted_value')
          ? scalarType
          : undefined);
      if (!/^[a-f\d]{32}$/.test(typeId || ''))
        throw new Error(`类型引用缺失或无效：${policy.id} ${nodeId}`);
      const shape = structuredClone(source);
      const children = [];
      for (const field of shape.fields || []) {
        children.push(field.nodeId);
        field.nodeId = '';
      }
      for (const name of ['elementNodeId', 'valueNodeId', 'selectorNodeId'])
        if (shape[name]) {
          children.push(shape[name]);
          shape[name] = '';
        }
      positions.set(key(policy.id, nodeId), records.length);
      records.push({
        policyId: policy.id,
        nodeId,
        typeId,
        source,
        children,
        base: JSON.stringify([typeId, shape]),
      });
    }
  }
  for (const record of records)
    for (const child of record.children)
      if (!positions.has(key(record.policyId, child)))
        throw new Error(`类型节点引用缺失：${record.policyId} ${child}`);
  const classify = (signatures) => {
    const ordered = [...new Set(signatures)].toSorted();
    const indices = new Map(
      ordered.map((signature, index) => [signature, index]),
    );
    return {
      colors: signatures.map((signature) => indices.get(signature)),
      count: ordered.length,
    };
  };
  let { colors, count } = classify(records.map((record) => record.base));
  for (let iteration = 0; iteration <= records.length; iteration++) {
    const signatures = records.map((record, index) =>
      JSON.stringify([
        colors[index],
        record.base,
        record.children.map(
          (child) => colors[positions.get(key(record.policyId, child))],
        ),
      ]),
    );
    const next = classify(signatures);
    colors = next.colors;
    if (next.count === count) break;
    if (iteration === records.length) throw new Error('类型图分区未收敛');
    count = next.count;
  }
  const refs = new Map();
  records.forEach((record) => {
    const signature = JSON.stringify([
      record.base,
      record.children.map(
        (child) => colors[positions.get(key(record.policyId, child))],
      ),
    ]);
    refs.set(
      key(record.policyId, record.nodeId),
      `${record.typeId}:${hash(signature)}`,
    );
  });
  const byType = new Map();
  for (const record of records) {
    const reference = refs.get(key(record.policyId, record.nodeId));
    const variantId = reference.slice(33);
    const node = structuredClone(record.source);
    const ref = (id) => refs.get(key(record.policyId, id));
    for (const field of node.fields || []) field.nodeId = ref(field.nodeId);
    for (const name of ['elementNodeId', 'valueNodeId', 'selectorNodeId'])
      if (node[name]) node[name] = ref(node[name]);
    const version = { node, checksum: hash(JSON.stringify(node)) };
    let item = byType.get(record.typeId);
    if (!item) {
      item = { version: 1, typeId: record.typeId, variants: {} };
      byType.set(record.typeId, item);
    }
    if (
      item.variants[variantId] &&
      JSON.stringify(item.variants[variantId]) !== JSON.stringify(version)
    )
      throw new Error(`类型结构摘要冲突：${record.typeId}`);
    item.variants[variantId] = version;
  }
  const packed = new Map();
  for (const policy of policies) {
    const compact = compactPolicies.get(policy.id);
    const ref = (id) => {
      const value = refs.get(key(policy.id, id));
      if (!value) throw new Error(`类型根引用缺失：${policy.id} ${id}`);
      return value;
    };
    delete compact.nodes;
    compact.requestRoots = compact.requestRoots.map((root) => ({
      ...root,
      nodeId: ref(root.nodeId),
    }));
    compact.responseRoot = compact.responseRoot
      ? ref(compact.responseRoot)
      : null;
    compact.viewRoots = {
      request: compact.viewRoots.request.map((id) => ref(id)),
      response: compact.viewRoots.response.map((id) => ref(id)),
    };
    packed.set(policy.id, compact);
  }
  return { packed, byType };
}
