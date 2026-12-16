import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import ts from 'typescript';

// 覆盖独立详情字段、复用字段工厂及单文件组件，不依赖页面路由或控制器名称。
export function tenantVisibilityIssues(source, filename) {
  const issues = [];
  const root = ts.createSourceFile(
    filename,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  function visit(node) {
    if (ts.isObjectLiteralExpression(node)) {
      const properties = new Map(
        node.properties
          .filter((property) => ts.isPropertyAssignment(property))
          .map((p) => [p.name.text, p.initializer]),
      );
      const key = properties.get('key')?.text;
      const label = properties.get('label')?.text;
      if (
        properties.has('key') &&
        (properties.has('label') || properties.has('dataIndex')) &&
        (['__tenant', 'tenantId', 'tenantName'].includes(key) ||
          ['归属租户', '所属租户'].includes(label) ||
          properties.get('type')?.text === 'tenant' ||
          properties.get('searchParamName')?.text === 'tenantId') &&
        properties.get('visibleForPlatformUser')?.kind !==
          ts.SyntaxKind.TrueKeyword
      ) {
        issues.push({
          filename,
          line: root.getLineAndCharacterOfPosition(node.getStart()).line + 1,
          key,
          label,
        });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(root);
  return issues;
}
export function checkTenantVisibility(directory) {
  const results = [];
  for (const item of readdirSync(directory, { withFileTypes: true })) {
    const filename = join(directory, item.name);
    if (item.isDirectory()) {
      if (
        ![
          '.git',
          '.turbo',
          '__tests__',
          'coverage',
          'dist',
          'node_modules',
        ].includes(item.name)
      )
        results.push(...checkTenantVisibility(filename));
    } else if (
      /\.(?:ts|vue)$/.test(item.name) &&
      !/\.(?:test|spec|d)\.ts$/.test(item.name)
    ) {
      const source = readFileSync(filename, 'utf8');
      if (
        !/tenantId|__tenant|tenantName|归属租户|所属租户|['"]tenant['"]/.test(
          source,
        )
      )
        continue;
      if (filename.endsWith('.vue')) {
        for (const script of source.matchAll(
          /<script\b[^>]*>([\s\S]*?)<\/script>/gu,
        )) {
          const start = script.index + script[0].indexOf('>') + 1;
          results.push(
            ...tenantVisibilityIssues(
              source.slice(0, start).replaceAll(/[^\n]/g, ' ') + script[1],
              filename,
            ),
          );
        }
      } else results.push(...tenantVisibilityIssues(source, filename));
    }
  }
  return results;
}
