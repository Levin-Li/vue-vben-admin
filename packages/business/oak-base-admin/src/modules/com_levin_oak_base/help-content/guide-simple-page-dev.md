# 简单页面 · 开发与测试

## 入口与边界

页面资源 `SimplePage`，组件 `./views/simple-page/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Dict/retrieveByCode`、`/SimplePage/list`。操作权限需要单独核对。

## 实现与回归

验证路由唯一性、组件映射及数据源权限；禁用未登记脚本。

使用 SimpleContentResourcePage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 在预览中检查空数据、加载失败和普通账号访问。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `SimplePageService.archived` | 存档 | params?、options? |
| `SimplePageService.auditApproved` | 审核通过 | params?、options? |
| `SimplePageService.auditCommit` | 提交审核 | params?、options? |
| `SimplePageService.auditReject` | 审核拒绝 | params?、options? |
| `SimplePageService.clearCache` | 清除缓存 | params?、options? |
| `SimplePageService.copy` | 复制页面 | params?、options? |
| `SimplePageService.create` | 新增 | data?、options? |
| `SimplePageService.delete` | 删除 | params?、options? |
| `SimplePageService.list` | 查询列表 | params?、options? |
| `SimplePageService.offline` | 下架 | params?、options? |
| `SimplePageService.preview` | 预览 | params?、options? |
| `SimplePageService.publish` | 发布上线 | params?、options? |
| `SimplePageService.retrieve` | 查看详情 | params?、options? |
| `SimplePageService.stat` | 统计 | params?、options? |
| `SimplePageService.ui` | 获取UI界面 | params?、options? |
| `SimplePageService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-simple-page-user)
