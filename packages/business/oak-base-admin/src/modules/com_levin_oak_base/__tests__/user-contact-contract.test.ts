import { describe, expect, it } from 'vitest';
import contract from '../api/data-attr-contract.json';

const owner = 'com.levin.oak.base.entities.User#';

describe('用户联系方式字段契约', () => {
  it.each(['create', 'update', 'list', 'retrieve'])(
    '%s 中登录名和联系方式分别受控',
    (action) => {
      const policy = contract.policies.find((entry) =>
        entry.pathPatterns.some((path) => path.endsWith(`/User/${action}`)),
      );
      expect(policy).toBeDefined();
      const fields = Object.values(policy!.nodes || {}).flatMap(
        (node: any) => node.fields || [],
      );
      for (const [name, group] of [
        ['loginName', '用户登录标识'],
        ['telephone', '用户联系方式'],
        ['email', '用户联系方式'],
      ]) {
        expect(
          fields.some(
            (field: any) =>
              field.name === name && field.groupIds?.includes(owner + group),
          ),
        ).toBe(true);
      }
    },
  );
  it('管理重置密码的写入字段属于凭据组', () => {
    const policy = contract.policies.find((entry) =>
      entry.pathPatterns.some((path) => path.endsWith('/User/resetPassword')),
    );
    expect(policy).toBeDefined();
    const fields = Object.values(policy!.nodes || {}).flatMap(
      (node: any) => node.fields || [],
    );
    expect(
      fields.some(
        (field: any) =>
          field.name === 'newPassword' &&
          field.groupIds?.includes(owner + '用户登录凭据'),
      ),
    ).toBe(true);
  });
});
