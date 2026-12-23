# 工单受理小组 · 开发与测试

## 入口与边界

页面资源 `TicketQueue`，组件 `./views/ticket-queue/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/TicketQueueAction/list`。操作权限需要单独核对。

## 实现与回归

检查队列有效性、成员资格和组织边界；同一工单不能被重复分派。

列表、查询、分页、列设置与刷新使用公共 CrudPage；保存及启停保留专用受控接口。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 用测试工单核对入组和候选人，停用前检查未结工单。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `TicketQueueService.list` | 查询工单受理队列 | params |
| `TicketQueueService.retrieve` | 查看工单受理队列 | params |
| `TicketQueueService.save` | 保存工单受理队列 | data |
| `TicketQueueService.setEnabled` | 启用或停用工单受理队列 | data |

[查看操作步骤](?doc=guide-ticket-queue-user)
