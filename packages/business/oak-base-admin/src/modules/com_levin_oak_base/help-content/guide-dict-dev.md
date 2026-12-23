# 数据字典 · 开发与测试

## 入口与边界

页面资源 `Dict`，组件 `./views/dict/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Dict/list`。操作权限需要单独核对。

## 实现与回归

检查字典编码、重复键与缓存更新；字段值不能随翻译变化。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 在使用该字典的表单中选择并回读，确认显示名称和存储值对应。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `DictService.clearCache` | 清除缓存 | params?、options? |
| `DictService.create` | 新增 | data?、options? |
| `DictService.delete` | 删除 | params?、options? |
| `DictService.list` | 查询列表 | params?、options? |
| `DictService.retrieve` | 查看详情 | params?、options? |
| `DictService.retrieveByCode` | 通过编码查看详情 | params?、options? |
| `DictService.stat` | 统计 | params?、options? |
| `DictService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-dict-user)
