import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const pagePath =
  'packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/org-user/index.vue';

describe('组织与用户页面组织树', () => {
  it('让组织树与用户 CRUD 内容共用零外侧内边距和高度', () => {
    const source = readFileSync(pagePath, 'utf8');

    expect(source).toContain('user-org-page flex min-h-0 gap-[0.5rem]');
    expect(source).not.toContain('user-org-page flex min-h-0 gap-4');
    expect(source).toContain('user-org-main min-h-0 min-w-0 flex-1');
    expect(source).not.toContain('--user-org-sidebar-height');
    expect(source).toMatch(
      /\.user-org-page\s*\{[^}]*height:\s*100%;[^}]*min-height:\s*32\.5rem;/s,
    );
    expect(source).not.toContain('.user-org-main :deep(.vben-crud-page)');
  });

  it('将悬停操作放入节点右侧的浮动工具条，避免遮挡标题', () => {
    const source = readFileSync(pagePath, 'utf8');

    expect(source).toContain(
      '.user-org-sidebar :deep(.user-org-tree .ant-tree-node-content-wrapper)',
    );
    expect(source).toContain(
      '.user-org-sidebar :deep(.user-org-tree .ant-tree-treenode)',
    );
    expect(source).toContain(
      '.user-org-sidebar :deep(.user-org-tree .ant-tree-title)',
    );
    expect(source).toMatch(
      /\.user-org-sidebar :deep\(\.user-org-tree \.ant-tree-node-content-wrapper\)\s*\{[^}]*min-width:\s*0;[^}]*overflow:\s*visible;/s,
    );
    expect(source).toMatch(
      /\.user-org-tree-node\s*\{[^}]*display:\s*flex;[^}]*flex:\s*1;[^}]*min-width:\s*0;/s,
    );
    expect(source).toContain('user-org-tree-node--actions-visible');
    expect(source).toMatch(
      /\.user-org-tree-node--actions-visible \.user-org-tree-node-title\s*\{[^}]*padding-right:\s*5\.5rem;/s,
    );
    expect(source).toMatch(
      /\.user-org-tree-actions\s*\{[^}]*position:\s*absolute;[^}]*top:\s*50%;[^}]*right:\s*0\.125rem;[^}]*background:\s*hsl\(var\(--popover\)\);/s,
    );
    expect(source).toMatch(
      /\.user-org-sidebar\s*\{[^}]*overflow:\s*hidden;[^}]*position:\s*relative;[^}]*z-index:\s*3;/s,
    );
    expect(source).toMatch(
      /\.user-org-main\s*\{[^}]*position:\s*relative;[^}]*z-index:\s*1;/s,
    );
    expect(source).toMatch(/\.user-org-tree-actions\s*\{[^}]*z-index:\s*20;/s);
    expect(source).toContain('aria-label="新增下级组织"');
    expect(source).toContain('aria-label="编辑组织"');
    expect(source).toContain('aria-label="删除组织"');
    expect(source).toContain('tabindex="0"');
    expect(source).toContain('@focusout="handleOrgNodeFocusOut"');
    expect(source).toContain('v-if="!node.virtual"');
    expect(source).toContain('confirmingOrgId === String(node.key)');
    expect(source).toMatch(
      /@open-change="\s*confirmingOrgId = \$event \? String\(node\.key\) : ''\s*"/,
    );
    expect(source).toContain(
      '.user-org-tree-node--actions-visible .user-org-tree-actions',
    );
    expect(source).toContain('visibility: hidden;');
    expect(source).toContain('visibility: visible;');
  });

  it('为租户组织维护请求传递树节点租户上下文', () => {
    const source = readFileSync(pagePath, 'utf8');

    // 节点携带授权组织接口返回的 tenantId，根级新增不从其它节点推断。
    expect(source).toContain('tenantId?: string;');
    expect(source).toContain(
      'tenantId: option.tenantId ? String(option.tenantId) : undefined,',
    );
    expect(source).toContain('function getOrgTenantId(id: string)');
    expect(source).toContain(
      'tenantId: parentId ? getOrgTenantId(parentId) : undefined,',
    );

    // 详情、删除与保存操作均把节点租户交给后端继续执行一致性校验。
    expect(source).toContain('tenantId: getOrgTenantId(id),');
    expect(source).toContain('tenantId: orgFormState.tenantId || undefined,');
  });

  it('平台用户的内嵌用户列表使用所选组织节点的租户范围', () => {
    const source = readFileSync(pagePath, 'utf8');
    expect(source).toMatch(
      /defaultQuery: \{\s*\.\.\.userPageCrudConfig.defaultQuery,\s*orgId: selectedOrgId.value,\s*\.\.\.\(isPlatformUser.value\s*\? \{ tenantId: getOrgTenantId\(selectedOrgId.value\) \}\s*: \{\}\),/,
    );
  });

  it('仅为平台用户新增根级组织提供必填租户选择', () => {
    const source = readFileSync(pagePath, 'utf8');

    expect(source).toContain("message.warning('请选择归属租户')");
    expect(source).toMatch(
      /orgModalMode === 'create'\s*&&\s*isPlatformUser\s*&&\s*!orgFormState\.parentId/,
    );
    expect(source).toContain('v-model:value="orgFormState.tenantId"');
  });

  it('将长组织树限制在侧栏内部滚动', () => {
    const source = readFileSync(pagePath, 'utf8');

    expect(source).toContain('.user-org-sidebar {\n  height: 100%;');
    expect(source).toContain('class="user-org-tree-scroll"');
    expect(source).toContain('.user-org-tree-scroll {');
    expect(source).toContain('overflow-y: scroll !important;');
    expect(source).toContain('overflow-x: hidden !important;');
    expect(source).toContain('scrollbar-gutter: stable;');
  });
});
