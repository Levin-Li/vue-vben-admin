# 审计报告 · 开发与测试

## 入口与边界

页面资源 `AuditReport`，组件 `./views/audit-report/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/AuditReport/list`、`/Dict/retrieveByCode`。操作权限需要单独核对。

## 实现与回归

比较聚合口径与明细，覆盖越权读取、敏感字段及导出权限。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 抽取一个异常核验原始操作及处理人，避免仅按汇总判断。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `AuditReportService.list` | 查询列表 | params?、options? |
| `AuditReportService.retrieve` | 查看详情 | params?、options? |

[查看操作步骤](?doc=guide-audit-report-user)
