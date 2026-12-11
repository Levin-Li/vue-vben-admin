# 2026-12-11 界面设置范围和偏好加载发布

本批修复界面偏好在授权于挂载前就绪时遗漏用户范围加载的问题；界面设置候选查询的租户精确匹配修复由后端 `framework-base-services:6.0.0-SNAPSHOT` 提供。

前端发布 `@levin/admin-framework@6.0.57`、`@levin/bpm-designer@6.0.57`、`@levin/bpm-runtime-ui@6.0.57` 和 `@levin/oak-base-admin@6.0.71`；后三个包因精确内部依赖联动发布。标准发布器完成四包构建、tarball 文档及依赖检查、独立消费者验证，并成功上传四包。

隔离源码定向测试：后端范围查询 4 项、前端相关 39 项通过。独立 PostgreSQL 17.9 与 Redis 8.6.2 上，界面偏好和展示设置 2 分别验证仅租户及六范围字段完整选择的上传与列表回读；偏好手动加载及刷新后恢复主题，页面展示设置刷新后显示保存的查询标题。同范围重复上传更新原页面设置记录。

验证未穷举所有字段取值和组合，也未单独实测展示设置 1 上传；发布包不代表已部署到具体线上环境。候选查询、验收和后端发布记录见根仓库 `openspec/changes/c20260921-page-display-setting-exact-save-candidates/tasks.md`。
