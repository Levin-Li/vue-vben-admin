# 工作流通知路由 · 开发与测试

## 入口与边界

页面资源 `WorkflowNotificationRoute`，组件 `./views/workflow-notification-route/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/WorkflowNotificationRoute/list`。操作权限需要单独核对。

## 实现与回归

区分路由匹配、通知生成和异步投递。覆盖无接收人、禁用、失败重试与重复事件。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 用隔离测试事件核对接收人、事件与投递状态。规则匹配不代表消息已送达。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `WorkflowNotificationRouteService.create` | 新增 | data |
| `WorkflowNotificationRouteService.list` | 查询列表 | params |
| `WorkflowNotificationRouteService.remove` | 删除 | params |
| `WorkflowNotificationRouteService.retrieve` | 查看详情 | params |
| `WorkflowNotificationRouteService.update` | 更新 | data |

[查看操作步骤](?doc=guide-workflow-notification-route-user)
