# 服务插件设置 · 开发与测试

## 入口与边界

页面资源 `ServicePluginSetting`，组件 `./views/service-plugin-setting/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/ServicePlugin/list`、`/ServicePlugin/providerSelectionModes`、`/ServicePluginSetting/list`。操作权限需要单独核对。

## 实现与回归

检查插件标识、供应商、Schema 与租户范围，覆盖空凭据保留、换钥和脱敏错误。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 重开配置确认生效范围，检查错误类别。连通性测试可能触发外部服务，需单独授权。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `ServicePluginSettingService.checkConnectivity` | 查看详情 | data、version |
| `ServicePluginSettingService.batchCreate` | 批量新增 | data?、options? |
| `ServicePluginSettingService.batchDelete` | 批量删除 | params?、options? |
| `ServicePluginSettingService.batchUpdate` | 批量更新 | data?、options? |
| `ServicePluginSettingService.create` | 新增 | data?、options? |
| `ServicePluginSettingService.delete` | 删除 | params?、options? |
| `ServicePluginSettingService.list` | 查询列表 | params?、options? |
| `ServicePluginSettingService.retrieve` | 查看详情 | params?、options? |
| `ServicePluginSettingService.stat` | 统计 | params?、options? |
| `ServicePluginSettingService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-service-plugin-setting-user)
