# 数据权限预览 · 开发与测试

## 入口与边界

从管理端布局、路由和对应的组件入口定位此功能。

关联入口与内嵌视图包括 `/system/com_levin_oak_base/data-permission-preview`、`./views/acl-test/index.vue`、`./views/data-permission-preview/index.vue`、`./views/named-scope-variable-acceptance/index.vue`。

## 实现与回归

在隔离环境对照权限检查页、数据权限预览和命名范围变量示例。校验同一条件在查询与导出的一致性。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 用受检账号重新查询，比较允许和拒绝的记录。预览不能自动赋权。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

[查看操作步骤](?doc=guide-permission-preview-user)
