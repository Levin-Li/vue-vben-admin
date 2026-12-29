import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { businessActions } from '../packages/business/admin-framework/scripts/business-actions.mjs';
import { transformOptionSources } from '../packages/business/admin-framework/scripts/option-sources.mjs';

test('原有业务加载器经过开发插件自动获得四个枚举与三个字典来源', () => {
  const plugin = businessActions(() => true);
  for (const [page, enums, dictionaries] of [['user', 4, 2], ['role', 0, 1]]) {
    const file = 'packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/' + page + '/config.ts';
    const source = readFileSync(file, 'utf8');
    const { code } = plugin.transform(source, file);
    assert.equal(code.match(/optionSource: "enum"/g)?.length ?? 0, enums);
    assert.equal(code.match(/optionSource: "dictionary"/g)?.length, dictionaries);
    assert.equal(plugin.transform(code, file), undefined);
  }
});

test('导入别名、固定候选和 Vue 脚本可识别，模板保持不变', () => {
  const source = `<script setup lang="ts">
    import { moduleFetchDictOptions as load } from '../api-module';
    const list = [{ label: '甲', value: 1 }] as const;
    const config = [{ loadOptions: () => load('example') }, { loadOptions: async () => list }];
  </script><template><span>loadOptions</span></template>`;
  const { code } = transformOptionSources(source, 'Options.vue');
  assert.match(code, /optionSource: "dictionary"/);
  assert.match(code, /optionSource: "enum"/);
  assert.equal(code.split('<template>')[1], source.split('<template>')[1]);
});

test('保留显式定义，未知接口、远程关联选择和动态返回不猜测', () => {
  const source = `
    import { moduleFetchDictOptions } from '../api-module';
    import { fetchEnumOptions } from './other';
    const explicit = () => moduleFetchDictOptions('key');
    explicit.optionSource = 'enum';
    const fields = [
      {loadOptions: explicit},
      {loadOptions: async () => []},
      {loadOptions: () => fetchEnumOptions('A')},
      {loadOptions: (keyword) => query(keyword), remoteSearch:true},
      {loadOptions: () => condition ? values : []},
      {loadOptions: () => roles.list()},
    ]`;
  assert.equal(transformOptionSources(source, 'query.mjs'), undefined);
  assert.equal(businessActions(() => false).transform('const field={loadOptions:()=>[]}', 'outside.ts'), undefined);
});
