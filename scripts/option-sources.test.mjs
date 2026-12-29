import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import { businessActions } from '../packages/business/admin-framework/scripts/business-actions.mjs';
import { transformOptionSources } from '../packages/business/admin-framework/scripts/option-sources.mjs';

test('历史直接调用的四个枚举与三个字典仍能自动识别', () => {
  const plugin = businessActions(() => true);
  const source = `
    import { moduleFetchEnumOptions, moduleFetchDictOptions } from '../api-module';
    const sex = () => moduleFetchEnumOptions('app.User$Sex');
    const category = () => moduleFetchEnumOptions('app.User$Category');
    const state = () => moduleFetchEnumOptions('app.User$State');
    const confidential = () => moduleFetchEnumOptions('app.ConfidentialLevel');
    const level = () => moduleFetchDictOptions('app.User.level');
    const type = () => moduleFetchDictOptions('app.User.type');
    const roleType = () => moduleFetchDictOptions('app.Role.type');
    const fields = [
      {loadOptions: sex}, {loadOptions: category}, {loadOptions: state},
      {loadOptions: confidential}, {loadOptions: level}, {loadOptions: type},
      {loadOptions: roleType},
    ];`;
  const { code } = plugin.transform(source, 'config.ts');
  assert.equal(code.match(/optionSource: "enum"/g)?.length, 4);
  assert.equal(code.match(/optionSource: "dictionary"/g)?.length, 3);
  assert.equal(plugin.transform(code, 'config.ts'), undefined);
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
  assert.equal(
    businessActions(() => false).transform(
      'const field={loadOptions:()=>[]}',
      'outside.ts',
    ),
    undefined,
  );
});

test('下游包入口、命名空间、常量包装和过滤保留来源，不执行请求', () => {
  const source = `
    import * as sdk from '@levin/admin-framework';
    import { fetchDictOptions as fetchDict } from '@levin/admin-framework/framework-commons';
    const load = () => fetchDict('custom.region');
    const fields = [
      { loadOptions: async () => {
        const values = await sdk.fetchEnumOptions('custom.Order$Status');
        return values.filter(allowed);
      }},
      { loadOptions: () => load() },
      { loadOptions: () => sdk.fetchOptions('/User/list') },
      { loadOptions: () => sdk.fetchTreeOptions('/Org/tree') },
    ];`;
  const { code } = transformOptionSources(source, 'downstream.ts');
  assert.equal(code.match(/optionSource: "enum"/g).length, 1);
  assert.equal(code.match(/optionSource: "dictionary"/g).length, 1);
  assert.equal(transformOptionSources(code, 'downstream.ts'), undefined);
});

test('动态分支、作用域遮蔽、递归及不明映射不强制打标', () => {
  const source = `
    import { fetchDictOptions } from '@levin/admin-framework';
    const loop = () => loop();
    const fields = [
      { loadOptions: () => { const fetchDictOptions = local; return fetchDictOptions('x') } },
      { loadOptions: loop },
      { loadOptions: async () => (await fetchDictOptions('x')).map(transform) },
    ];`;
  assert.equal(transformOptionSources(source, 'unknown.ts'), undefined);
});
