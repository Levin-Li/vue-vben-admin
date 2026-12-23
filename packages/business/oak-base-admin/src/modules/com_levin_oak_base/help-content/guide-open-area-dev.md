# 开通区域 · 开发与测试

## 入口与边界

页面资源 `OpenArea`，组件 `./views/open-area/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Dict/retrieveByCode`、`/OpenArea/list`。操作权限需要单独核对。

## 实现与回归

检查开通范围与基础区划的映射，覆盖重复开通及停用。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 对照已开通与未开通两个地区的入口和查询范围。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `OpenAreaService.clearCache` | 清除缓存 | params?、options? |
| `OpenAreaService.create` | 新增 | data?、options? |
| `OpenAreaService.delete` | 删除 | params?、options? |
| `OpenAreaService.list` | 查询列表 | params?、options? |
| `OpenAreaService.retrieve` | 查看详情 | params?、options? |
| `OpenAreaService.stat` | 统计 | params?、options? |
| `OpenAreaService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-open-area-user)
