# 客户 · 开发与测试

## 入口与边界

页面资源 `Customer`，组件 `./views/customer/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Customer/list`、`/Dict/retrieveByCode`、`/LegalSubject/list`。操作权限需要单独核对。

## 实现与回归

验证列表的字段脱敏、更新冲突和变更后回读，跳过空白的敏感字段。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 从列表和详情核实归属，使用无权账号确认数据范围。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `CustomerService.bindOwnershipStatus` | 绑定归属 | params |
| `CustomerService.adjustOwnershipStatus` | 调整归属 | params |
| `CustomerService.bindOwnership` | 绑定归属 | group、data |
| `CustomerService.adjustOwnership` | 调整归属 | group、data |
| `CustomerService.bindLegalSubject` | 更新客户 | data? |
| `CustomerService.createAndBindLegalSubject` | 更新客户 | data? |
| `CustomerService.create` | 保存客户 | data?、options? |
| `CustomerService.createMine` | 新增我的客户 | data?、options? |
| `CustomerService.mineCreateAvailable` | 新增我的客户 | 无 |
| `CustomerService.list` | 查询列表 | params?、options? |
| `CustomerService.quickAdd` | 快捷添加 | data |
| `CustomerService.quickAddMine` | 快捷添加 | data |
| `CustomerService.retrieve` | 查看详情 | params?、options? |
| `CustomerService.update` | 更新客户 | data?、options? |

[查看操作步骤](?doc=guide-customer-user)
