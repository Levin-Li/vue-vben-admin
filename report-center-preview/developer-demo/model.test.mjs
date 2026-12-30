import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rule, group, conditionExpression, caseExpression, literal, removeNode } from './model.mjs';
import { sourceName, joinKeyword, mappedFields } from './query-language.mjs';

// 对组合逻辑和结果序列做语义测试，防止括号、NOT 或 CASE 优先级退化。
const fields = ['u.id', 'u.age', 'u.status', 'o.id', 'o.name', 'COUNT(u.id)'].map((value) => ({ value, label: value }));

test('多层 AND OR NOT 严格保留作用范围', () => {
  const first = rule('u.age', '18', 'number', '>=');
  const second = rule('u.status', 'ACTIVE', 'text');
  const inner = group([second, rule('u.id', 'o.id')], 'OR');
  inner.not = true;
  const tree = group([first, inner]);
  assert.equal(conditionExpression(tree, fields), "(u.age >= 18 AND NOT ((u.status = 'ACTIVE' OR u.id = o.id)))");
  first.not = true;
  assert.match(conditionExpression(tree, fields), /NOT \(u.age >= 18\)/);
});

test('空组、无效引用和数字都不能伪装成有效 SQL', () => {
  assert.throws(() => conditionExpression(group(), fields), /不能为空/);
  assert.throws(() => conditionExpression(rule('missing.id', 'u.id'), fields), /有效字段/);
  assert.throws(() => literal('1; DROP TABLE', 'number'), /有效数字/);
  const tree = group([rule('u.id', 'o.id')]);
  removeNode(tree, tree.children[0].id);
  assert.throws(() => conditionExpression(tree, fields), /不能为空/);
});

test('文本单引号转义、IN 和 NULL 保持类型语义', () => {
  assert.equal(literal("O'Reilly", 'text'), "'O''Reilly'");
  assert.equal(conditionExpression(rule('u.age', '12,18', 'number', 'IN'), fields), 'u.age IN (12, 18)');
  assert.equal(conditionExpression(rule('u.id', '', 'field', 'IS NULL'), fields), 'u.id IS NULL');
  assert.throws(() => conditionExpression(rule('u.age', '12,,18', 'number', 'IN'), fields), /不能为空/);
});

test('CASE 分支顺序、字段结果和 ELSE NULL 一致', () => {
  const definition = {
    branches: [
      { when: group([rule('u.age', '18', 'number', '>=')]), value: '成年', kind: 'text' },
      { when: group([rule('u.id', '', 'field', 'IS NOT NULL')]), value: 'o.name', kind: 'field' },
    ], elseKind: 'null', otherwise: '',
  };
  const sql = caseExpression(definition, fields);
  assert.ok(sql.indexOf('u.age') < sql.indexOf('u.id'));
  assert.match(sql, /THEN o.name/);
  assert.match(sql, /ELSE NULL\nEND$/);
  definition.branches.reverse();
  assert.ok(caseExpression(definition, fields).indexOf('u.id') < caseExpression(definition, fields).indexOf('u.age'));
});

// 查询语言切换基于目录映射，不替换常量、不改动原条件树。
test('同一条件树输出列名或实体属性，文本内容不被替换', () => {
  const sources = [{ key: 'user', label: '用户', table: 'sys_user', entity: 'User', fields: [['org_id', '组织 ID', 'orgId']] }];
  const objects = [{ key: 'user', alias: 'u' }];
  const tree = group([rule('u.org_id', 'u.org_id', 'text')]);
  const before = structuredClone(tree);
  assert.equal(conditionExpression(tree, mappedFields(objects, sources, 'sql')), "(u.org_id = 'u.org_id')");
  assert.equal(conditionExpression(tree, mappedFields(objects, sources, 'jpql')), "(u.orgId = 'u.org_id')");
  assert.deepEqual(tree, before);
  assert.equal(sourceName(sources[0], 'jpql'), 'User');
  assert.equal(sourceName(sources[0], 'sql'), 'sys_user');
});

test('JPQL 纯表及 RIGHT FULL 连接明确拒绝，不伪装有效输出', () => {
  assert.throws(() => sourceName({ label: '日志', table: 'log' }, 'jpql'), /没有实体映射/);
  assert.throws(() => joinKeyword('RIGHT JOIN', 'jpql'), /仅支持/);
  assert.throws(() => joinKeyword('FULL JOIN', 'jpql'), /仅支持/);
  assert.equal(joinKeyword('LEFT JOIN', 'jpql'), 'LEFT JOIN');
  assert.equal(joinKeyword('RIGHT JOIN', 'sql'), 'RIGHT JOIN');
});
