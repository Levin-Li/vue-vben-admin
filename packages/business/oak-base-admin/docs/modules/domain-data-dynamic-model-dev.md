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

### 审核与上线回归

1. `model-versions.ts` 负责选择基础版本、读取冻结内容、提交审核和切换线上定义，`../design-versions` 负责历史、选版与说明窗口。通过 `formatVersionLabel` 同时显示正式版本号与毫秒级审核时间，按正式编号从新到旧排序。审核通过时由服务端自动递增编号，页面不提供编号输入。每次修改以读取的 `version` 校验并发。基础信息保存传 `version`，其他版本动作传 `expectedVersion`。
2. 对 `save`、`saveFields` 或 `saveOperations` 提供非空 `changeNote` 时，服务在同一事务保存并提审。缺少权限、并发冲突或校验失败时不允许降级为普通保存。已保存的草稿用 `submit`。仅审核通过时产生正式版本。
3. 用 `previewOnline` 读取目标的结构指纹。审核并上线省略 `versionNo`，普通上线与历史回滚传所选正式版本的编号。结构风险或并发标记不符必须阻止切换。核对已保存的工作副本、当前未保存输入和业务数据均保留。验证下线停用运行入口、重新上线仍能读取授权记录。
4. 使用 `pnpm exec vitest run domain-data-dynamic-model design-versions` 核对界面交互，另在隔离数据库验证结构与权限。参见[模型管理指南](../data-model.md)。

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
| `DataModelService.saveOperations` | 维护字段 | key、expectedVersion、operations、changeNote? |
| `DataModelService.setModelEnabled` | 启停模型 | key、enabled |
| `DataModelService.versions` | 查看历史 | key |
| `DataModelService.versionDetail` | 查看正式版本 | key、versionNo |
| `DataModelService.beginDesign` | 从基础版本开始设计 | data |
| `DataModelService.submit` | 提交审核 | data |
| `DataModelService.reject` | 打回 | data |
| `DataModelService.approve` | 审核通过 | data |
| `DataModelService.approveAndOnline` | 审核并上线 | data |
| `DataModelService.previewOnline` | 检查上线结构 | key、versionNo? |
| `DataModelService.online` | 上线或回滚 | data |
| `DataModelService.offline` | 下线 | data |

[查看操作步骤](./domain-data-dynamic-model-user.md)
