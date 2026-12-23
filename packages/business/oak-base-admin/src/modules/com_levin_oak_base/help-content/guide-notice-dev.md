# 通知公告 · 开发与测试

## 入口与边界

页面资源 `Notice`，组件 `./views/notice/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Notice/list`。操作权限需要单独核对。

## 实现与回归

测试受众过滤与定时边界，区分公告保存和通知发送。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 核对草稿和实际发布状态，未获许可不投递。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `NoticeService.archived` | 存档 | params?、options? |
| `NoticeService.auditApproved` | 审核通过 | params?、options? |
| `NoticeService.auditCommit` | 提交审核 | params?、options? |
| `NoticeService.auditReject` | 审核拒绝 | params?、options? |
| `NoticeService.clearCache` | 清除缓存 | params?、options? |
| `NoticeService.create` | 新增 | data?、options? |
| `NoticeService.delete` | 删除 | params?、options? |
| `NoticeService.list` | 查询列表 | params?、options? |
| `NoticeService.myDetail` | 查看本人公告 | noticeId |
| `NoticeService.offline` | 下架 | params?、options? |
| `NoticeService.publish` | 发布上线 | params?、options? |
| `NoticeService.retrieve` | 查看详情 | params?、options? |
| `NoticeService.stat` | 统计 | params?、options? |
| `NoticeService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-notice-user)
