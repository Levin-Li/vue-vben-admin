import { describe, expect, it } from 'vitest';
import { initializeDataAttrFieldGrants } from '@levin/admin-framework/framework-commons/data-attr-policy';
import { registerOakDataAttrContract } from '../../../api/register-data-attr-contract';
import { userService } from '../../../api/user-service';
import { canInputResetPassword } from '../password-reset-field-access';

describe('重置密码真实字段策略', () => {
  it('缺少凭据组时拒绝，有对应操作的凭据组时允许', async () => {
    registerOakDataAttrContract();
    initializeDataAttrFieldGrants({ version: 1, allowed: [] });
    expect(await canInputResetPassword(userService)).toBe(false);
    initializeDataAttrFieldGrants({
      version: 1,
      allowed: [
        {
          operation: 'com.levin.oak.base:系统数据-用户::重置密码',
          groupKeys: ['com.levin.oak.base.entities.User#用户登录凭据'],
        },
      ],
    });
    expect(await canInputResetPassword(userService)).toBe(true);
  });
});
