import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// eslint-disable-next-line test/no-import-node-test -- 此文件由 node --test 直接运行，使用 Node 原生测试上下文。
import { test } from 'node:test';

import { check, queryIssues } from './check-crud-query-contract.mjs';

const field = (key, order = 0) => ({ key, param: key, search: true, order });

test('接口提供名称时不能因列表没有同名列而遗漏查询', () => {
  assert.deepEqual(
    queryIssues([], new Map([['containsName', {}]]), undefined).issues,
    ['缺少名称查询 containsName'],
  );
});
test('名称优先模糊且不能同时提交精确参数', () => {
  assert.ok(
    queryIssues(
      [field('name'), field('containsName')],
      new Map([
        ['containsName', {}],
        ['name', {}],
      ]),
    ).issues.some((value) => value.includes('重复')),
  );
});
test('没有模糊参数时必须使用真实精确名称参数', () => {
  assert.ok(
    queryIssues(
      [field('containsName')],
      new Map([['name', {}]]),
    ).issues.includes('接口未声明查询参数 containsName'),
  );
  assert.deepEqual(
    queryIssues([field('name')], new Map([['name', {}]])).issues,
    [],
  );
});
test('非自动主键必须有精确入口，自动主键不因此新增', () => {
  assert.deepEqual(queryIssues([], new Map([['id', {}]]), 'id').issues, [
    '缺少非自动生成 ID 精确查询 id',
  ]);
  assert.deepEqual(
    queryIssues([], new Map([['id', {}]]), undefined).issues,
    [],
  );
});
test('名称位于授权范围之后和低频编号之前', () => {
  const contract = new Map([
    ['containsName', {}],
    ['id', {}],
  ]);
  assert.deepEqual(
    queryIssues(
      [
        field('tenantId', -300),
        field('orgId', -200),
        field('containsName', -100),
        field('id', -90),
      ],
      contract,
      'id',
    ).issues,
    [],
  );
  assert.ok(
    queryIssues(
      [field('tenantId', 0), field('containsName', -100)],
      contract,
    ).issues.some((value) => value.includes('范围条件')),
  );
  assert.ok(
    queryIssues(
      [field('id', -100), field('containsName', 0)],
      contract,
    ).issues.some((value) => value.includes('低频查询')),
  );
});
test('国家名、国际化文本、主体名和关键词使用真实字段', () => {
  for (const key of [
    'cnName',
    'containsLabel',
    'containsSubjectName',
    'keyword',
  ])
    assert.deepEqual(
      queryIssues([field(key)], new Map([[key, {}]]), undefined, [key]).issues,
      [],
    );
});
test('全部登记页面都有结果，新增或无法解析不能静默跳过', () => {
  const inventory = JSON.parse(
    readFileSync(new URL('admin-page-inventory.json', import.meta.url)),
  );
  const results = check();
  const total =
    inventory.routes.length +
    inventory.embedded.length +
    inventory.frameworkRoutes.length +
    inventory.frameworkAliases.length;
  assert.equal(results.length, total);
  assert.equal(new Set(results.map((row) => row.resource)).size, total);
  assert.deepEqual(
    results.filter((row) => row.issues.length > 0 || row.unresolved.length > 0),
    [],
  );
  for (const row of results)
    assert.ok(row.notApplicable || row.config || row.specialized, row.resource);
});
