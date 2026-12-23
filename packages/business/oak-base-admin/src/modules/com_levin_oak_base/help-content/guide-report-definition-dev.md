# 报表管理 · 开发与测试

## 入口与边界

页面资源 `ReportDefinition`，组件 `./views/report-center/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

关联入口与内嵌视图包括 `./views/report-designer/index.vue`、`./views/report-view/index.vue`。

基础访问权限标识为 `/ReportDefinition/capabilities`、`/ReportDefinition/list`。操作权限需要单独核对。

## 实现与回归

先查 capabilities、catalog 与授权字段。区分 create、getDraft、saveDraft 的版本和锁校验，预览使用已读回的版本。检查输出字段 ID、粒度、日期范围和真实行值；预览被拒绝不得标记通过。

报表基本信息使用公共 CRUD，复杂设计在独立页面进行。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 打开预览，对照同一租户、组织、时区、筛选和时间边界下的独立统计。逐日核对数值、空日、重复记录和总数卡。保存后重开检查草稿版本、图表与筛选，单独核对未发布状态。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `ReportDefinitionManagementService.catalog` | 查询列表 | 无 |
| `ReportDefinitionManagementService.designCatalog` | 更新 | tenantId? |
| `ReportDefinitionManagementService.designCapabilities` | 更新 | tenantId? |
| `ReportDefinitionManagementService.designDataSources` | 更新 | tenantId? |
| `ReportDefinitionManagementService.designDataSourceMetadata` | 更新 | id、tenantId? |
| `ReportDefinitionManagementService.capabilities` | 查询列表 | 无 |
| `ReportDefinitionManagementService.list` | 查询列表 | data、headers? |
| `ReportDefinitionManagementService.getDraft` | 查看详情 | reportId、tenantId? |
| `ReportDefinitionManagementService.acquireEditLease` | 更新 | reportId、tenantId? |
| `ReportDefinitionManagementService.renewEditLease` | 更新 | reportId、leaseId、tenantId? |
| `ReportDefinitionManagementService.releaseEditLease` | 更新 | reportId、leaseId |
| `ReportDefinitionManagementService.create` | 新增 | data |
| `ReportDefinitionManagementService.createBasic` | 新增 | data |
| `ReportDefinitionManagementService.updateBasic` | 更新 | data |
| `ReportDefinitionManagementService.saveDraft` | 更新 | data |
| `ReportDefinitionManagementService.publish` | 发布 | data |
| `ReportDefinitionManagementService.submitReview` | 提交审核 | data |
| `ReportDefinitionManagementService.approveReview` | 审核通过 | data、remark? |
| `ReportDefinitionManagementService.rejectReview` | 审核拒绝 | data、remark? |
| `ReportDefinitionManagementService.deleteDraft` | 删除 | data |
| `ReportDefinitionManagementService.history` | 查看详情 | reportId、tenantId? |
| `ReportDefinitionManagementService.rollbackPublished` | 发布 | data、historyRevision |
| `ReportDefinitionManagementService.offline` | 下线 | data |
| `ReportDefinitionManagementService.online` | 发布 | data |

[查看操作步骤](?doc=guide-report-definition-user)
