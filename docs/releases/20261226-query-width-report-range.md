# 单行查询扩张上限与日期范围最小宽度发布

以 `21151f635` 为比较基线，`pnpm run plan:packages -- --since=21151f635` 选出 2 个公共前端包：

| 包 | 原版本 | 发布版本 |
| --- | --- | --- |
| `@levin/admin-framework` | 6.1.28 | 6.1.29 |
| `@levin/oak-base-admin` | 6.1.22 | 6.1.23 |

## 修复内容

- 单行查询余量按同比例分配的上限由 1.5 倍调整为 2 倍，固定宽度字段与按钮仍不参与扩张。
- 报表筛选中的日期范围（16.25rem）和日期时间范围（32.5rem）按参数类型保留最小占位宽度；报表运行时在流式换行/滚动布局下使用参数最小宽度变量，避免完整两端日期被通用栅格列宽压缩。
- 同步更新查询布局/报表中心文档、菜单权限报告中的行号引用和 oak 帮助文档 manifest 版本。

## 验证

- `crud-query-layout.test.ts` 9 项、`report-runtime-view.test.ts` 47 项通过，合计 56 项通过。
- 标准 tarball 与文档门禁通过，`npm publish` 成功。

## 已发布制品

| 包与版本 | 大小 | SHA-256 |
| --- | --- | --- |
| `@levin/admin-framework@6.1.29` | 5,535,321 字节 | `b09bcfd4a63c487335419357d5c6723c4d0ce52c38109ad471e76202d82a8dcb` |
| `@levin/oak-base-admin@6.1.23` | 8,360,899 字节 | `81a867936eeed2a78b0d2e3959ae1a9bc49bd113edf3c83610de626f58c39df7` |

子项目升级：`pnpm add @levin/admin-framework@~6.1.29 @levin/oak-base-admin@~6.1.23`，更新锁文件并重新构建。仅发布前端 npm；未发布后端、未部署站点。
