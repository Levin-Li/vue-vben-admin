import assert from 'node:assert/strict';

import { it } from 'vitest';

import { poolDataAttrPolicies } from './pool-data-attr-types.mjs';

const type = 'a'.repeat(32);
const scalar = 'b'.repeat(32);
function policy(id, root, value, group = 'private') {
  return {
    id,
    restricted: true,
    groups: [],
    requestRoots: [],
    responseRoot: root,
    viewRoots: { request: [], response: [root] },
    nodes: {
      [root]: {
        kind: 'object',
        fields: [
          {
            name: 'children',
            wireName: 'children',
            nodeId: root,
            groupIds: [],
          },
          {
            name: 'secret',
            wireName: 'secret',
            nodeId: value,
            groupIds: [group],
          },
        ],
      },
      [value]: { kind: 'value' },
    },
  };
}
it('同类型同结构跨接口复用，递归引用有限，权限差异独立', () => {
  const a = policy('a', 'n0', 'n1');
  const b = policy('b', 'n9', 'n3');
  const c = policy('c', 'n2', 'n4', 'other');
  const types = {
    a: { n0: type, n1: scalar },
    b: { n9: type, n3: scalar },
    c: { n2: type, n4: scalar },
  };
  const result = poolDataAttrPolicies([a, b, c], types);
  const first = result.packed.get('a').responseRoot;
  assert.equal(result.packed.get('b').responseRoot, first);
  assert.notEqual(result.packed.get('c').responseRoot, first);
  assert.equal('nodes' in result.packed.get('a'), false);
  const node = result.byType.get(type).variants[first.slice(33)].node;
  assert.equal(
    node.fields.find((field) => field.name === 'children').nodeId,
    first,
  );
  const reordered = poolDataAttrPolicies([c, b, a], types);
  assert.equal(reordered.packed.get('a').responseRoot, first);
});
