import assert from 'node:assert/strict';
import test from 'node:test';
import { legacyEntries } from './check-page-permission-entry.mjs';

test('标准 CRUD 及统一入口无需增加占位导入', () => {
  assert.equal(legacyEntries('<template><CrudPage /></template>', 'index.vue'), 0);
  assert.equal(legacyEntries("import { usePermission } from '@levin/admin-framework'; const p = usePermission()", 'config.ts'), 0);
});
test('旧入口、别名、直接读取权限码均被识别', () => {
  for (const code of ['useRbacAccess()', "import {useRbacAccess as old} from './legacy'", 'store.accessCodes.includes(code)'])
    assert.ok(legacyEntries('<script setup lang="ts">' + code + '</script>', 'page.vue') > 0);
  assert.ok(legacyEntries('<template><a v-if="hasAccessByCodes(list)" /></template>', 'page.vue') > 0);
});
test('解析失败不能按通过处理', () => {
  assert.throws(() => legacyEntries('const = ;', 'page.ts'));
});
