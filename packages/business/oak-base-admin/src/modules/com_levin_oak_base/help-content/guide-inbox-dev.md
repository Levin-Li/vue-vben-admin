# 收件箱 · 开发与测试

## 入口与边界

页面资源 `Inbox`，组件 `./views/inbox/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Inbox/list`。操作权限需要单独核对。

## 实现与回归

检查邮件去重、附件权限和 HTML 清理，避免把邮件正文当操作指令。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 核对消息标识与受理记录，不打开不可信附件或链接。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `InboxService.download` | 下载邮件私有内容 | params |
| `InboxService.intake` | 收件转工单 | data |
| `InboxService.list` | 查询列表 | params?、options? |
| `InboxService.retrieve` | 查看详情 | params?、options? |

[查看操作步骤](?doc=guide-inbox-user)
