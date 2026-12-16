import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

describe('设置加载范围回显', () => {
  it('页面展示设置只读取记录范围，只挂载保留的右侧设置抽屉', () => {
    const source = readFileSync(
      'packages/business/admin-framework/src/framework-commons/shared/dynamic-crud-page.vue',
      'utf8',
    );

    expect(source).toContain(
      'pageDisplayScope.value = resolveUiSettingRecordScope(resolution);',
    );
    expect(source).not.toContain(
      'pageDisplayScope.value = { ...pageDisplayScope.value, ...resolution.scope };',
    );
    expect(source.match(/aria-label="页面展示设置"/g)).toHaveLength(1);
    expect(source).toContain('icon="lucide:panel-right"');
    expect(source).not.toContain('aria-label="展示设置2"');
    expect(
      source.match(
        /:initial-scope="pageDisplayScope"/g,
      ),
    ).toHaveLength(1);
    expect(
      source.match(/:scope-load-version="pageDisplayScopeLoadVersion"/g),
    ).toHaveLength(1);
  });

  it('界面偏好设置打开或加载前均清除已有范围', () => {
    const source = readFileSync(
      'packages/business/admin-framework/src/framework-commons/app/layouts/basic.vue',
      'utf8',
    );

    expect(
      source.match(/Object\.keys\(adminUiPreferencesScope\)\.forEach/g),
    ).toHaveLength(2);
    expect(source).toContain('delete adminUiPreferencesScope');
    expect(source).not.toContain('Object.assign(adminUiPreferencesScope, {});');
    expect(source).toContain(
      'resolveAdminUiPreferencesUploadScope(resolution)',
    );
  });
});
