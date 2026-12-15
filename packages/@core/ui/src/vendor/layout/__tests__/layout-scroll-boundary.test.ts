import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

describe('布局滚动边界', () => {
  it('不再通过全局锁定根页面滚动来掩盖布局溢出', () => {
    const source = readFileSync(
      'packages/@core/foundation/src/vendor/design/css/global.css',
      'utf8',
    );

    expect(source).not.toMatch(
      /#app,\s*body,\s*html\s*\{[\s\S]*?overflow:\s*hidden;/,
    );
  });

  it('仅在桌面布局使用确定高度，移动端保留内容自然增长', () => {
    const source = readFileSync(
      'packages/@core/ui/src/vendor/layout/vben-layout.vue',
      'utf8',
    );

    expect(source).toContain(
      "isMobile ? 'min-h-full' : 'h-full min-h-0'",
    );
    expect(source).toContain(
      "isMobile ? 'overflow-visible' : 'min-h-0 overflow-hidden'",
    );
  });

  it('主内容容器可收缩，并独立承载页面级纵向滚动', () => {
    const source = readFileSync(
      'packages/@core/ui/src/vendor/layout/components/layout-content.vue',
      'utf8',
    );

    expect(source).toContain("minHeight: 0");
    expect(source).toContain("overflowX: 'hidden'");
    expect(source).toContain("overflowY: 'auto'");
    expect(source).not.toContain("{ overflow: 'hidden' }");
  });

  it('双列菜单的内部间隔独立配置，不叠加侧边栏左右外边距', () => {
    const source = readFileSync(
      'packages/@core/ui/src/vendor/layout/components/layout-sidebar.vue',
      'utf8',
    );
    expect(source).toContain('left: toDesignRem(width + marginLeft + extraGap)');
    expect(source).toContain("marginLeft: '0px'");
  });

  it('菜单项间隔由侧边栏偏好变量统一传递给各级垂直菜单', () => {
    const sidebarSource = readFileSync(
      'packages/@core/ui/src/vendor/layout/components/layout-sidebar.vue',
      'utf8',
    );
    const menuSource = readFileSync(
      'packages/@core/ui/src/vendor/menu/components/menu.vue',
      'utf8',
    );
    const normalMenuSource = readFileSync(
      'packages/@core/ui/src/vendor/menu/components/normal-menu/normal-menu.vue',
      'utf8',
    );

    expect(sidebarSource).toContain(
      "'--sidebar-menu-item-gap': toDesignRem(props.menuItemGap)",
    );
    expect(menuSource).toContain(
      '--menu-item-margin-y: var(--sidebar-menu-item-gap, 0.125rem);',
    );
    expect(normalMenuSource).toContain(
      '--menu-item-margin-y: var(--sidebar-menu-item-gap, 0.25rem);',
    );
  });
});
