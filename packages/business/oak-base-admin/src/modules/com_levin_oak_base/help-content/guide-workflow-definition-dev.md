# 流程设计 · 开发与测试

## 入口与边界

页面资源 `WorkflowDefinition`，组件 `./views/workflow-definition/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/WorkflowDefinition/businessObjects`、`/WorkflowDefinition/list`。操作权限需要单独核对。

## 实现与回归

用 businessObjects 获取可选对象和字段，createBound 创建绑定，版本服务 create 后 retrieve 核对 Draft、schemaVersion、版本号与节点。区分业务对象、字段、人员三种目录。只读检查不得启动流程。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 重开核对版本、绑定、节点顺序、审批人与条件。测试环境分别试算通过、驳回、无候选人和条件不命中。试跑、发布、启用、正式发起是独立操作。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `WorkflowDefinitionService.businessObjects` | 查询列表 | 无 |
| `WorkflowDefinitionService.create` | 新增 | data |
| `WorkflowDefinitionService.createBound` | 新增 | data |
| `WorkflowDefinitionService.createPluginApproval` | 新增 | 无 |
| `WorkflowDefinitionService.list` | 查询列表 | params? |

[查看操作步骤](?doc=guide-workflow-definition-user)
