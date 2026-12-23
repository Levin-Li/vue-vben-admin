# 流控规则 · 开发与测试

## 入口与边界

页面资源 `TrafficControlRule`，组件 `./views/traffic-control-rule/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/TrafficControlRule/list`。操作权限需要单独核对。

## 实现与回归

检查规则顺序、并发计数、时间窗口与恢复，无权请求不得因流控例外获权。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 在测试环境验证窗口内阈值两侧的行为，确认不影响其他范围。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `TrafficControlRuleService.batchCreate` | 批量新增 | data?、options? |
| `TrafficControlRuleService.batchDelete` | 批量删除 | params?、options? |
| `TrafficControlRuleService.batchUpdate` | 批量更新 | data?、options? |
| `TrafficControlRuleService.clearCache` | 清除缓存 | params?、options? |
| `TrafficControlRuleService.create` | 新增 | data?、options? |
| `TrafficControlRuleService.delete` | 删除 | params?、options? |
| `TrafficControlRuleService.list` | 查询列表 | params?、options? |
| `TrafficControlRuleService.retrieve` | 查看详情 | params?、options? |
| `TrafficControlRuleService.stat` | 统计 | params?、options? |
| `TrafficControlRuleService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-traffic-control-rule-user)
