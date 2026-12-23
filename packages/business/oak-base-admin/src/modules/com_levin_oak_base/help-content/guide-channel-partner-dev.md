# 渠道伙伴 · 开发与测试

## 入口与边界

页面资源 `ChannelPartner`，组件 `./views/channel-partner/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/ChannelPartner/list`。操作权限需要单独核对。

## 实现与回归

区分渠道、客户和供应关系；验证重复登记及跨组织不可见。

使用 PartnerCrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 从伙伴列表按标识检索，核对关联主体和可见范围。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `ChannelPartnerService.bindOwnershipStatus` | 绑定归属 | params |
| `ChannelPartnerService.adjustOwnershipStatus` | 调整归属 | params |
| `ChannelPartnerService.bindOwnership` | 绑定归属 | group、data |
| `ChannelPartnerService.adjustOwnership` | 调整归属 | group、data |
| `ChannelPartnerService.bindLegalSubject` | 更新渠道伙伴 | data? |
| `ChannelPartnerService.createAndBindLegalSubject` | 更新渠道伙伴 | data? |
| `ChannelPartnerService.create` | 保存渠道伙伴 | data?、options? |
| `ChannelPartnerService.createMine` | 新增我的渠道伙伴 | data?、options? |
| `ChannelPartnerService.mineCreateAvailable` | 新增我的渠道伙伴 | 无 |
| `ChannelPartnerService.list` | 查询列表 | params?、options? |
| `ChannelPartnerService.quickAdd` | 快捷添加 | data |
| `ChannelPartnerService.quickAddMine` | 快捷添加 | data |
| `ChannelPartnerService.retrieve` | 查看详情 | params?、options? |
| `ChannelPartnerService.update` | 更新渠道伙伴 | data?、options? |

[查看操作步骤](?doc=guide-channel-partner-user)
