# 示例管理 · 开发与测试

## 入口与边界

页面资源 `Demo`，组件 `./views/demo/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

## 实现与回归

回归新增、详情、更新、权限撤销和相同版本并发修改。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 刷新确认变更，不使用真实客户信息。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `DemoService.batchCreate` | 批量新增 | data?、options? |
| `DemoService.batchDelete` | 批量删除 | params?、options? |
| `DemoService.batchUpdate` | 批量更新 | data?、options? |
| `DemoService.clearCache` | 清除缓存 | params?、options? |
| `DemoService.create` | 新增 | data?、options? |
| `DemoService.delete` | 删除 | params?、options? |
| `DemoService.list` | 查询列表 | params?、options? |
| `DemoService.retrieve` | 查看详情 | params?、options? |
| `DemoService.stat` | 统计 | params?、options? |
| `DemoService.testRequestBody1` | 统计 | data?、options? |
| `DemoService.testRequestBody2` | 统计 | data?、options? |
| `DemoService.testRequestBody3` | 统计 | data?、options? |
| `DemoService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-demo-user)
