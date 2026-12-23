# 文章管理 · 开发与测试

## 入口与边界

页面资源 `Article`，组件 `./views/article/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Article/list`、`/ArticleChannel/list`。操作权限需要单独核对。

## 实现与回归

验证正文安全渲染、栏目引用及草稿与公开版本隔离。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 重开核对标题与内容，检查状态。发布需单独授权。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `ArticleService.archived` | 存档 | params?、options? |
| `ArticleService.auditApproved` | 审核通过 | params?、options? |
| `ArticleService.auditCommit` | 提交审核 | params?、options? |
| `ArticleService.auditReject` | 审核拒绝 | params?、options? |
| `ArticleService.clearCache` | 清除缓存 | params?、options? |
| `ArticleService.create` | 新增 | data?、options? |
| `ArticleService.delete` | 删除 | params?、options? |
| `ArticleService.list` | 查询列表 | params?、options? |
| `ArticleService.offline` | 下架 | params?、options? |
| `ArticleService.publish` | 发布上线 | params?、options? |
| `ArticleService.retrieve` | 查看详情 | params?、options? |
| `ArticleService.stat` | 统计 | params?、options? |
| `ArticleService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-article-user)
