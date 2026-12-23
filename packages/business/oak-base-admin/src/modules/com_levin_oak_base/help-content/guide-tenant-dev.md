# 租户管理 · 开发与测试

## 入口与边界

页面资源 `Tenant`，组件 `./views/tenant/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Dict/retrieveByCode`、`/Tenant/list`。操作权限需要单独核对。

## 实现与回归

以当前授权主体解析租户范围，不能直接信任请求中的租户 ID。验证切换后缓存清空、旧请求失效和越权拒绝。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 切换到新租户，用管理员和普通成员分别检查站点、组织、菜单和数据。确认其他租户的记录不可见。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `TenantService.batchCreate` | 批量新增 | data?、options? |
| `TenantService.batchDelete` | 批量删除 | params?、options? |
| `TenantService.batchUpdate` | 批量更新 | data?、options? |
| `TenantService.clearCache` | 清除缓存 | params?、options? |
| `TenantService.create` | 新增 | data?、options? |
| `TenantService.delete` | 删除 | params?、options? |
| `TenantService.list` | 查询列表 | params?、options? |
| `TenantService.retrieve` | 查看详情 | params?、options? |
| `TenantService.stat` | 统计 | params?、options? |
| `TenantService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-tenant-user)
