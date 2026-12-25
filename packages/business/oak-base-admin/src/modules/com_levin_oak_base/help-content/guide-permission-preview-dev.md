# 数据权限预览 · 开发与测试

## 入口与边界

数据权限预览使用固定样例且不依赖后端，仅用于检查共享弹窗与字段组控件，不能读取或判断真实用户的最终授权。真实权限验收需回读实际配置并以受检测试账号操作。

关联入口与内嵌视图包括 `/system/com_levin_oak_base/data-permission-preview`、`./views/acl-test/index.vue`、`./views/data-permission-preview/index.vue`、`./views/named-scope-variable-acceptance/index.vue`。

## 实现与回归

分别核对权限检查、固定演示和非生产命名范围变量示例的职责；不可将三者结果互相替代。查询与导出一致性需要在真实业务接口中单独验证。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 用受检账号重新查询，比较允许和拒绝的记录。预览不能自动赋权。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

[查看操作步骤](?doc=guide-permission-preview-user)
