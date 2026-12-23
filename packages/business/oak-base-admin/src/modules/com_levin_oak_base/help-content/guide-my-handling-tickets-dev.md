# 待我处理的工单 · 开发与测试

## 入口与边界

页面资源 `MyHandlingTickets`，组件 `./views/my-handling-tickets/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

## 实现与回归

校验当前处理权和版本冲突；转交后旧处理人不得继续写入。

受理小组工单处理与双向交流。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 刷新核对最新处理人和状态，避免多人重复处理。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

[查看操作步骤](?doc=guide-my-handling-tickets-user)
