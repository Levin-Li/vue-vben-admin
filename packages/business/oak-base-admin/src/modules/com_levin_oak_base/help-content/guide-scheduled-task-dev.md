# 定时任务 · 开发与测试

## 入口与边界

页面资源 `ScheduledTask`，组件 `./views/scheduled-task/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/ScheduledTask/list`。操作权限需要单独核对。

## 实现与回归

验证时间表达式、互斥与重复触发，测试不得调用生产任务。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 核对时区与下一次触发时间，启用或立即执行前单独确认。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `ScheduledTaskService.batchCreate` | 批量新增 | data?、options? |
| `ScheduledTaskService.batchDelete` | 批量删除 | params?、options? |
| `ScheduledTaskService.batchUpdate` | 批量更新 | data?、options? |
| `ScheduledTaskService.clearCache` | 清除缓存 | params?、options? |
| `ScheduledTaskService.create` | 新增 | data?、options? |
| `ScheduledTaskService.delete` | 删除 | params?、options? |
| `ScheduledTaskService.list` | 查询列表 | params?、options? |
| `ScheduledTaskService.retrieve` | 查看详情 | params?、options? |
| `ScheduledTaskService.triggerOnce` | 单次触发 | data?、options? |
| `ScheduledTaskService.debugGroovy` | 在线调试Groovy脚本 | data?、options? |
| `ScheduledTaskService.syncScheduler` | 同步调度器 | data?、options? |
| `ScheduledTaskService.stopScheduler` | 停止调度 | data?、options? |
| `ScheduledTaskService.executionContentCandidates` | 查询执行内容候选项 | params?、options? |
| `ScheduledTaskService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-scheduled-task-user)
