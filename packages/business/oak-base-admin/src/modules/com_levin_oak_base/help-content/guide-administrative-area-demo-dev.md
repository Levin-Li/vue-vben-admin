# 常用组件测试 · 开发与测试

## 入口与边界

页面资源 `AdministrativeAreaDemo`，组件 `./views/dev/TestDemo.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

## 实现与回归

验证选中值、清空、懒加载和禁用态，不将测试记录写到正式数据。

组件示例。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 原下级应清空，回显应与最后选择一致。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

[查看操作步骤](?doc=guide-administrative-area-demo-user)
