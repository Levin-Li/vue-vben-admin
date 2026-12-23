# 角色管理 · 开发与测试

## 入口与边界

页面资源 `Role`，组件 `./views/role/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Dict/retrieveByCode`、`/Role/list`。操作权限需要单独核对。

## 实现与回归

核对角色、授权项与用户角色关系。先做差异预览，变更后回读授权集合并验证接口与数据范围。禁止用超级管理员结果代替成员验收。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 用该成员重新登录。检查可见菜单、实际查询和一项应拒绝的操作；只有菜单可见不能证明有数据权限。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `RoleService.batchCreate` | 批量新增 | data?、options? |
| `RoleService.batchDelete` | 批量删除 | params?、options? |
| `RoleService.batchUpdate` | 批量更新 | data?、options? |
| `RoleService.clearCache` | 清除缓存 | params?、options? |
| `RoleService.create` | 新增 | data?、options? |
| `RoleService.delete` | 删除 | params?、options? |
| `RoleService.list` | 查询列表 | params?、options? |
| `RoleService.listUserRoleCode` | 查询用户能访问的角色编码列表 | params?、options? |
| `RoleService.retrieve` | 查看详情 | params?、options? |
| `RoleService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-role-user)
