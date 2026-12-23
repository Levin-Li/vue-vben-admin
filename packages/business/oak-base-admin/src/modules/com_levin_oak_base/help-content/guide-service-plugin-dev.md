# 服务插件 · 开发与测试

## 入口与边界

页面资源 `ServicePlugin`，组件 `./views/service-plugin/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/ServicePlugin/list`、`/ServicePlugin/providerSelectionModeOptions`、`/ServicePlugin/providerSelectionModes`。操作权限需要单独核对。

## 实现与回归

区分插件定义、供应商和配置实例。用受控 Schema 验证参数，不执行目录中的脚本。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 对照插件标识检查供应商是否匹配。目录存在不表示已启用。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `ServicePluginService.batchCreate` | 批量新增 | data?、options? |
| `ServicePluginService.batchDelete` | 批量删除 | params?、options? |
| `ServicePluginService.batchUpdate` | 批量更新 | data?、options? |
| `ServicePluginService.clearCache` | 清除缓存 | params?、options? |
| `ServicePluginService.create` | 新增 | data?、options? |
| `ServicePluginService.delete` | 删除 | params?、options? |
| `ServicePluginService.list` | 查询列表 | params?、options? |
| `ServicePluginService.providerSelectionModeOptions` | 查询列表 | options? |
| `ServicePluginService.providerSelectionModes` | 查询列表 | options? |
| `ServicePluginService.retrieve` | 查看详情 | params?、options? |
| `ServicePluginService.stat` | 统计 | params?、options? |
| `ServicePluginService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-service-plugin-user)
