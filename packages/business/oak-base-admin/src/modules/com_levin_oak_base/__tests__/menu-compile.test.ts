import { expect, it } from 'vitest';
import index from '../generated-operation-triggers.json';
import {
  oakBaseAdminBackendRouteMappings as mappings,
  resolveScannedPermission,
} from '../backend-route-mappings';
import audit from '../../../../../../../scripts/menu-permission-report.json';
import inventory from '../../../../../../../scripts/admin-page-inventory.json';

it('编译清单与真实菜单、服务注解及后端契约一致', () => {
  const errors: string[] = [];
  for (const route of inventory.routes.filter(
    (r) => r.classification === 'shared-crud',
  )) {
    const key = 'modules/com_levin_oak_base/' + route.view.replace(/^\.\//, '');
    const row = audit[key as keyof typeof audit];
    if (
      row &&
      !('basic' in row.dependencies) &&
      !(row.authenticatedOnly as string[]).some((ref) => ref.endsWith('/list'))
    )
      errors.push(key + ' 缺少可核对的列表声明');
    if (!(key in audit) || !mappings.some((m) => m.sourceFilePath === key))
      errors.push(key + ' 缺少页面映射');
  }
  for (const m of mappings) {
    const entry = audit[m.sourceFilePath as keyof typeof audit];
    if (!entry) continue;
    if (m.onlyRequireAuthenticated && Object.keys(entry.dependencies).length) {
      errors.push(m.path + ' 仅登录声明与受控接口冲突');
      continue;
    }
    const contracts: Record<string, { operation: string }> = entry.contracts;
    const bindings: Record<string, string[]> = { ...entry.dependencies };
    for (const [op, ref] of Object.entries(entry.declaredActions) as [
      string,
      string,
    ][]) {
      bindings[op] = [...(bindings[op] ?? []), ref];
    }
    for (const [scope, refs] of Object.entries(bindings) as [
      string,
      string[],
    ][]) {
      const targets =
        scope === 'basic'
          ? [m.requireAuthorizations]
          : m.operations
              ?.filter((o) => o.apiMethods.includes(scope))
              .map((o) => o.requireAuthorizations);
      for (const ref of refs) {
        const resolved = resolveScannedPermission(ref);
        const message = [m.path, scope, ref].join(' ');
        if (resolved.length !== 1) {
          errors.push(message + ' 服务权限没有唯一映射');
          continue;
        }
        const expr = resolved[0]!;
        if (contracts[ref] && contracts[ref].operation !== expr)
          errors.push(
            message + ' 契约不一致 ' + expr + ' ' + contracts[ref].operation,
          );
        if (!targets?.length || targets.some((t) => !t?.includes(expr)))
          errors.push(message + ' 未进入菜单');
      }
    }
  }
  expect(errors).toEqual([]);
});

it('按条件识别的读取不进入基础授权，动态模型保留运行时操作', () => {
  const pages = Object.entries(audit);
  const customer = pages.find(([key]) =>
    key.endsWith('/customer/index.vue'),
  )![1];
  expect(customer.conditional.some((c) => c.endpoint === '/Tenant/list')).toBe(
    true,
  );
  expect(Object.values(customer.dependencies).flat()).not.toContain(
    '/Tenant/list',
  );
  const models = pages.filter(([key]) =>
    /\/data-model-record(-page)?\/index.vue$/.test(key),
  );
  expect(models.length).toBe(2);
  for (const [, p] of models) {
    expect(p.modelOperations.map((op) => op.code).sort()).toEqual([
      'CREATE',
      'DELETE',
      'DETAIL',
      'EDIT',
      'QUERY',
    ]);
    expect(
      p.selectorBindings.some((t) => t.includes('/DataModel/formContext')),
    ).toBe(true);
  }
  const report = pages.find(([key]) =>
    key.endsWith('/report-view/index.vue'),
  )![1];
  expect(
    report.selectorBindings.some((t) => t.includes('转发 orgLoadApi')),
  ).toBe(true);
  expect(
    report.selectorBindings.some((t) => t.includes('回退到授权组织树')),
  ).toBe(true);
});

it('操作归属不跨主体或扩大基础权限，按条件打开的详情不归入新增', () => {
  const page = (name: string) =>
    audit[
      ('modules/com_levin_oak_base/views/' +
        name +
        '/index.vue') as keyof typeof audit
    ];
  for (const [key, subject] of [
    ['role', 'Role'],
    ['user', 'User'],
    ['org-user', 'User'],
  ] as const) {
    const row = page(key);
    const bindings = row.triggers.filter((t) =>
      t.at.startsWith('data-permission-adapter.ts:'),
    );
    expect(bindings.map((t) => t.ref).sort()).toEqual([
      '/' + subject + '/retrieve',
      '/' + subject + '/update',
    ]);
    expect(bindings.find((t) => t.ref.endsWith('/update'))?.action).toContain(
      ':save-target',
    );
    expect(bindings.find((t) => t.ref.endsWith('/retrieve'))?.action).toContain(
      ':load-target',
    );
    expect(Object.values(row.dependencies).flat()).not.toContain(
      '/' + subject + '/update',
    );
  }
  const mailbox = page('support-mailbox-setting').triggers.find(
    (t) => t.ref === '/SupportMailboxSettingAction/retrieve',
  );
  expect(mailbox?.action).toContain('修改');
  const report = page('report-designer');
  expect(
    report.triggers.some(
      (t) =>
        t.ref === '/ReportDefinition/previewSlice' &&
        t.action.includes(':reader'),
    ),
  ).toBe(true);
  expect(
    page('settlement-order').shared.some(
      (t) => t.ref === '/SettlementOrder/retrieve' && t.paths.length >= 2,
    ),
  ).toBe(true);
  expect(
    page('customer').shared.some(
      (t) => t.ref === '/BusinessRegistry/use/search',
    ),
  ).toBe(true);
  for (const [key, items] of Object.entries(index)) {
    const row = audit[key as keyof typeof audit];
    for (const item of items) {
      const source =
        item.status === '共用'
          ? row.shared
          : item.status === '已定位'
            ? row.triggers
            : row.unresolved;
      expect(
        source.some((t) => t.ref === item.ref),
        key + ' ' + item.ref,
      ).toBe(true);
      expect(item.entries.length).toBeLessThanOrEqual(4);
    }
  }
});
