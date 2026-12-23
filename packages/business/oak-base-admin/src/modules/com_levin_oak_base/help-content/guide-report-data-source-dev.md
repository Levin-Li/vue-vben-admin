# 数据源管理 · 开发与测试

## 入口与边界

页面资源 `ReportDataSource`，组件 `./views/report-data-source/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/ReportDataSource/list`。操作权限需要单独核对。

## 实现与回归

分别验证连接、元数据和实际只读访问。凭据不能进入页面日志或助手工具结果，测试覆盖超时和被拒绝的数据源。

数据源基本信息通过公共动态 CRUD 维护，连接与目录验证使用专用动作。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 连接成功后再核对目标表和字段可见性。找不到字段时检查元数据权限，不扩大数据库权限作为默认修复。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `ReportDataSourceService.list` | 查询列表 | params?、headers? |
| `ReportDataSourceService.retrieve` | 查看详情 | id、tenantId? |
| `ReportDataSourceService.metadata` | 查询列表 | id |
| `ReportDataSourceService.syncMetadata` | 更新 | data |
| `ReportDataSourceService.tableModel` | 查看详情 | data |
| `ReportDataSourceService.testConnection` | 查看详情 | data |
| `ReportDataSourceService.create` | 新增 | data |
| `ReportDataSourceService.update` | 更新 | data |
| `ReportDataSourceService.delete` | 删除 | data |

[查看操作步骤](?doc=guide-report-data-source-user)
