# 组织用户选择器搜索弹层闪烁修复发布

以最近发布提交 `b95584a91` 为比较基线，`pnpm run plan:packages -- --since=b95584a91` 仅选出 `@levin/admin-framework`。

| 包 | 原版本 | 发布版本 |
| --- | --- | --- |
| `@levin/admin-framework` | 6.1.22 | 6.1.23 |

## 修复内容

`user-org-selector.vue` 的 `updatePopupPosition()` 在 ResizeObserver/样式变化回调中反复写入内联 `min-width: 0 !important`。AntD 搜索或尺寸变化时会回写内联宽度；两者互相触发，弹层尺寸在约 50 次/秒内反复切换并闪烁（输入关键词、无匹配候选时尤其明显）。

本次把 `min-width: 0` 移到 `.user-org-selector__dropdown` 样式表规则中，移除 ResizeObserver 回调里的内联 `min-width` 写入，保留原有 `max-width`、`max-height`、定位和滚动行为。样式表的 `!important` 可覆盖 AntD 回写的普通内联值，不再由内联属性互相覆盖。

## 验证

- `user-org-selector.test.ts`：22 项通过（含新增的最小宽度约束回归）。
- `adaptive-controls.spec.ts` 选择器用例 3 项通过（可见区域、向上翻转、缩放、手机软键盘、整页缩放及新增的“无匹配搜索时弹层尺寸不反复抖动”）；新用例在修复前失败（600ms 内 48 次 style mutation），修复后通过。
- `adaptive-controls.spec.ts` 全文件 6 项中 5 项通过；“长表单按逻辑视口限宽限高”在未应用本修复的基线上同样失败，属既有问题，不计入本次回归。
- 标准 tarball 与文档完整性门禁通过（1353 份文件），`npm publish` 返回成功。

## 已发布制品

| 包与版本 | 大小 | SHA-256 |
| --- | --- | --- |
| `@levin/admin-framework@6.1.23` | 5,499,345 字节 | `59685f29c9884e6c190093d6d0916c509640bdd4f6e419326d8d1e168e17eeb0` |

子项目升级：`pnpm add @levin/admin-framework@~6.1.23`，更新锁文件并重新构建。仅发布前端 npm；未发布后端、未部署站点。
