# 在线代码生成 · 开发与测试

## 入口与边界

页面资源 `OnlineCodeGen`，组件 `./views/online-code-gen/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/OnlineCodeGen/list`。操作权限需要单独核对。

## 实现与回归

从实体和元数据修正生成结果，重新生成并对照接口绑定；不要手改生成目录。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 确认输出位置、手写扩展和生成边界，覆盖前单独确认。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `OnlineCodeGenService.list` | 查询列表 | params?、options? |
| `OnlineCodeGenService.genAmisPageCode` | 生成百度 Amis 页面代码 | params?、options? |

[查看操作步骤](?doc=guide-online-code-gen-user)
