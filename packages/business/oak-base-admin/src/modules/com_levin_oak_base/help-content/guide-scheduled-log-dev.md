# 定时任务日志 · 开发与测试

## 入口与边界

页面资源 `ScheduledLog`，组件 `./views/scheduled-log/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/ScheduledLog/list`。操作权限需要单独核对。

## 实现与回归

使用任务标识和执行批次关联日志，检查超时和失败重试。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 区分未触发、执行失败和部分完成，排查重复触发。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `ScheduledLogService.batchCreate` | 批量新增 | data?、options? |
| `ScheduledLogService.batchDelete` | 批量删除 | params?、options? |
| `ScheduledLogService.batchUpdate` | 批量更新 | data?、options? |
| `ScheduledLogService.create` | 新增 | data?、options? |
| `ScheduledLogService.delete` | 删除 | params?、options? |
| `ScheduledLogService.list` | 查询列表 | params?、options? |
| `ScheduledLogService.retrieve` | 查看详情 | params?、options? |
| `ScheduledLogService.stat` | 统计 | params?、options? |
| `ScheduledLogService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-scheduled-log-user)
