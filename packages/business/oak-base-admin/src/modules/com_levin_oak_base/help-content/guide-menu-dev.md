# 菜单管理 · 开发与测试

## 入口与边界

页面资源 `Menu`，组件 `./views/menu/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Menu/list`。操作权限需要单独核对。

## 实现与回归

关联路径和实际页面映射，检查别名、刷新、重复路径及子菜单权限。禁止用菜单可见性代替接口授权。

授权菜单树与树节点编辑。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 用普通账号刷新，检查正确分组、路径和页面数据。若菜单存在而页面空白，核实路由映射和接口权限。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `MenuService.batchCreate` | 批量新增 | data?、options? |
| `MenuService.batchDelete` | 批量删除 | params?、options? |
| `MenuService.batchSync` | 批量同步前端页面菜单到后台 | data?、options? |
| `MenuService.batchUpdate` | 批量更新 | data?、options? |
| `MenuService.clearCache` | 清除缓存 | params?、options? |
| `MenuService.create` | 新增 | data?、options? |
| `MenuService.delete` | 删除 | params?、options? |
| `MenuService.list` | 查询列表 | params?、options? |
| `MenuService.retrieve` | 查看详情 | params?、options? |
| `MenuService.stat` | 统计 | params?、options? |
| `MenuService.syncVersion` | 查询系统菜单版本 | 无 |
| `MenuService.syncMenu` | 同步前端页面路由到后端 | data、options? |
| `MenuService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-menu-user)
