# 国际化资源 · 开发与测试

## 入口与边界

页面资源 `I18nRes`，组件 `./views/i18n-res/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Dict/retrieveByCode`、`/I18nRes/list`。操作权限需要单独核对。

## 实现与回归

验证语言与资源键组合、插值一致性和缓存刷新。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 切换语言核对菜单、表单提示和缺失项回退。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `I18nResService.batchCreate` | 批量新增 | data?、options? |
| `I18nResService.batchDelete` | 批量删除 | params?、options? |
| `I18nResService.batchUpdate` | 批量更新 | data?、options? |
| `I18nResService.clearCache` | 清除缓存 | params?、options? |
| `I18nResService.create` | 新增 | data?、options? |
| `I18nResService.delete` | 删除 | params?、options? |
| `I18nResService.list` | 查询列表 | params?、options? |
| `I18nResService.retrieve` | 查看详情 | params?、options? |
| `I18nResService.stat` | 统计 | params?、options? |
| `I18nResService.serverLabels` | 查询服务端国际化标签 | params?、options? |
| `I18nResService.syncLabels` | 同步前端国际化标签到后端 | data、options? |
| `I18nResService.uploadModuleLabels` | 按模块上传客户端国际化资源 | data、options? |
| `I18nResService.runtimeLabels` | 获取运行时国际化资源 | data、options? |
| `I18nResService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-i18n-res-user)
