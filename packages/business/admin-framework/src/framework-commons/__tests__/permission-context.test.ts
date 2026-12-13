import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  initializeDataAttrFieldGrants,
  registerDataAttrStaticContract,
  suspendDataAttrPolicies,
} from '../data-attr-policy';
import { initializeFieldValueGrants } from '../shared/crud-field-value-scope';
import { usePermission } from '../permission';
import { ResAuthorize } from '../api-authorize';

const stores = vi.hoisted(() => ({
  access: { accessToken: 'a', accessCodes: [] as string[] },
  user: { userInfo: { roles: ['R_READER'], id: 'u' } },
}));
vi.mock('@vben/runtime/stores', () => ({
  useAccessStore: () => stores.access,
  useUserStore: () => stores.user,
}));

const read = 'example:orders::read';
const edit = 'example:orders::edit';
function grant(operation: string) {
  initializeDataAttrFieldGrants({
    version: 1,
    allowed: [{ operation, groupKeys: ['price'] }],
  });
  initializeFieldValueGrants({
    version: 1,
    allowed: [
      {
        operation: edit,
        entityClass: 'Order',
        state: 'unrestricted',
        fields: ['kind', 'tier'].map((attribute) => ({
          attribute,
          sourceKind: 'enum',
          sourceKey: attribute,
        })),
        branches: [],
      },
    ],
  });
}
beforeEach(() => {
  stores.access.accessToken = 'a';
  stores.access.accessCodes = [read, edit];
  registerDataAttrStaticContract({
    version: 1,
    policies: [read, edit].map((operation) => ({
      operation,
      id: operation,
      restricted: true,
      methods: ['POST'],
      pathPatterns: ['/' + operation.split('::')[1]],
      groups: [{ id: 'price', name: '价格', authorizable: true }],
      valueFields: ['kind', 'tier'].map((attribute) => ({
        attribute,
        entityClass: 'Order',
        location: 'body' as const,
        mapped: true,
        modelPath: [attribute],
        wirePath: [attribute],
        sourceKey: attribute,
        sourceKind: 'enum' as const,
        parameterIndex: 0,
      })),
      requestRoots: [
        { nodeId: 'row', location: 'body' as const, parameterIndex: 0 },
      ],
      responseRoot: 'row',
      viewRoots: { request: ['row'], response: ['row'] },
      nodes: {
        row: {
          kind: 'object' as const,
          fields: [
            {
              name: 'price',
              wireName: 'salePrice',
              nodeId: 'value',
              groupIds: ['price'],
            },
            { name: 'tier', wireName: 'tier', nodeId: 'value', groupIds: [] },
            { name: 'kind', wireName: 'kind', nodeId: 'value', groupIds: [] },
          ],
        },
        value: { kind: 'value' as const },
      },
    })),
  });
  grant(read);
});

describe('统一权限入口', () => {
  it('方法入口只接受明确操作，已登录和空声明都不代表分配许可', async () => {
    class Orders {
      @ResAuthorize({domain: 'example', type: 'orders', action: 'edit'})
      edit() {}
      @ResAuthorize({onlyRequireAuthenticated: true})
      loginOnly() {}
      empty() {}
    }
    const permission = usePermission();
    const service = new Orders();
    expect(permission.canCall(service, 'edit')).toBe(true);
    for (const name of ['empty', 'loginOnly', 'unknown']) {
      expect(permission.canCall(service, name)).toBe(false);
      await expect(permission.forMethod(service, name)).rejects.toThrow();
    }
    grant(edit);
    const handle = await permission.forMethod(service, 'edit', {method: 'POST', path: '/edit'});
    expect(handle.canWriteField('price')).toBe(true);
    stores.access.accessCodes = [];
    expect(handle.canWriteField('price')).toBe(false);
    expect(permission.canCall(service, 'edit')).toBe(false);
  });

  it('独立判断操作、角色及同模型不同操作的字段，权限刷新后旧句柄失效', async () => {
    const permission = usePermission();
    expect(permission.can(read)).toBe(true);
    expect(permission.can('')).toBe(false);
    expect(permission.hasRole('R_READER')).toBe(true);
    expect(permission.hasRole('READER')).toBe(false);
    const handle = await permission.forOperation(read);
    expect(handle.canReadField('salePrice')).toBe(true);
    expect(handle.canReadField('missing')).toBe(false);
    expect(await permission.canWriteField(edit, 'price')).toBe(false);
    grant(edit);
    expect(handle.canReadField('price')).toBe(false);
    expect(await permission.canReadField(read, 'price')).toBe(false);
    expect(await permission.canWriteField(edit, 'price')).toBe(true);
    expect(await permission.getAllowedValues(edit, 'price')).toBeUndefined();
    stores.access.accessCodes = [read];
    expect(await permission.canWriteField(edit, 'price')).toBe(false);
    expect(await permission.getAllowedValues(edit, 'price')).toEqual(new Set());
  });

  it('不同操作独立核对值范围，组合字段必须来自同一个分支', async () => {
    initializeFieldValueGrants({
      version: 1,
      allowed: [
        {
          operation: edit,
          entityClass: 'Order',
          state: 'limited',
          fields: ['kind', 'tier'].map((attribute) => ({
            attribute,
            sourceKind: 'enum',
            sourceKey: attribute,
          })),
          branches: [
            { kind: ['A'], tier: ['VIP'] },
            { kind: ['B'], tier: ['BASIC'] },
          ],
        },
      ],
    });
    const permission = usePermission();
    expect(
      await permission.getAllowedValues(edit, 'kind', { tier: 'VIP' }),
    ).toEqual(new Set(['A']));
    expect(
      await permission.getAllowedValues(edit, 'kind', { tier: 'BASIC' }),
    ).toEqual(new Set(['B']));
    await expect(permission.getAllowedValues(read, 'kind')).rejects.toThrow(
      '字段值授权缺失',
    );
  });

  it('拒绝错配目标、未就绪会话和旧身份迟到的结果', async () => {
    const permission = usePermission();
    await expect(
      permission.forOperation(edit, { method: 'POST', path: '/read' }),
    ).rejects.toThrow();
    const pending = permission.forOperation(read);
    stores.access.accessToken = 'b';
    await expect(pending).rejects.toThrow();
    stores.access.accessToken = '';
    expect(permission.hasRole('R_READER')).toBe(false);
    expect(permission.can(read)).toBe(false);
    suspendDataAttrPolicies();
    expect(await permission.canReadField(read, 'price')).toBe(false);
  });
});
