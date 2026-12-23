# 通知投递 · 开发与测试

## 入口与边界

页面资源 `NotificationAudit`，组件 `./views/notification-audit/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/NotificationAudit/list`。操作权限需要单独核对。

## 实现与回归

检查通道响应、重试计数与脱敏，验证重复回执处理。

只读审计列表、查询、分页与列设置使用公共 CrudPage；详情时间线及人工处理保留受控动作。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 比较接收方回执和系统状态，受理不等于送达。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `NotificationAuditService.list` | 查看通知投递审计 | params |
| `NotificationAuditService.resolveUnsent` | 核验通知未受理 | data |
| `NotificationAuditService.retrieve` | 查看通知投递审计 | params |
| `NotificationAuditService.retry` | 重试通知投递 | data |

[查看操作步骤](?doc=guide-notification-audit-user)
