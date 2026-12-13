import { expect, it } from 'vitest';
import { roleSources } from '../role-sources';

it('同码优先当前租户，并区分空授权和不可见记录', () => {
  const records = [
    { code: 'a', tenantId: 'mine', permissionList: ['mine'] },
    { code: 'a', tenantId: null, permissionList: ['public'] },
    { code: 'b', tenantId: null, permissionList: [] },
    { code: 'c', tenantId: 'other', permissionList: ['other'] },
  ];
  expect(roleSources(['a', 'b', 'c'], 'mine', records).map(r => r.permissions))
    .toEqual([['mine'], [], undefined]);
  expect(roleSources(['a'], null, records)[0]?.permissions).toEqual(['public']);
  expect(roleSources(['a'], undefined, records)[0]?.permissions).toBeUndefined();
});
