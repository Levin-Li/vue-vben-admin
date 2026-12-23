# 流程申请样例 · 开发与测试

## 入口与边界

页面资源 `WorkflowRequest`，组件 `./views/workflow-request/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/WorkflowRequest/list`。操作权限需要单独核对。

## 实现与回归

区分表单持久化与工作流发起，测试状态回写、撤销权限和重复提交。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 核对申请记录与实例关联；仅保存时应没有新流程实例。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `WorkflowRequestService.create` | 创建流程业务申请 | data |
| `WorkflowRequestService.list` | 查询流程业务申请 | params? |
| `WorkflowRequestService.retrieve` | 查看流程业务申请 | params |
| `WorkflowRequestService.update` | 保存流程业务申请 | data |

[查看操作步骤](?doc=guide-workflow-request-user)
