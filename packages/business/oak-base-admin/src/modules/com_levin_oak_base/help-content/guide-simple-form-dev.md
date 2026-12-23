# 简单表单 · 开发与测试

## 入口与边界

页面资源 `SimpleForm`，组件 `./views/simple-form/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Dict/retrieveByCode`、`/SimpleForm/list`。操作权限需要单独核对。

## 实现与回归

对照字段 Schema 校验类型、空值、联动与服务端可写范围。

使用 SimpleContentResourcePage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 录入测试值后重开确认回显，检查隐藏字段和只读字段。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `SimpleFormService.archived` | 存档 | params?、options? |
| `SimpleFormService.auditApproved` | 审核通过 | params?、options? |
| `SimpleFormService.auditCommit` | 提交审核 | params?、options? |
| `SimpleFormService.auditReject` | 审核拒绝 | params?、options? |
| `SimpleFormService.offline` | 下架 | params?、options? |
| `SimpleFormService.publish` | 发布上线 | params?、options? |
| `SimpleFormService.batchCreate` | 批量新增 | data?、options? |
| `SimpleFormService.batchDelete` | 批量删除 | params?、options? |
| `SimpleFormService.batchUpdate` | 批量更新 | data?、options? |
| `SimpleFormService.clearCache` | 清除缓存 | params?、options? |
| `SimpleFormService.create` | 新增 | data?、options? |
| `SimpleFormService.delete` | 删除 | params?、options? |
| `SimpleFormService.list` | 查询列表 | params?、options? |
| `SimpleFormService.retrieve` | 查看详情 | params?、options? |
| `SimpleFormService.stat` | 统计 | params?、options? |
| `SimpleFormService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-simple-form-user)
