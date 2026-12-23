# 结算单 · 开发与测试

## 入口与边界

页面资源 `SettlementOrder`，组件 `./views/settlement-order/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/LegalSubject/list`、`/SettlementOrder/list`。操作权限需要单独核对。

## 实现与回归

关注账期边界、舍入、退款和重复结算保护，不在生产测试资金流转。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 与支付订单及资金流水独立核对，差异未确认前不要结算。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `SettlementOrderService.bindOwnershipStatus` | 绑定归属 | params |
| `SettlementOrderService.adjustOwnershipStatus` | 调整归属 | params |
| `SettlementOrderService.bindOwnership` | 绑定归属 | group、data |
| `SettlementOrderService.adjustOwnership` | 调整归属 | group、data |
| `SettlementOrderService.abandon` | 废弃 | data |
| `SettlementOrderService.adjustAmount` | 协商调整金额 | data |
| `SettlementOrderService.confirm` | 确认 | data |
| `SettlementOrderService.confirmReceipt` | 确认收款 | data |
| `SettlementOrderService.create` | 创建结算单 | payload、options? |
| `SettlementOrderService.invoice` | 开票 | data |
| `SettlementOrderService.list` | 查询列表 | payload、options? |
| `SettlementOrderService.preparePayment` | 进入待打款 | data |
| `SettlementOrderService.readFinancialDetails` | 查看结算资料 | payload、options? |
| `SettlementOrderService.registerPayment` | 登记打款 | data |
| `SettlementOrderService.retrieve` | 查看详情 | payload、options? |
| `SettlementOrderService.returnInvoice` | 退回发票 | data |
| `SettlementOrderService.update` | 修改结算单 | payload、options? |

[查看操作步骤](?doc=guide-settlement-order-user)
