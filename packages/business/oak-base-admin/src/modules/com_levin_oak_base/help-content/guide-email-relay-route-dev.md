# 邮件中转路由 · 开发与测试

## 入口与边界

页面资源 `EmailRelayRoute`，组件 `./views/email-relay-route/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/EmailRelayRoute/list`。操作权限需要单独核对。

## 实现与回归

按入口规则排查匹配冲突，核验同一邮件去重、路由环和投递失败。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 用隔离地址核对命中路由、循环保护和投递状态。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `EmailRelayRouteService.list` | 查询列表 | params?、options? |
| `EmailRelayRouteService.create` | 新增 | data?、options? |
| `EmailRelayRouteService.update` | 更新 | data?、options? |
| `EmailRelayRouteService.delete` | 删除 | params?、options? |
| `EmailRelayRouteService.retrieve` | 查看详情 | params?、options? |
| `EmailRelayRouteService.preview` | 预检 | data?、options? |
| `EmailRelayRouteService.previewDns` | 预检DNS | data?、options? |
| `EmailRelayRouteService.testConfiguration` | 测试邮件中转配置 | data?、options? |
| `EmailRelayRouteService.syncDns` | 同步或修复邮件中转 DNS | data?、options? |
| `EmailRelayRouteService.sync` | 同步 | data?、options? |
| `EmailRelayRouteService.autoConfigure` | 自动配置邮件中转 | data?、options? |
| `EmailRelayRouteService.removeProviderResource` | 删除提供商资源 | data?、options? |

[查看操作步骤](?doc=guide-email-relay-route-user)
