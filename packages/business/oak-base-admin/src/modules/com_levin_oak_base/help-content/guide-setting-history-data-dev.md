# 设置历史数据 · 开发与测试

## 入口与边界

页面资源 `SettingHistoryData`，组件 `./views/setting-history-data/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Dict/retrieveByCode`、`/SettingHistoryData/list`。操作权限需要单独核对。

## 实现与回归

只读比较历史快照与当前版本，敏感字段不回显；恢复视为新的授权写入。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 对照当前生效配置，恢复前检查之后是否还有其他修改。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `SettingHistoryDataService.delete` | 删除 | params?、options? |
| `SettingHistoryDataService.list` | 查询列表 | params?、options? |
| `SettingHistoryDataService.retrieve` | 查看详情 | params?、options? |
| `SettingHistoryDataService.restore` | 恢复数据 | data?、options? |

[查看操作步骤](?doc=guide-setting-history-data-user)
