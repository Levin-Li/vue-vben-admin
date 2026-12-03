import { describe, expect, it } from 'vitest';

import { forceOrganizedObjectOrgUpdate } from '../crud-submit-fields';

describe('组织对象编辑强制更新', () => {
  it('保留显式空值及既有字段并避免重复', () => {
    expect(forceOrganizedObjectOrgUpdate({ orgId: null, forceUpdateFields: ['name', 'orgId'] }, true))
      .toEqual({ orgId: null, forceUpdateFields: ['name', 'orgId'] });
  });

  it('条件不满足或组织字段未提交时不添加标记', () => {
    expect(forceOrganizedObjectOrgUpdate({ orgId: null }, false)).toEqual({ orgId: null });
    expect(forceOrganizedObjectOrgUpdate({ name: 'x' }, true)).toEqual({ name: 'x' });
  });
});
