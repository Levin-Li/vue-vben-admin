# 邀请链接 · 开发与测试

## 入口与边界

页面资源 `InvitationLink`，组件 `./views/invitation-link/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/InvitationLink/list`。操作权限需要单独核对。

## 实现与回归

邀请令牌须按作用域及有效期校验，禁止将完整链接写入日志或工具描述。

查询、创建、列表、详情和列设置使用公共 CrudPage；复制与作废走专用授权动作。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 用隔离账号验证有效、失效和过期场景。不要在公开渠道展示链接。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `InvitationLinkService.canInviteChildAdmin` | 邀请子组织管理员 | 无 |
| `InvitationLinkService.canInviteOrgAdmin` | 邀请组织管理员 | 无 |
| `InvitationLinkService.copyLink` | 复制我的邀请链接 | id |
| `InvitationLinkService.createChannelPartner` | 创建渠道伙伴邀请 | data |
| `InvitationLinkService.createCustomer` | 创建客户邀请 | data |
| `InvitationLinkService.createInternal` | 创建内部用户邀请 | data |
| `InvitationLinkService.createMember` | 创建会员用户邀请 | data |
| `InvitationLinkService.createSupplierPartner` | 创建供应伙伴邀请 | data |
| `InvitationLinkService.list` | 查看我的邀请链接 | data |
| `InvitationLinkService.queryTenants` | 查看我的邀请链接 | 无 |
| `InvitationLinkService.retrieve` | 查看我的邀请链接 | id |
| `InvitationLinkService.revoke` | 作废我的邀请链接 | id、reason |

[查看操作步骤](?doc=guide-invitation-link-user)
