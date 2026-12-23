# 文章栏目 · 开发与测试

## 入口与边界

页面资源 `ArticleChannel`，组件 `./views/article-channel/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/ArticleChannel/list`。操作权限需要单独核对。

## 实现与回归

检查父子环、同级重名及已被文章引用的栏目变更。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 在文章编辑页检查栏目候选和层级。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `ArticleChannelService.archived` | 存档 | params?、options? |
| `ArticleChannelService.auditApproved` | 审核通过 | params?、options? |
| `ArticleChannelService.auditCommit` | 提交审核 | params?、options? |
| `ArticleChannelService.auditReject` | 审核拒绝 | params?、options? |
| `ArticleChannelService.offline` | 下架 | params?、options? |
| `ArticleChannelService.publish` | 发布上线 | params?、options? |
| `ArticleChannelService.batchCreate` | 批量新增 | data?、options? |
| `ArticleChannelService.batchDelete` | 批量删除 | params?、options? |
| `ArticleChannelService.batchUpdate` | 批量更新 | data?、options? |
| `ArticleChannelService.clearCache` | 清除缓存 | params?、options? |
| `ArticleChannelService.create` | 新增 | data?、options? |
| `ArticleChannelService.delete` | 删除 | params?、options? |
| `ArticleChannelService.list` | 查询列表 | params?、options? |
| `ArticleChannelService.retrieve` | 查看详情 | params?、options? |
| `ArticleChannelService.stat` | 统计 | params?、options? |
| `ArticleChannelService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-article-channel-user)
