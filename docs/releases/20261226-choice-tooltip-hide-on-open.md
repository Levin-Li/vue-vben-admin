# 展开选择器时隐藏已显示提示修复发布

以 `9e9a0af74` 为比较基线，`pnpm run plan:packages -- --since=9e9a0af74` 仅选出 `@levin/admin-framework`。

| 包 | 原版本 | 发布版本 |
| --- | --- | --- |
| `@levin/admin-framework` | 6.1.25 | 6.1.26 |

## 修复内容

6.1.25 已让新提示只在截断时显示，并在 `show` 中跳开展开状态，但已经显示的提示在随后展开下拉时不会自动消失。本次在状态更新时检查已描述元素，若其选择器处于 `.ant-select-open` 状态则立即隐藏，避免“已选值提示 + 下方完整选项”重复出现。下拉收起后，在文字仍被截断时可再次悬停查看；字段足够宽时仍不显示提示。

## 验证

- `enum-option-presentation.test.ts` 与 `form-control-presentation.test.ts` 共 14 项通过；新增“提示显示后展开下拉即隐藏”的回归。
- 标准 tarball 与文档门禁 1356 份文件通过，`npm publish` 成功。

## 已发布制品

| 包与版本 | 大小 | SHA-256 |
| --- | --- | --- |
| `@levin/admin-framework@6.1.26` | 5,512,306 字节 | `527b78315f7aa71851b916d23587e0b495eab991d5ae7fc33b39230804dcdd85` |

子项目升级：`pnpm add @levin/admin-framework@~6.1.26`，更新锁文件并重新构建。仅发布前端 npm；未发布后端、未部署站点。
