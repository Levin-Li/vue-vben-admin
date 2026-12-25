import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  generateHelpCenter,
  rewriteLinks,
  validateCatalog,
} from './generate-help-center.mjs';

// 构建脚本测试兼容独立 Node 运行与项目 Vitest 全量门禁。
const { test } = process.env.VITEST
  ? await import('vitest')
  : await import('node:test');

const root =
  process.env.LEVIN_PROJECT_ROOT || resolve(import.meta.dirname, '../../..');
const catalog = JSON.parse(
  readFileSync(
    resolve(
      import.meta.dirname,
      '../packages/business/oak-base-admin/help-center.catalog.json',
    ),
    'utf8',
  ),
);

test('帮助文档登记拒绝重复 ID 与禁止入包来源', () => {
  assert.throws(() => validateCatalog([...catalog, catalog[0]]), /重复/);
  assert.throws(
    () =>
      validateCatalog([
        {
          ...catalog[0],
          source: 'docs/migrations/20260923-flowable-8-postgres.md',
        },
      ]),
    /不允许进入前端包/,
  );
});

test('文档链接转换为稳定地址，未登记内部资料不形成失效链接', () => {
  const ids = validateCatalog(catalog);
  const source = resolve(root, 'docs/统一消息与邮件工单使用指南.md');
  assert.match(
    rewriteLinks('[收件手册](邮件收件模块功能与使用手册.md)', source, ids),
    /\?doc=mail-receiving-admin/,
  );
  assert.match(
    rewriteLinks(
      '[迁移说明](migrations/20260923-flowable-8-postgres.md)',
      source,
      ids,
    ),
    /迁移说明（资料未收录在线帮助）/,
  );
  assert.throws(
    () => rewriteLinks('[无效](missing.md)', source, ids),
    /链接不存在/,
  );
});

test('生成内容与登记清单同步', () => {
  assert.equal(generateHelpCenter({ checkOnly: true }).length, catalog.length);
});

test('业务清单中每个资源、内嵌页、框架入口和别名都有两类文档', () => {
  const inventory = JSON.parse(
    readFileSync(
      resolve(import.meta.dirname, 'admin-page-inventory.json'),
      'utf8',
    ),
  );
  const packageRoot = resolve(
    import.meta.dirname,
    '../packages/business/oak-base-admin',
  );
  const read = (entry) =>
    readFileSync(
      resolve(packageRoot, entry.source.split('oak-base-admin/')[1]),
      'utf8',
    );
  for (const audience of ['用户', '开发者']) {
    const guides = catalog.filter((d) => d.resource && d.audience === audience);
    for (const { resource, title, view } of inventory.routes) {
      const matched = guides.filter((d) => d.resource === resource);
      assert.equal(matched.length, 1, resource + audience);
      const body = read(matched[0]);
      assert.ok(body.includes(title), title);
      assert.ok(
        body.includes(audience === '开发者' ? view : '核对结果与排错'),
        title,
      );
    }
    for (const resource of [
      'Assistant',
      'Home',
      'HelpCenter',
      'Account',
      'PermissionPreview',
      'SharedDemo',
    ]) {
      assert.ok(
        guides.some((d) => d.resource === resource),
        resource,
      );
    }
    assert.equal(new Set(guides.map((d) => d.source)).size, guides.length);
    if (audience === '开发者') {
      const body = guides.map(read).join('\n');
      for (const entry of [
        ...inventory.frameworkRoutes,
        ...inventory.frameworkAliases,
        ...inventory.embedded.map((e) => e.view),
      ]) {
        assert.ok(body.includes('`' + entry + '`'), entry);
      }
    }
  }
});

test('页面展示设置手册正文真实入包，五视图与助手边界可发现', () => {
  const entry = catalog.find((doc) => doc.id === 'page-display-settings-guide');
  assert.ok(entry);
  assert.equal(entry.audience, '管理员');
  assert.equal(entry.type, '使用手册');
  const body = readFileSync(
    resolve(
      import.meta.dirname,
      '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/help-content/page-display-settings-guide.md',
    ),
    'utf8',
  );
  for (const phrase of [
    '查询表单',
    '新增表单',
    '编辑表单',
    '详情表单',
    '展示列表',
    '作用范围',
    '去查看效果',
    '上传设置',
    '全部选项标题',
    '占位符',
    'AI 助手',
    '不构成修改权限',
  ])
    assert.ok(body.includes(phrase), phrase);
  assert.ok(body.length > 3500);
});
