# 流程设计 · 开发与测试

## 入口与边界

页面资源 `WorkflowDefinition`，组件 `./views/workflow-definition/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/WorkflowDefinition/businessObjects`、`/WorkflowDefinition/list`。操作权限需要单独核对。

## 助手的业务契约

| 目标 | 工具参数或接口 | 验证依据 |
| --- | --- | --- |
| 查对象 | workflow_designCatalog 空参数 | 只选择当前可用的 entityKey。目录分页从 1 开始，可继续翻页 |
| 查字段 | 同一工具传 entity | 核对 state、condition、bound、manualMappingRequired 和 options。固定映射不接受重写 |
| 查审批人 | 同一工具传 people=true | 单独查人员。使用当前授权 ID，重名时请用户区分，不把业务对象 ID 当人员 ID |
| 保存 | workflow_designDraft | 新建时使用 name、entity、state、steps。steps 是 JSON 数组字符串，只有手动映射才传 mapping。另存版本传 versionId，不能覆盖已发布版 |
| 查版本清单 | 传 definitionId，底层 GET WorkflowDefinitionVersion/list 的 workflowDefinitionId | 列表结果应归属该定义，versionNo 只是显示序号 |
| 读回草稿 | 传 versionId，底层 GET WorkflowDefinitionVersion/retrieve 的 id | 以返回的 definitionId、versionId、版本号、状态、可见人员和分支条件为准 |

例如已确认数值字段为 num，第一步无条件，第二步要求数值至少 500，steps 字符串的内容为：

```json
[{"ids":["FIRST_USER_ID"]},{"ids":["SECOND_USER_ID"],"when":{"num":500}}]
```

示例标识必须替换成实际授权目录值。数值条件使用 gte，文本使用 eq。分支的跳过连线通常是条件取反，不能只读连线标题。复杂图未能还原为串行步骤时，请检查原图，不能只根据数组顺序下结论。

新建定义和保存版本是两次服务调用。拿到定义 ID 后如创建版本失败，先按该 ID 查版本，切勿再次创建定义。保存回执必须保留定义 ID、版本 ID 和版本号。核对目标版本仍是 Draft、无部署 ID、实际图与提交快照等价。校验时对象键顺序可不同，节点、连线、条件、绑定、候选人和变量内容不可被静默改变。模拟、发布、启动均不属于草稿复查。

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
