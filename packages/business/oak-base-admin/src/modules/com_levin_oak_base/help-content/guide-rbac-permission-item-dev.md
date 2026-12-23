# 权限项定义 · 开发与测试

## 入口与边界

页面资源 `RbacPermissionItem`，组件 `./views/rbac-permission-item/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/RbacPermissionItem/list`。操作权限需要单独核对。

## 实现与回归

以服务授权元数据为准，对照控制器、方法和操作名称；权限项定义不等于授权。覆盖字段组、允许值与组织范围边界。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 从目标用户复核菜单、按钮、接口和数据四个层面。接口拒绝时检查操作标识和角色有效范围。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `RbacPermissionItemService.clearCache` | 清除缓存 | params?、options? |
| `RbacPermissionItemService.create` | 新增 | data?、options? |
| `RbacPermissionItemService.delete` | 删除 | params?、options? |
| `RbacPermissionItemService.list` | 查询列表 | params?、options? |
| `RbacPermissionItemService.retrieve` | 查看详情 | params?、options? |
| `RbacPermissionItemService.stat` | 统计 | params?、options? |
| `RbacPermissionItemService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-rbac-permission-item-user)
