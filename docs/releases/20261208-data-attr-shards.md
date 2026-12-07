# 2026-12-08 字段权限类型分片发布记录

## 范围

本批基于已提交报表基线，仅交付字段权限类型分片。前端预计发布 `@levin/admin-framework` 6.0.52、`@levin/oak-base-admin` 6.0.65；`@levin/bpm-designer` 和 `@levin/bpm-runtime-ui` 6.0.52 因精确内部依赖闭包同步发布。原工作区在途报表代码与契约不在发布范围。无需数据库迁移。

## 验证与结果

专项测试、真实隔离浏览器和静态契约门禁结果见后端变更实施记录。标准 `publish:packages` 构建、实际 tarball 和独立消费者预检后成功发布四个候选包：`@levin/admin-framework@6.0.52`、`@levin/bpm-designer@6.0.52`、`@levin/bpm-runtime-ui@6.0.52` 和 `@levin/oak-base-admin@6.0.65`。前端和后端源码分别提交、推送。

基线的报表路由清单存在一项既有预期不一致；租户组织静态检查中 105 项需人工核对，不表示已完成这些页面验收。未连接真实业务站点进行供应伙伴页面验收。
