import { describe, expect, it } from 'vitest';
import { userPageCrudConfig } from '../user/config';
import { memberPageCrudConfig as config } from './config';

describe('成员管理字段契约', () => {
  it('独立列表保留角色，新增和编辑只维护成员资料', () => {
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
      contract(
        userPageCrudConfig.fields.map((f) =>
          f.key === 'password' ? { ...f, form: false } : f,
        ),
      ),
    );
    expect(config.singlePageForm?.fields).toEqual([
      'tenantId',
      'orgId',
      'name',
      'type',
      'category',
      'telephone',
      'email',
      'loginName',
    ]);
    expect(
      config.fields.find((field) => field.key === 'password')?.formCreate,
    ).toBe(false);
    expect(config.dataAttrTargets).toBe(userPageCrudConfig.dataAttrTargets);
    expect(config.apiService).toBe(userPageCrudConfig.apiService);
    expect(config.allowDelete).toBe(false);
    expect(config.rowActions).toEqual([]);
  });
});

describe('成员登录标识', () => {
  const hint = '手机号、邮箱、登录名至少填写一项';
  it.each([null, { id: 'member' }])(
    '新增和编辑拒绝三项空白，允许填写一项或多项 %j',
    (record) => {
      const submit = (fields: Record<string, string | undefined>) =>
        config.transformSubmit!(fields, record);
      expect(() =>
        submit({ telephone: ' ', email: '  ', loginName: '' }),
      ).toThrow(hint);
      expect(() => submit({ name: '成员' })).toThrow(hint);
      for (const fields of [
        { loginName: 'staff' },
        { email: 'a@example.com' },
        { telephone: '13800000000' },
        {
          email: 'a@example.com',
          telephone: '13800000000',
          loginName: 'staff',
        },
      ])
        expect(submit(fields)).toEqual(fields);
      expect(submit({ loginName: ' staff ' })).toEqual({ loginName: 'staff' });
      expect(() => submit({ loginName: 'staff', email: 'bad' })).toThrow(
        '邮箱格式错误',
      );
      expect(() => submit({ loginName: 'staff', telephone: 'abc' })).toThrow(
        '手机号格式错误',
      );
    },
  );

  it('三处都提供相同提示，不更改完整版配置', () => {
    for (const key of ['telephone', 'email', 'loginName']) {
      expect(config.fields.find((f) => f.key === key)?.formTooltip).toBe(hint);
      expect(
        userPageCrudConfig.fields.find((f) => f.key === key)?.formTooltip,
      ).toBeUndefined();
    }
  });
});
