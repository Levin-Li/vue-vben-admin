# 普通分页剩余高度与查询面板自适应发布

以 `a02eaa072` 为比较基线，`pnpm run plan:packages -- --since=a02eaa072` 仅选出 `@levin/admin-framework`。

| 包 | 原版本 | 发布版本 |
| --- | --- | --- |
| `@levin/admin-framework` | 6.1.26 | 6.1.27 |

## 修复内容

- 普通分页在所有桌面布局统一按主内容区内容盒下沿与 CRUD 页面起点测算剩余高度，不再只对 `header-sidebar-nav`、`mixed-nav` 启用；统计卡片、标题、查询区、标签栏、窗口和字号变化后重新计算，`sidebar-nav` 不再出现整页纵向滚动条。
- `DynamicCrudPage` 显式关闭属性自动继承并把 `$attrs` 绑定到根 `<Page>`，恢复调用方 class/style 透传；短剧页依赖的弹性收缩规则重新生效。
- 同步合入查询面板按 rem 宽度自适应列数的修复：等宽查询面板取消固定 5 列上限，按容器宽度和总格数自适应，列间距 1rem、最小列宽 12rem、首选列宽 16rem。

## 验证

- 普通分页修复：`crud-list-height.test.ts`、`crud-page-attrs.test.ts`、`crud-content-spacing.test.ts` 共 9 项通过；`apps/bootstrap-app typecheck`、`pnpm run check:rem` 与 admin-framework 构建通过。真实页面只读浏览器验收（1666×961）：初始 `main.clientHeight = main.scrollHeight = 863`，展开查询区、开关标签栏、显示/隐藏标题区、统计区增高 40px、窗口 1400×850 / 1280×720、根字号 20px 等 14 个状态均 `overflow = 0`、`pageerror = 0`，分页可见。
- 查询面板修复：`crud-query-layout.test.ts` 8 项通过，相关 5 个测试文件 88 项通过；admin-framework、oak-base-admin 构建与类型检查通过。
- 本批 tarball 与文档门禁 1362 份文件通过，`npm publish` 成功。

## 已发布制品

| 包与版本 | 大小 | SHA-256 |
| --- | --- | --- |
| `@levin/admin-framework@6.1.27` | 5,518,804 字节 | `5abb061acf69f6dee117968d7d4240669c26c7030fe53e189ee873aa7e5d6089` |

子项目升级：`pnpm add @levin/admin-framework@~6.1.27`，更新锁文件并重新构建。仅发布前端 npm；未发布后端、未部署站点。
