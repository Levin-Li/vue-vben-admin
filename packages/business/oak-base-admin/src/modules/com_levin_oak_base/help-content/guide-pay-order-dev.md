# 支付订单 · 开发与测试

## 入口与边界

页面资源 `PayOrder`，组件 `./views/pay-order/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Dict/retrieveByCode`、`/PayChannel/list`、`/PayOrder/list`。操作权限需要单独核对。

## 实现与回归

检查业务单号幂等、金额单位和异步状态，拒绝跨商户访问。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 对照渠道流水与业务回执，状态未知先查询，不重复付款。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `PayOrderService.applyRefund` | 申请退款 | data?、options? |
| `PayOrderService.autoConfigPayCallbackUrl` | 自动配置支付回调地址 | params?、options? |
| `PayOrderService.clearCache` | 清除缓存 | params?、options? |
| `PayOrderService.create` | 新增 | data?、options? |
| `PayOrderService.inquiryExchangeRate` | 汇率询价 | params?、options? |
| `PayOrderService.list` | 查询列表 | params?、options? |
| `PayOrderService.pay` | App支付 | data?、options? |
| `PayOrderService.payQuery` | 支付查询 | params?、options? |
| `PayOrderService.refund` | 退款 | data?、options? |
| `PayOrderService.refundQuery` | 退款查询 | params?、options? |
| `PayOrderService.retrieve` | 查看详情 | params?、options? |

[查看操作步骤](?doc=guide-pay-order-user)
