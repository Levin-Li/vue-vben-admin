import { describe, expect, it, vi } from 'vitest';
import {
  roleAuthorizationFields,
  userAuthorizationFields,
  useProfileAuthorizationEdit,
} from './profile-authorization-edit';

const config = {
  title: '测试',
  apiBase: '/User',
  fields: [
    { key: 'name', label: '名称' },
    { key: 'roleList', label: '角色' },
    { key: 'confidentialLevel', label: '机密等级' },
  ],
};
describe('用户和角色普通资料编辑', () => {
  it('覆盖不足时普通字段可编辑，授权字段只读且省略提交', async () => {
    const current = { id: 'u', name: '当前', roleList: ['R_HIGH'] };
    const api = {
      retrieve: vi.fn().mockResolvedValue(current),
      canEditAuthorization: vi.fn().mockResolvedValue(false),
    };
    const access = useProfileAuthorizationEdit(api, userAuthorizationFields);
    expect(await access.loadEditRecord({ id: 'u', name: '列表旧值' })).toBe(
      current,
    );
    const page = access.decorate(config);
    expect(page.fields[0]?.disabledOnEdit).toBeUndefined();
    expect(page.fields[1]).toMatchObject({
      disabledOnEdit: true,
      omitOnEdit: true,
    });
    expect(page.fields[2]?.help).toContain('只读');
    expect(api.canEditAuthorization).toHaveBeenCalledWith({ id: 'u' });
  });
  it('角色名称备注保持可编辑，授权约束和状态属于受限字段', () => {
    const api = { retrieve: vi.fn(), canEditAuthorization: vi.fn() };
    const access = useProfileAuthorizationEdit(api, roleAuthorizationFields);
    const page = access.decorate({
      title: '角色',
      apiBase: '/Role',
      fields: [
        { key: 'name', label: '名称' },
        { key: 'remark', label: '备注' },
        { key: 'permissionList', label: '权限' },
        { key: 'assignPreCondition', label: '约束' },
        { key: 'enable', label: '启用' },
      ],
    });
    expect(page.fields.slice(0, 2).every((f) => !f.omitOnEdit)).toBe(true);
    expect(
      page.fields.slice(2).every((f) => f.disabledOnEdit && f.omitOnEdit),
    ).toBe(true);
  });
  it('覆盖完整保留原字段规则，每次打开重新检查且异常不解锁', async () => {
    const api = {
      retrieve: vi.fn().mockResolvedValue({ id: 'u' }),
      canEditAuthorization: vi.fn().mockResolvedValue(true),
    };
    const access = useProfileAuthorizationEdit(api, userAuthorizationFields);
    await access.loadEditRecord({ id: 'u' });
    expect(access.decorate(config).fields[1]?.omitOnEdit).toBeUndefined();
    api.canEditAuthorization.mockRejectedValueOnce(new Error('资格撤销'));
    await expect(access.loadEditRecord({ id: 'u' })).rejects.toThrow(
      '资格撤销',
    );
    expect(access.authorizationAllowed.value).toBe(false);
    expect(access.decorate(config).fields[1]?.omitOnEdit).toBe(true);
  });
  it('目标错配或模糊真值不能放开授权', async () => {
    const api = {
      retrieve: vi.fn().mockResolvedValue({ id: 'u' }),
      canEditAuthorization: vi.fn().mockResolvedValue('true'),
    };
    const access = useProfileAuthorizationEdit(api, userAuthorizationFields);
    await access.loadEditRecord({ id: 'u' });
    expect(access.authorizationAllowed.value).toBe(false);
    await expect(access.loadEditRecord({ id: 'other' })).rejects.toThrow(
      '编辑目标已变化',
    );
  });
});
