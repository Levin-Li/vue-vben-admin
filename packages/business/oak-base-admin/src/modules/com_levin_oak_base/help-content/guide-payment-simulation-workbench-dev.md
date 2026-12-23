# 支付模拟工作台 · 开发与测试

## 入口与边界

页面资源 `PaymentSimulationWorkbench`，组件 `./views/payment-simulation-workbench/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

## 实现与回归

断言模拟通道隔离，验证回调重复、乱序和未支付场景。

支付模拟动作与结果。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 核对订单状态和事件记录，不接入正式商户。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `PaymentSimulationWorkbenchService.status` | 查看状态 | params?、options? |
| `PaymentSimulationWorkbenchService.createOrder` | 创建测试订单 | data?、options? |
| `PaymentSimulationWorkbenchService.advanceConfirmation` | 推进确认数 | data?、options? |
| `PaymentSimulationWorkbenchService.query` | 查询状态 | params?、options? |
| `PaymentSimulationWorkbenchService.expire` | 模拟过期 | data?、options? |
| `PaymentSimulationWorkbenchService.callback` | 发送模拟回调 | data?、options? |

[查看操作步骤](?doc=guide-payment-simulation-workbench-user)
