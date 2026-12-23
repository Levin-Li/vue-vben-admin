# 工作流实例管理 · 开发与测试

## 入口与边界

页面资源 `WorkflowInstance`，组件 `./views/workflow-instance/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/workflow-management/instances`。操作权限需要单独核对。

## 实现与回归

关联流程实例、业务记录与任务标识；核对实际版本、节点轨迹、处理人及重复提交保护。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 检查真实办理时间、审批结果和业务状态。不要用修改定义的方式修复运行中实例。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

[查看操作步骤](?doc=guide-workflow-instance-user)
