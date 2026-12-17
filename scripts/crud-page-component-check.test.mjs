import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { hasSharedCrud } from './crud-page-component-check.mjs';

test('只识别模板中实际使用的公共 CRUD 标签', () => {
  assert.equal(hasSharedCrud('<template><DynamicCrudPage :config="config" /></template>'), true);
  assert.equal(hasSharedCrud('<template><crud-page /></template>'), true);
  assert.equal(hasSharedCrud('<template><!-- <DynamicCrudPage /> --><Table /></template>'), false);
  assert.equal(hasSharedCrud('<script>const example = "<CrudPage />";</script><template><Table /></template>'), false);
  assert.equal(hasSharedCrud('<template><DynamicCrudPageFake /></template>'), false);
});
