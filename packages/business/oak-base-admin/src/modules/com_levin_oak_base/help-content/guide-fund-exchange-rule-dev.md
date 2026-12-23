# 资金兑换规则 · 开发与测试

## 入口与边界

页面资源 `FundExchangeRule`，组件 `./views/fund-exchange-rule/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/FundExchangeRule/list`。操作权限需要单独核对。

## 实现与回归

检查比例精度、生效时间、负值拒绝与规则冲突；不得调用真实扣款做测试。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 比较最小值、上限和舍入后的目标数值，实际兑换需另行确认。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `FundExchangeRuleService.batchCreate` | 批量新增 | data?、options? |
| `FundExchangeRuleService.batchDelete` | 批量删除 | params?、options? |
| `FundExchangeRuleService.batchUpdate` | 批量更新 | data?、options? |
| `FundExchangeRuleService.clearCache` | 清除缓存 | params?、options? |
| `FundExchangeRuleService.create` | 新增 | data?、options? |
| `FundExchangeRuleService.delete` | 删除 | params?、options? |
| `FundExchangeRuleService.list` | 查询列表 | params?、options? |
| `FundExchangeRuleService.retrieve` | 查看详情 | params?、options? |
| `FundExchangeRuleService.stat` | 统计 | params?、options? |
| `FundExchangeRuleService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-fund-exchange-rule-user)
