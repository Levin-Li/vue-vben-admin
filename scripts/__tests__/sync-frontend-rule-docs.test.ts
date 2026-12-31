import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  collectReferenceDocuments,
  isReferenceDocument,
  projectRoot,
  resolveProjectRoot,
  syncPackageDocuments,
} from '../sync-frontend-rule-docs.mjs';

const directories: string[] = [];
afterEach(() =>
  directories
    .splice(0)
    .forEach((path) => rmSync(path, { force: true, recursive: true })),
);
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'release-docs-'));
  directories.push(root);
  const adminRoot = join(root, 'frontend/admin');
  const packageRoot = join(adminRoot, 'packages/example');
  function put(path: string, value: string) {
    const target = join(root, path);
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, value);
  }
  cpSync(
    join(projectRoot, 'scripts/verify-downstream-docs.py'),
    join(root, 'scripts/verify-downstream-docs.py'),
  );
  for (const file of JSON.parse(
    execFileSync(
      'python3',
      ['-B', join(projectRoot, 'scripts/verify-downstream-docs.py'), '--list'],
      { encoding: 'utf8' },
    ),
  )) {
    cpSync(
      join(projectRoot, 'docs/release', file),
      join(root, 'docs/release', file),
    );
  }
  put('docs/design.md', '# Design');
  put('docs/第三方应用API接入指南.md', '# 第三方接入\r\n签名示例');
  put('docs/images/diagram.svg', '<svg/>');
  put('docs/migrations/20260908-change.sql', 'select 1;');
  put('docs/release/20260908-results.md', 'run output');
  put('openspec/changes/demo/design.md', '# Proposal');
  put('openspec/changes/demo/business-binding-design.md', '# Binding design');
  put('openspec/changes/demo/definition-json-schema.md', '# Definition schema');
  put('docs/平台设计安全审计.md', 'internal audit');
  put('frontend/admin/docs/project-reference/docs/旧设计.md', 'generated copy');
  put('openspec/changes/demo/verification.md', 'run output');
  put('openspec/config.yaml', 'schema: spec-driven');
  put('frontend/admin/AGENTS.md', '# Rules');
  put('frontend/admin/前端页面开发规则.md', '# 页面开发规则');
  put('frontend/admin/前端查询表单规则.md', '# 查询规则');
  put('frontend/admin/表单字段三段式分组与排序规范.md', '# 排序规范');
  put('frontend/admin/docs/design.md', '# Frontend');
  put(
    'frontend/admin/packages/example/package.json',
    '{"name":"@example/test"}',
  );
  return { root, adminRoot, packageRoot };
}
describe('published reference documents', () => {
  it('嵌套工程使用默认后端根目录，独立 worktree 使用显式根目录', () => {
    expect(resolveProjectRoot('/tmp/project/frontend/admin')).toBe(
      '/tmp/project',
    );
    expect(resolveProjectRoot('/tmp/front-only', '/tmp/root-only')).toBe(
      '/tmp/root-only',
    );
  });
  it('仅交付允许类别并排除迁移、执行材料及生成副本', () => {
    const { root, adminRoot } = fixture();
    const paths = collectReferenceDocuments(root, adminRoot).map(
      ([path]: [string, string]) => path,
    );
    expect(paths).toContain('docs/design.md');
    expect(paths).toContain('frontend/admin/前端页面开发规则.md');
    expect(paths).toContain('frontend/admin/前端查询表单规则.md');
    expect(paths).toContain('frontend/admin/表单字段三段式分组与排序规范.md');
    expect(paths).toContain('openspec/changes/demo/business-binding-design.md');
    expect(paths).toContain('openspec/changes/demo/definition-json-schema.md');
    expect(paths).not.toContain('docs/images/diagram.svg');
    expect(paths).not.toContain('docs/migrations/20260908-change.sql');
    expect(paths).not.toContain('openspec/config.yaml');
    expect(paths).not.toContain('frontend/admin/AGENTS.md');
    expect(paths).not.toContain('docs/平台设计安全审计.md');
    expect(
      paths.some((path: string) => path.includes('project-reference')),
    ).toBe(false);
    expect(paths).not.toContain('docs/release/20260908-results.md');
    expect(paths).not.toContain('openspec/changes/demo/verification.md');
    expect(isReferenceDocument('docs/credentials.yaml')).toBe(false);
    expect(isReferenceDocument('docs/.env')).toBe(false);
    expect(
      isReferenceDocument(
        'openspec/changes/c20261130-1933-branch-consolidation/design.md',
      ),
    ).toBe(false);
    expect(
      isReferenceDocument(
        'openspec/changes/c20261103-2107-full-release-migration/specs/migration/spec.md',
      ),
    ).toBe(false);
    expect(
      isReferenceDocument(
        'openspec/changes/archive/2026-09-21-c20260915-frontend-release-closure-gate/design.md',
      ),
    ).toBe(false);
    expect(
      isReferenceDocument(
        'openspec/changes/c20261120-0118-dynamic-model-comprehensive-verification/design.md',
      ),
    ).toBe(false);
    expect(
      isReferenceDocument(
        'openspec/changes/c20261121-1331-report-center/design.md',
      ),
    ).toBe(true);
  });
  it.each([
    ['@levin/admin-framework', 'api-scoped-attribute-grants.md'],
    ['@levin/admin-framework', 'authorization-context.md'],
    ['@levin/oak-base-admin', 'role-permission-preview.md'],
    ['@levin/oak-base-admin', 'role-assignment-refresh.md'],
    ['@levin/admin-framework', 'interface-scale.md'],
    ['@levin/admin-framework', 'profile-mobile.md'],
    ['@vben/common-ui', 'profile-component.md'],
    ['@levin/admin-framework', 'personal-message-integration.md'],
    ['@levin/admin-framework', 'initial-password-change.md'],
    ['@levin/admin-framework', 'api-attribute-group-permissions.md'],
    ['@levin/admin-framework', 'service-permission-defaults.md'],
    ['@levin/admin-framework', 'url-acl-default-crypto-paths.md'],
    ['@levin/admin-framework', 'crud-tenant-public-records.md'],
    ['@levin/admin-framework', 'platform-role-permission-readonly.md'],
    ['@levin/admin-framework', 'crud-tenant-public-records-design.md'],
    ['@levin/admin-framework', 'crud-tenant-public-records-implementation.md'],
    ['@levin/admin-framework', 'crud-tenant-public-records-development.md'],
    ['@levin/admin-framework', 'page-user-org-summary.md'],
    ['@levin/admin-framework', 'json-schema-editor-reference.md'],
    ['@levin/admin-framework', 'crud-help-action.md'],
    ['@levin/admin-framework', 'crud-delete-confirmation.md'],
    ['@levin/admin-framework', 'ai-agent.md'],
    ['@levin/admin-framework', 'data-attr-shards-design.md'],
    ['@levin/admin-framework', 'data-attr-shards-implementation.md'],
    ['@levin/admin-framework', 'data-attr-shards-usage.md'],
    ['@levin/oak-base-admin', 'data-attr-shards.md'],
    ['@levin/oak-base-admin', 'communication-workbench.md'],
    ['@levin/oak-base-admin', 'internal-ticket-workbench-design.md'],
    ['@levin/oak-base-admin', 'internal-ticket-workbench-implementation.md'],
    ['@levin/oak-base-admin', 'electronic-contract-template.md'],
    ['@levin/oak-base-admin', 'report-center.md'],
    ['@levin/oak-base-admin', 'report-center-design.md'],
    ['@levin/oak-base-admin', 'report-center-implementation.md'],
    ['@levin/oak-base-admin', 'report-center-development.md'],
    ['@vben/layouts', 'notification.md'],
  ])('构建重新同步后%s仍直接索引其功能使用指南', (name, guide) => {
    const options = fixture();
    writeFileSync(
      join(options.packageRoot, 'package.json'),
      JSON.stringify({ name, version: '1.0.0' }),
    );
    syncPackageDocuments(options.packageRoot, options);
    syncPackageDocuments(options.packageRoot, options);
    expect(
      readFileSync(join(options.packageRoot, 'AGENTS.md'), 'utf8'),
    ).toContain(`](docs/${guide})`);
  });

  it('对接指南原文进入页面目录，副本过期时拒绝通过检查', () => {
    const options = fixture();
    writeFileSync(
      join(options.packageRoot, 'package.json'),
      JSON.stringify({ name: '@levin/oak-base-admin', version: '1.0.0' }),
    );
    const file = 'docs/pages/com_levin_oak_base/client-app/第三方应用API接入指南.md';
    syncPackageDocuments(options.packageRoot, options);
    expect(readFileSync(join(options.packageRoot, file), 'utf8')).toBe('# 第三方接入\r\n签名示例');
    expect(readFileSync(join(options.packageRoot, 'AGENTS.md'), 'utf8')).toContain(file);
    writeFileSync(join(options.packageRoot, file), '旧版本');
    expect(() => syncPackageDocuments(options.packageRoot, { ...options, checkOnly: true })).toThrow(/发布文档未同步/);
  });

  it('重建管理包入口后保留系统手册和菜单复制说明', () => {
    const options = fixture();
    writeFileSync(
      join(options.packageRoot, 'package.json'),
      JSON.stringify({ name: '@levin/oak-base-admin', version: '1.0.0' }),
    );
    syncPackageDocuments(options.packageRoot, options);
    expect(
      readFileSync(join(options.packageRoot, 'AGENTS.md'), 'utf8'),
    ).toContain(
      '](src/modules/com_levin_oak_base/help-content/system-user-manual.md)',
    );
  });

  it('includes generated ignored references in npm tarballs', () => {
    const options = fixture();
    writeFileSync(
      join(options.packageRoot, 'package.json'),
      JSON.stringify({
        name: '@example/test',
        version: '1.0.0',
        files: ['docs', 'README.md', 'AGENTS.md'],
      }),
    );
    syncPackageDocuments(options.packageRoot, options);
    const packed = JSON.parse(
      execFileSync('npm', ['pack', '--ignore-scripts', '--dry-run', '--json'], {
        cwd: options.packageRoot,
        encoding: 'utf8',
      }),
    );
    const paths = packed[0].files.map(({ path }: { path: string }) => path);
    expect(paths).toContain('docs/project-reference/docs/design.md');
    expect(paths).toContain(
      'docs/project-reference/frontend/admin/前端页面开发规则.md',
    );
    expect(paths).toContain(
      'docs/project-reference/frontend/admin/前端查询表单规则.md',
    );
    expect(paths).toContain(
      'docs/project-reference/openspec/changes/demo/business-binding-design.md',
    );
    expect(paths).toContain(
      'docs/project-reference/openspec/changes/demo/definition-json-schema.md',
    );
    expect(paths).toContain('docs/project-reference/manifest.json');
    expect(paths).toContain('docs/MODULE-DEVELOPMENT-STANDARD.md');
    expect(paths).toContain('docs/standards/01-git.md');
    expect(paths).toContain('docs/standards/02-openspec.md');
    expect(paths).toContain('docs/standards/03-agent.md');
    expect(paths).toContain('docs/standards/check.py');
    expect(paths).toContain('docs/examples/AGENTS.template.md');
    for (const name of ['AGENTS.md', 'README.md']) {
      expect(readFileSync(join(options.packageRoot, name), 'utf8')).toContain(
        'Git、OpenSpec 和 AI Agent 工作流程',
      );
    }
    expect(
      paths.some(
        (path: string) =>
          path.includes('/migrations/') || path.includes('安全审计'),
      ),
    ).toBe(false);
  });
  it('generates reproducible hashes and detects stale source documents', () => {
    const options = fixture();
    const inventory = syncPackageDocuments(options.packageRoot, options);
    expect(
      inventory.find(({ path }: { path: string }) => path === 'docs/design.md')
        .sha256,
    ).toMatch(/^[a-f0-9]{64}$/);
    expect(() =>
      syncPackageDocuments(options.packageRoot, {
        ...options,
        checkOnly: true,
      }),
    ).not.toThrow();
    expect(
      readFileSync(
        join(options.packageRoot, 'docs/project-reference/.npmignore'),
        'utf8',
      ),
    ).toBe('');
    expect(
      readFileSync(join(options.packageRoot, 'README.md'), 'utf8'),
    ).toContain('docs/project-reference/INDEX.md');
    writeFileSync(join(options.root, 'docs/design.md'), 'Changed');
    expect(() =>
      syncPackageDocuments(options.packageRoot, {
        ...options,
        checkOnly: true,
      }),
    ).toThrow('发布文档未同步');
  });
  it.each([
    ['@levin/bpm-designer', '工作流设计器使用指南.md'],
    ['@levin/bpm-runtime-ui', '工作流执行界面使用指南.md'],
  ])('同步后保留 %s 的直接使用指南入口', (name, guide) => {
    const options = fixture();
    writeFileSync(
      join(options.packageRoot, 'package.json'),
      JSON.stringify({ name }),
    );
    syncPackageDocuments(options.packageRoot, options);
    expect(
      readFileSync(join(options.packageRoot, 'AGENTS.md'), 'utf8'),
    ).toContain(`](docs/${guide})`);
  });
  it('只读检查不会补写缺少 docs 的包声明', () => {
    const options = fixture();
    const file = join(options.packageRoot, 'package.json');
    const before = readFileSync(file, 'utf8');
    expect(() =>
      syncPackageDocuments(options.packageRoot, {
        ...options,
        checkOnly: true,
      }),
    ).toThrow('发布文档未同步');
    expect(readFileSync(file, 'utf8')).toBe(before);
  });
  it('公共框架包的 Agent 入口保留启动指南链接', () => {
    const options = fixture();
    writeFileSync(
      join(options.packageRoot, 'package.json'),
      JSON.stringify({ name: '@levin/admin-framework', version: '6.0.0' }),
    );
    mkdirSync(join(options.packageRoot, 'docs'), { recursive: true });
    writeFileSync(
      join(options.packageRoot, 'docs/admin-bootstrap.md'),
      '# 公共启动入口',
    );

    syncPackageDocuments(options.packageRoot, options);

    expect(
      readFileSync(join(options.packageRoot, 'AGENTS.md'), 'utf8'),
    ).toContain('[docs/admin-bootstrap.md](docs/admin-bootstrap.md)');
  });
});
