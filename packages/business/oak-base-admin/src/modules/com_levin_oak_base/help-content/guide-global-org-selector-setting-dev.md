# 全局组织与用户选择器 · 开发与测试

## 入口与边界

页面资源 `GlobalOrgSelectorSetting`，组件 `./views/global-org-selector-setting/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Dict/retrieveByCode`、`/UiSetting/list`。操作权限需要单独核对。

## 实现与回归

校验单选、多选、选择修订号和刷新失效，后端独立校验所有范围。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 清空后检查下一次查询不再携带旧范围。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

[查看操作步骤](?doc=guide-global-org-selector-setting-user)
