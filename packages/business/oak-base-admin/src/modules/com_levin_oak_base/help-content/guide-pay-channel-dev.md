# 支付渠道 · 开发与测试

## 入口与边界

页面资源 `PayChannel`，组件 `./views/pay-channel/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Dict/retrieveByCode`、`/PayChannel/list`。操作权限需要单独核对。

## 实现与回归

隔离商户和密钥，回调需验证签名、金额和重复通知。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 检查配置归属、可用状态和回调地址，验证限用沙箱。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `PayChannelService.batchCreate` | 批量新增 | data?、options? |
| `PayChannelService.batchDelete` | 批量删除 | params?、options? |
| `PayChannelService.batchUpdate` | 批量更新 | data?、options? |
| `PayChannelService.clearCache` | 清除缓存 | params?、options? |
| `PayChannelService.create` | 新增 | data?、options? |
| `PayChannelService.delete` | 删除 | params?、options? |
| `PayChannelService.list` | 查询列表 | params?、options? |
| `PayChannelService.retrieve` | 查看详情 | params?、options? |
| `PayChannelService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-pay-channel-user)
