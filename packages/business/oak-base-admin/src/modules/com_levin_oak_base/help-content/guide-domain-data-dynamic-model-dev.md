# 领域数据动态模型 · 开发与测试

## 入口与边界

页面资源 `DomainDataDynamicModel`，组件 `./views/domain-data-dynamic-model/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

关联入口与内嵌视图包括 `./views/data-model-record-page/index.vue`、`./views/data-model-record/index.vue`。

基础访问权限标识为 `/DataModel/queryModels`。操作权限需要单独核对。

## 实现与回归

定义与记录接口分离。核对字段标识与存储列、类型、查询条件和角色约束，基本信息与字段分开保存时检查部分失败。覆盖旧记录兼容、非法字段、范围隔离和差异预览。

定义列表使用 DynamicCrudPage，字段设计及操作配置在专用弹窗内完成，记录页也使用公共 CRUD。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 用样例数据试填、查询并核对隐藏字段和角色范围。复制模型后重新检查操作和授权。发布使用为独立步骤，预览不代表记录页已生效。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `DataModelService.deleteModel` | 删除定义 | key、expectedVersion |
| `DataModelService.generateMenu` | 生成菜单 | key |
| `DataModelService.getDefinition` | 查询 | key |
| `DataModelService.list` | 查询 | 无 |
| `DataModelService.migrateNaming` | 同步结构 | key、expectedVersion、fingerprint |
| `DataModelService.preview` | 预览结构 | key |
| `DataModelService.previewNamingMigration` | 同步结构 | key |
| `DataModelService.queryModels` | 查询 | params |
| `DataModelService.save` | 维护 | data |
| `DataModelService.saveFields` | 维护字段 | data |
| `DataModelService.saveOperations` | 维护字段 | key、expectedVersion、operations |
| `DataModelService.setModelEnabled` | 启停模型 | key、enabled |
| `DataModelService.sync` | 同步结构 | key、expectedVersion、fingerprint |

[查看操作步骤](?doc=guide-domain-data-dynamic-model-user)
