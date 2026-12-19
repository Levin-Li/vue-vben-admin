import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const menuPageSource = readFileSync(
  'packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/menu/index.vue',
  'utf8',
);
const menuConfigSource = readFileSync(
  'packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/menu/config.ts',
  'utf8',
);

describe('菜单基本权限提示', () => {
  it('在管理入口和工具栏说明菜单展示权限与全部基本权限的组合规则', () => {
    expect(menuPageSource).toContain('基本权限');
    expect(menuPageSource).toContain(
      '进入页面需要菜单展示权限和全部基本权限。仅某个操作需要的接口，请在“页面操作”中补充。',
    );
    expect(menuPageSource).toContain('#toolbar-actions');
  });

  it('将菜单字段标记为基本权限', () => {
    expect(menuConfigSource).toMatch(
      /key:\s*'requireAuthorizations',[\s\S]*?label:\s*'基本权限'/,
    );
  });
});
