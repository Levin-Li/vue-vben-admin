# 资金账户 · 开发与测试

## 入口与边界

页面资源 `FundAccount`，组件 `./views/fund-account/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Dict/retrieveByCode`、`/FundAccount/list`。操作权限需要单独核对。

## 实现与回归

校验币种、精度与并发一致性，测试账务只使用独立账本。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 按同一时间点与账户日志核对差额，禁止为对账直接改余额。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `FundAccountService.clearCache` | 清除缓存 | params?、options? |
| `FundAccountService.create` | 新增 | data?、options? |
| `FundAccountService.exList` | 查询列表 | params?、options? |
| `FundAccountService.getMatchedFundExchangeRuleList` | 获取资金账户匹配的兑换规则列表 | params?、options? |
| `FundAccountService.getMatchedPayChannelList` | 获取资金账户匹配的支付通道列表 | params?、options? |
| `FundAccountService.gift` | 赠送金额 | params?、options? |
| `FundAccountService.list` | 查询列表 | params?、options? |
| `FundAccountService.qrCodeRecharge` | 二维码充值 | params?、options? |
| `FundAccountService.qrCodeRechargeExchange` | 二维码充值+兑换 | params?、options? |
| `FundAccountService.retrieve` | 查看详情 | params?、options? |
| `FundAccountService.stat` | 统计 | params?、options? |

[查看操作步骤](?doc=guide-fund-account-user)
