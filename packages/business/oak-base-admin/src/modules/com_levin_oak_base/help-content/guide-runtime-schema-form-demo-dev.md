# 动态表单测试 · 开发与测试

## 入口与边界

页面资源 `RuntimeSchemaFormDemo`，组件 `./views/dev/RuntimeSchemaFormDemo.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

## 实现与回归

测试 Schema 类型、默认值、可见性和非法属性，禁止执行任意脚本。

动态表单示例。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 对比表单预览与提交值，确认隐藏字段不泄漏。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

[查看操作步骤](?doc=guide-runtime-schema-form-demo-user)
