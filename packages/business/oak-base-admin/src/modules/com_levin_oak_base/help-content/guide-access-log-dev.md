# 访问日志 · 开发与测试

## 入口与边界

页面资源 `AccessLog`，组件 `./views/access-log/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/AccessLog/list`。操作权限需要单独核对。

## 实现与回归

使用受限分页，验证只读访问、异常响应和参数脱敏，不能把状态码当作业务结果。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 核对发生时间、方法和响应状态，关联同一时刻的业务操作。没有记录时先核对时区和权限。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `AccessLogService.batchCreate` | 批量新增 | data?、options? |
| `AccessLogService.batchDelete` | 批量删除 | params?、options? |
| `AccessLogService.batchUpdate` | 批量更新 | data?、options? |
| `AccessLogService.create` | 新增 | data?、options? |
| `AccessLogService.delete` | 删除 | params?、options? |
| `AccessLogService.list` | 查询列表 | params?、options? |
| `AccessLogService.retrieve` | 查看详情 | params?、options? |
| `AccessLogService.stat` | 统计 | params?、options? |
| `AccessLogService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-access-log-user)
