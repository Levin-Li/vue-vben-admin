# 简单接口 · 开发与测试

## 入口与边界

页面资源 `SimpleApi`，组件 `./views/simple-api/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Dict/retrieveByCode`、`/SimpleApi/list`。操作权限需要单独核对。

## 实现与回归

使用已注册服务的白名单映射，禁止任意 URL、脚本或未声明字段。

使用 SimpleContentResourcePage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 检查有效、缺参和无权三个场景，不能因可访问入口而扩大数据范围。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `SimpleApiService.archived` | 存档 | params?、options? |
| `SimpleApiService.auditApproved` | 审核通过 | params?、options? |
| `SimpleApiService.auditCommit` | 提交审核 | params?、options? |
| `SimpleApiService.auditReject` | 审核拒绝 | params?、options? |
| `SimpleApiService.offline` | 下架 | params?、options? |
| `SimpleApiService.publish` | 发布上线 | params?、options? |
| `SimpleApiService.batchCreate` | 批量新增 | data?、options? |
| `SimpleApiService.batchDelete` | 批量删除 | params?、options? |
| `SimpleApiService.batchUpdate` | 批量更新 | data?、options? |
| `SimpleApiService.clearCache` | 清除缓存 | params?、options? |
| `SimpleApiService.create` | 新增 | data?、options? |
| `SimpleApiService.delete` | 删除 | params?、options? |
| `SimpleApiService.list` | 查询列表 | params?、options? |
| `SimpleApiService.retrieve` | 查看详情 | params?、options? |
| `SimpleApiService.retrieveContent` | 读取脚本内容 | params?、options? |
| `SimpleApiService.stat` | 统计 | params?、options? |
| `SimpleApiService.testScript` | 测试脚本 | data?、options? |
| `SimpleApiService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-simple-api-user)
