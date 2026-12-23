# 客服工单 · 开发与测试

## 入口与边界

页面资源 `Ticket`，组件 `./views/ticket/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/TicketAction/list`、`/TicketAction/messages`、`/TicketAction/retrieve`。操作权限需要单独核对。

## 实现与回归

核对工单版本、流转权限与附件授权；发送动作独立审批。

列表、查询、分页与列设置使用公共 CrudPage；会话、回复和外发动作保留受控工作台。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 检查回复与状态变化，区分内部备注和发给客户的回复。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `TicketService.createInternal` | 发起系统内工单 | data |
| `TicketService.queueChoices` | 查询工单受理小组选项 | params |
| `TicketService.workbench` | 查询个人工单工作台 | params |
| `TicketService.tagOptions` | 查询工单标签选项 | params |
| `TicketService.categoryOptions` | 查询工单标签选项 | params |
| `TicketService.updateCategory` | 修改工单标签 | data |
| `TicketService.updateTags` | 修改工单标签 | data |
| `TicketService.unreadTickets` | 查询工单未读 | data |
| `TicketService.unreadTicketCounts` | 查询工单未读 | data |
| `TicketService.markTicketRead` | 确认工单消息已读 | data |
| `TicketService.resolveNotification` | 定位工单通知 | id |
| `TicketService.replyInternal` | 站内回复工单 | data |
| `TicketService.screenshot` | 下载工单截图 | params |
| `TicketService.assign` | 分派客服工单 | data |
| `TicketService.attachmentDownload` | 下载工单附件 | params |
| `TicketService.close` | 关闭客服工单 | data |
| `TicketService.confirmContact` | 核验工单联系人 | data |
| `TicketService.list` | 查询客服工单 | params |
| `TicketService.message` | 查看工单消息 | params |
| `TicketService.messages` | 查询工单消息 | params |
| `TicketService.outbound` | 查看工单外发结果 | params |
| `TicketService.reopen` | 重开客服工单 | data |
| `TicketService.reply` | 发送工单邮件回复 | data |
| `TicketService.resolve` | 解决客服工单 | data |
| `TicketService.resolveOutboundUnsent` | 核验工单邮件未受理 | data |
| `TicketService.retrieve` | 查看客服工单 | params |
| `TicketService.retryOutbound` | 重试工单发送前失败 | data |
| `TicketService.start` | 开始处理工单 | data |

[查看操作步骤](?doc=guide-ticket-user)
