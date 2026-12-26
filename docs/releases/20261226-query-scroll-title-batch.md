# 查询面板、页面标题字号与滚动条批次发布

以 `448967c3a` 为比较基线，`pnpm run plan:packages -- --since=448967c3a` 选出 5 个公共前端包：

| 包 | 原版本 | 发布版本 |
| --- | --- | --- |
| `@vben-core/foundation` | 6.1.6 | 6.1.7 |
| `@vben/runtime` | 6.1.3 | 6.1.4 |
| `@vben/layouts` | 6.1.7 | 6.1.8 |
| `@levin/admin-framework` | 6.1.27 | 6.1.28 |
| `@levin/oak-base-admin` | 6.1.21 | 6.1.22 |

## 更新内容

- foundation/runtime/layouts/admin-framework：新增页面主标题字号偏好 `pageHeadingFontSize`，基础变量、偏好配置、语言文案和设置抽屉联动。
- admin-framework：区分查询面板与表头行内按钮组占位；表格滚动条按方向在滚动时显示并统一全局细条标准，悬停 800ms 后显示，移出 800ms 后隐藏。
- admin-framework / oak-base-admin：标签化配置改用 `taggingDisplay` 并扩展名称关键字，标签化沿用列换行策略并改称标签化；同步列表、详情展示文档与页面显示设置帮助说明、manifest。

## 验证

- 定向运行 10 个测试文件，187 项通过、1 项失败；失败为既有 `packages/@core/preferences/__tests__/preferences.test.ts` 中 `--header-menu-background` 未清空，已在未发布基线 `448967c3a` 的同一文件复现，不是本批回归，本次未改该既有问题。
- 标准发布入口 5 个包均发布成功，tarball/文档门禁通过。

## 已发布制品

| 包与版本 | 大小 | SHA-256 |
| --- | --- | --- |
| `@vben-core/foundation@6.1.7` | 2,427,614 字节 | `6b400402bf71d44f9ce9b05118f2b09fd68e00bd6be87577188d67ef49e84077` |
| `@vben/runtime@6.1.4` | 2,446,535 字节 | `b63a255777f023fbf158996f9f88c82ecb4f11caaec1bca019ee9b484b5001bd` |
| `@vben/layouts@6.1.8` | 2,491,409 字节 | `ab813065a605114379ed630a4d9aa0c00a627b768b0ef61789ff3f8ce68c6b8b` |
| `@levin/admin-framework@6.1.28` | 5,533,624 字节 | `6649560882df8c31db6312be3262cedaf7e5dab61313d8828284006f53dd9380` |
| `@levin/oak-base-admin@6.1.22` | 8,358,723 字节 | `6076e9ef768e0fdbf133be248352b296b6bb58b6be5c41d1685210dbfa058360` |

子项目需同步升级以上 5 个包并更新锁文件后重新构建；本轮只发布前端 npm，未发布后端、未部署站点。
