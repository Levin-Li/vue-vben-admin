# 数据集管理 · 开发与测试

## 入口与边界

页面资源 `ReportDataset`，组件 `./views/report-shared-dataset/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/ReportDataset/list`、`/ReportDataset/siteTenantViewAvailable`。操作权限需要单独核对。

## 实现与回归

验证关联基数、字段权限、参数、聚合与空值。区分固定发布版本的共享引用与复制成独立副本。

共享数据集基本信息通过公共动态 CRUD 维护，字段和关联使用报表设计器。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 对照明细主键和聚合值排查重复关联。已引用版本与草稿分开核对。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `ReportSharedDatasetService.siteTenantViewAvailable` | 查询列表 | 无 |
| `ReportSharedDatasetService.createLocalCatalog` | 新增 | tenantId? |
| `ReportSharedDatasetService.updateLocalCatalog` | 更新 | tenantId? |
| `ReportSharedDatasetService.createDesignSources` | 新增 | tenantId? |
| `ReportSharedDatasetService.createDesignMetadata` | 新增 | id、tenantId? |
| `ReportSharedDatasetService.updateDesignSources` | 更新 | tenantId? |
| `ReportSharedDatasetService.updateDesignMetadata` | 更新 | id、tenantId? |
| `ReportSharedDatasetService.list` | 查询列表 | data、silent?、headers? |
| `ReportSharedDatasetService.published` | 查看详情 | id、tenantId? |
| `ReportSharedDatasetService.copyFromReport` | 新增 | data |
| `ReportSharedDatasetService.draft` | 查看详情 | id、tenantId? |
| `ReportSharedDatasetService.createBasic` | 新增 | data |
| `ReportSharedDatasetService.updateBasic` | 更新 | data |
| `ReportSharedDatasetService.create` | 新增 | data |
| `ReportSharedDatasetService.save` | 更新 | data |
| `ReportSharedDatasetService.delete` | 删除 | data |
| `ReportSharedDatasetService.submit` | 提交审核 | data |
| `ReportSharedDatasetService.approve` | 审核通过 | data |
| `ReportSharedDatasetService.reject` | 审核拒绝 | data |
| `ReportSharedDatasetService.offline` | 下线 | data |
| `ReportSharedDatasetService.online` | 发布 | data |
| `ReportSharedDatasetService.history` | 查看详情 | id、tenantId? |
| `ReportSharedDatasetService.restore` | 发布 | data |

[查看操作步骤](?doc=guide-report-dataset-user)
