# 选择项提示仅在截断且列表收起时显示发布

以 `6a35f1e48` 为比较基线，`pnpm run plan:packages -- --since=6a35f1e48` 仅选出 `@levin/admin-framework`；6.1.0 当前同时包含此前已合入的未发版修复，按同一棵树一并构建。

| 包 | 原版本 | 发布版本 |
| --- | --- | --- |
| `@levin/admin-framework` | 6.1.24 | 6.1.25 |

## 修复内容

- 枚举说明不再绕过溢出判断：只有元素真实被截断（`scrollWidth > clientWidth + 1`）时才显示悬浮说明；字段足够宽时不显示。
- 下拉已展开（`.ant-select-open`）时不再显示已选值的悬浮提示，避免下方选项已完整展示时又出现一个重复的“名称（说明）”提示。
- 保留原有枚举名称、说明元数据、值、查询和业务接口，不改动列表标签与详情展示。

## 验证

- `form-control-presentation.test.ts` 9 项、`enum-option-presentation.test.ts` 5 项通过（包含宽文本不提示、截断才提示、下拉展开不重复提示、Escape 隐藏）。
- `form-choice-presentation.spec.ts` 全文件 10 项浏览器 E2E 通过。
- 标准 tarball 与文档门禁 1356 份文件通过，`npm publish` 成功。

## 已发布制品

| 包与版本 | 大小 | SHA-256 |
| --- | --- | --- |
| `@levin/admin-framework@6.1.25` | 5,512,197 字节 | `7dc3334d90881af1916cf5ea4b1e4fbe4a96b24048ca331bcb220a0f4a20c4dc` |

子项目升级：`pnpm add @levin/admin-framework@~6.1.25`，更新锁文件并重新构建。仅发布前端 npm；未发布后端、未部署站点。
