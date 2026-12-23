import { describe, expect, it } from 'vitest';
import { userPageCrudConfig } from '../user/config';
import { memberPageCrudConfig as config } from './config';

describe('成员管理字段契约', () => {
  it('独立列表只展示成员列，表单和详情保留用户权限字段', () => {
    expect(config.fields.filter((f) => f.table).map((f) => f.key)).toEqual([
      '__tenant',
      'name',
      'loginName',
      'roleList',
      'orgName',
      'lastLoginTime',
      'enable',
    ]);
    const contract = (fields: typeof config.fields) =>
      fields
        .map((f) => [f.key, f.form, f.detail, f.visibleForPlatformUser])
        .sort();
    expect(contract(config.fields)).toEqual(
      contract(userPageCrudConfig.fields),
    );
    expect(config.dataAttrTargets).toBe(userPageCrudConfig.dataAttrTargets);
    expect(config.apiService).toBe(userPageCrudConfig.apiService);
    expect(config.allowDelete).toBe(false);
    expect(config.rowActions).toEqual([]);
  });
});
