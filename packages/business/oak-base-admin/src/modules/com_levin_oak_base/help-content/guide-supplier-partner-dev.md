# 供应伙伴 · 开发与测试

## 入口与边界

页面资源 `SupplierPartner`，组件 `./views/supplier-partner/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/SupplierPartner/list`。操作权限需要单独核对。

## 实现与回归

检查主体标识、组织范围及停用伙伴在历史记录中的回显。

使用 PartnerCrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 从供应伙伴与引用方核对同一主体，避免误用渠道伙伴。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `SupplierPartnerService.bindOwnershipStatus` | 绑定归属 | params |
| `SupplierPartnerService.adjustOwnershipStatus` | 调整归属 | params |
| `SupplierPartnerService.bindOwnership` | 绑定归属 | group、data |
| `SupplierPartnerService.adjustOwnership` | 调整归属 | group、data |
| `SupplierPartnerService.bindLegalSubject` | 更新供应伙伴 | data? |
| `SupplierPartnerService.createAndBindLegalSubject` | 更新供应伙伴 | data? |
| `SupplierPartnerService.create` | 保存供应伙伴 | data?、options? |
| `SupplierPartnerService.createMine` | 新增我的供应伙伴 | data?、options? |
| `SupplierPartnerService.mineCreateAvailable` | 新增我的供应伙伴 | 无 |
| `SupplierPartnerService.list` | 查询列表 | params?、options? |
| `SupplierPartnerService.quickAdd` | 快捷添加 | data |
| `SupplierPartnerService.quickAddMine` | 快捷添加 | data |
| `SupplierPartnerService.retrieve` | 查看详情 | params?、options? |
| `SupplierPartnerService.update` | 更新供应伙伴 | data?、options? |

[查看操作步骤](?doc=guide-supplier-partner-user)
