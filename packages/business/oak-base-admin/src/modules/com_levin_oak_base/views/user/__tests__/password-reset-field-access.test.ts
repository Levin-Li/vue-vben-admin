import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  enabled: vi.fn(),
  load: vi.fn(),
  allowed: vi.fn(),
  permissions: vi.fn(),
}));
vi.mock('@levin/admin-framework/framework-commons/data-attr-policy', () => ({
  isDataAttrPolicyEnabled: mocks.enabled,
  loadDataAttrPolicy: mocks.load,
  fieldAllowed: mocks.allowed,
}));
vi.mock(
  '@levin/admin-framework/framework-commons/shared/crud-permissions',
  () => ({
    buildApiMethodPermissions: mocks.permissions,
  }),
);
import { canInputResetPassword } from '../password-reset-field-access';

const service = { buildRequestPath: (path: string) => `/api/User/${path}` };
const policy = () => ({
  operation: 'domain:type::重置密码',
  restricted: true,
  viewRoots: { request: ['root'], response: [] },
  nodes: {
    root: {
      kind: 'object',
      fields: [
        {
          name: 'newPassword',
          groupIds: ['com.levin.oak.base.entities.User#用户登录凭据'],
        },
      ],
    },
  },
});

describe('重置密码字段许可', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.enabled.mockReturnValue(true);
    mocks.permissions.mockReturnValue(['domain:type::重置密码']);
    mocks.allowed.mockReturnValue(true);
    mocks.load.mockResolvedValue(policy());
  });
  it('仅在实际重置接口契约和字段授权均成立时允许', async () => {
    expect(await canInputResetPassword(service)).toBe(true);
    expect(mocks.load).toHaveBeenCalledWith('PUT', '/api/User/resetPassword');
    mocks.allowed.mockReturnValue(false);
    expect(await canInputResetPassword(service)).toBe(false);
  });
  it('契约缺失、无字段组或操作不一致均拒绝', async () => {
    mocks.load.mockResolvedValue({ ...policy(), restricted: false });
    expect(await canInputResetPassword(service)).toBe(false);
    mocks.load.mockResolvedValue({ ...policy(), operation: 'wrong' });
    expect(await canInputResetPassword(service)).toBe(false);
    mocks.load.mockResolvedValue({
      ...policy(),
      nodes: { root: { kind: 'object', fields: [] } },
    });
    expect(await canInputResetPassword(service)).toBe(false);
  });
  it('策略错误不放行，未启用策略时保持原交互', async () => {
    mocks.load.mockRejectedValue(new Error('策略不可用'));
    await expect(canInputResetPassword(service)).rejects.toThrow('策略不可用');
    mocks.enabled.mockReturnValue(false);
    expect(await canInputResetPassword(service)).toBe(true);
  });
});
