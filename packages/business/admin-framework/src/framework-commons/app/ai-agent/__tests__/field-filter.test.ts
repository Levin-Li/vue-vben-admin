import { afterEach, expect, it } from 'vitest';
import {
  initializeAgentSensitiveFields,
  isSensitiveField,
} from '../../../shared/agent-field-policy';
import { publicField, schemaFields } from '../crud/fields';

afterEach(() => initializeAgentSensitiveFields());
it('名称和标识独立匹配，不能按包含关系或后缀误伤分类', () => {
  for (const id of [
    'category',
    'accountCategory',
    'credentialType',
    'bankAccountStatus',
    'tokenExpireTime',
    'passwordUpdateTime',
    '账号类别',
    '授权码类型',
    '密码错误次数',
    '银行卡绑定数量',
    '证件类型',
    '银行名称',
    '银行',
    'account',
    'code',
    'key',
  ])
    expect(isSensitiveField(id), id).toBe(false);
  for (const name of [
    '凭据',
    '密码',
    '用户登录密码',
    '访问令牌',
    '身份证号码',
    '验证码',
    '商户银行账户号',
    '指纹特征',
    'api-Key',
    'ACCESS_token',
    'private key',
    'paymentSecretKey',
    'passwordHash',
    'mobilePhone',
    'otp',
    'sessionCookie',
  ]) {
    expect(isSensitiveField(name, '类别'), name).toBe(true);
    expect(isSensitiveField('label', name), name).toBe(true);
  }
  expect(publicField({ key: 'category', label: '账号类别' })).toBe(true);
  expect(
    publicField({ key: 'statusLabel', label: '普通值', type: 'password' }),
  ).toBe(false);
  expect(
    publicField({
      key: 'loginName',
      label: '私有内容',
      encrypted: true,
    } as any),
  ).toBe(false);
});
it('只接受末尾单星号前缀和精确规则，更新不跨身份叠加', () => {
  initializeAgentSensitiveFields([
    '内部*',
    'cost_center',
    '特定',
    'Vendor KEY*',
    '*',
    '*尾部',
    '含*混',
    'bad**',
    '.*',
    '__*',
  ]);
  for (const name of [
    '内部',
    '内部编号',
    'costCenter',
    '特定',
    'vendor_key_id',
    'Vendor-Key',
  ])
    expect(isSensitiveField(name), name).toBe(true);
  for (const name of [
    '含内部',
    '前尾部',
    '尾部',
    '含混',
    'costCenterType',
    '特定类型',
    '普通',
    'bad',
  ])
    expect(isSensitiveField(name), name).toBe(false);
  expect(publicField({ key: 'example', label: '内部信息' })).toBe(false);
  initializeAgentSensitiveFields();
  expect(isSensitiveField('内部编号')).toBe(false);
  expect(isSensitiveField('api_key')).toBe(true);
});

it('系统规则刷新后原页面旧引用不能继续派发', async () => {
  const { operationSession, registerOperationSurface } =
    await import('../../../shared/page-operations');
  let writes = 0;
  const off = registerOperationSurface(() => ({
    title: '实验台',
    path: '/demo',
    revision: '1',
    actions: [
      {
        key: 'secret',
        label: '常规标签',
        kind: '输入',
        run: () => {
          writes++;
        },
      },
      {
        key: 'internalRef',
        label: '内部编号',
        kind: '输入',
        readOnly: true,
        run: () => {
          writes++;
        },
      },
    ],
  }));
  try {
    const session = operationSession(
      () => ({ path: '/demo', captureSessionGuard: () => async () => {} }),
      async () => true,
    );
    const actions = session.inspect().actions;
    expect(actions.map((a) => a.label)).toEqual(['内部编号']);
    const old = actions[0]!.id;
    initializeAgentSensitiveFields(['内部*']);
    await expect(session.execute(old, 'sample')).rejects.toThrow();
    expect(session.inspect().actions).toHaveLength(0);
    expect(writes).toBe(0);
  } finally {
    off();
  }
});

it('结构化属性在转为普通控件之前保留原始安全标记', () => {
  const fields = schemaFields({
    properties: {
      category: { type: 'string', title: '账号类别' },
      data: { type: 'string', encrypted: true },
      detail: { type: 'string', sensitive: true },
      serial: { type: 'string', masked: true },
      remark: { type: 'string', 'x-sensitive': true },
    },
  });
  expect(fields.map((f) => f.key)).toEqual(['category']);
});
