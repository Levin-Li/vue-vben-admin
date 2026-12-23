# 文件资源库 · 开发与测试

## 入口与边界

页面资源 `FileRes`，组件 `./views/file-res/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

## 实现与回归

验证对象标识、访问授权和文件类型；不要把临时下载地址持久化。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 重新打开资源，验证授权下载和未授权拒绝。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `FileResService.batchCreate` | 批量新增 | data?、options? |
| `FileResService.batchDelete` | 批量删除 | params?、options? |
| `FileResService.batchUpdate` | 批量更新 | data?、options? |
| `FileResService.create` | 新增 | data?、options? |
| `FileResService.delete` | 删除 | params?、options? |
| `FileResService.list` | 查询列表 | params?、options? |
| `FileResService.retrieve` | 查看详情 | params?、options? |
| `FileResService.stat` | 统计 | params?、options? |
| `FileResService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-file-res-user)
