# 区域管理 · 开发与测试

## 入口与边界

页面资源 `Area`，组件 `./views/area/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Area/list`。操作权限需要单独核对。

## 实现与回归

校验层级关系和重复编码，验证节点停用后旧地址仍可回显。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 从地址选择器逐级定位同一节点。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `AreaService.batchCreate` | 批量新增 | data?、options? |
| `AreaService.batchDelete` | 批量删除 | params?、options? |
| `AreaService.batchUpdate` | 批量更新 | data?、options? |
| `AreaService.clearCache` | 清除缓存 | params?、options? |
| `AreaService.create` | 新增 | data?、options? |
| `AreaService.delete` | 删除 | params?、options? |
| `AreaService.list` | 查询列表 | params?、options? |
| `AreaService.retrieve` | 查看详情 | params?、options? |
| `AreaService.stat` | 统计 | params?、options? |
| `AreaService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-area-user)
