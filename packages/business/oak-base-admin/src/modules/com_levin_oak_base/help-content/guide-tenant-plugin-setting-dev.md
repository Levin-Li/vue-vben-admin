# 租户插件设置 · 开发与测试

## 入口与边界

页面资源 `TenantPluginSetting`，组件 `./views/tenant-plugin-setting/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/ServicePlugin/list`、`/ServicePlugin/providerSelectionModes`。操作权限需要单独核对。

## 实现与回归

分别验收平台默认与租户覆盖；禁止将脱敏占位符作为新密钥提交，日志只留错误类别。

供应商实例卡片与内容值分离。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 核对生效来源与租户，不能以平台测试成功代替租户验证。失败先检查供应商和授权状态。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

[查看操作步骤](?doc=guide-tenant-plugin-setting-user)
