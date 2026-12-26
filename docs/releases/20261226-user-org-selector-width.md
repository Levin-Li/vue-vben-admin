# 组织用户选择器弹层宽度修复发布

以 `14d052c2a` 为比较基线，`pnpm run plan:packages -- --since=14d052c2a` 仅选出 `@levin/admin-framework`。

| 包 | 原版本 | 发布版本 |
| --- | --- | --- |
| `@levin/admin-framework` | 6.1.23 | 6.1.24 |

## 修复内容

6.1.23 将内联 `min-width: 0 !important` 移到 `.user-org-selector__dropdown` 样式表阻止了 ResizeObserver 循环闪烁，但同时也让弹层宽度只能按内容收缩，窄于上方的选择框，且搜索候选为空时尤其明显。

6.1.24 移除该 `min-width: 0 !important` 覆盖；`updatePopupPosition()` 改为按当前触发框宽度和可用视口宽度计算下限：

```text
min-width = viewportToLayout(min(trigger.width, widthLimit))
```

写回带 `!important` 的内联最小宽度后，弹层至少与上方触发框等宽，同时不会超出当前视口；窗口尺寸变化时也使用当前触发框宽度，不再沿用 AntD 打开时的旧 `containerWidth`。保留原有 `max-width`、`max-height`、定位和滚动行为，搜索输入不会再触发反复的样式互写。

## 验证

- `user-org-selector.test.ts` 22 项通过。
- `adaptive-controls.spec.ts` 选择器 3 项通过（含无匹配搜索尺寸稳定及“弹层宽度不低于触发框宽度”断言；移除最小宽度覆盖时该用例失败，改为按当前触发框计算后通过）。
- 标准 tarball 与文档门禁 1353 份文件通过，`npm publish` 返回成功。

## 已发布制品

| 包与版本 | 大小 | SHA-256 |
| --- | --- | --- |
| `@levin/admin-framework@6.1.24` | 5,499,129 字节 | `07ea08bef8f3e8c595d4e5e6adafe7a74abfa4e8cb8432b0a6fb3d5f02256b5e` |

子项目升级：`pnpm add @levin/admin-framework@~6.1.24`，更新锁文件并重新构建。仅发布前端 npm；未发布后端、未部署站点。
