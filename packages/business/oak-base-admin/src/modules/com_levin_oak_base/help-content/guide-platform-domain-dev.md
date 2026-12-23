# 平台领域 · 开发与测试

## 入口与边界

页面资源 `PlatformDomain`，组件 `./views/platform-domain/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/PlatformDomain/list`。操作权限需要单独核对。

## 实现与回归

校验领域范围和实体关联；不要用 DNS 域名替代领域标识。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 检查领域选择后目标记录是否符合预期。平台领域不同于网站根域名。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `PlatformDomainService.create` | 新增 | data?、options? |
| `PlatformDomainService.delete` | 删除 | params?、options? |
| `PlatformDomainService.list` | 查询列表 | params?、options? |
| `PlatformDomainService.offline` | 下线平台领域 | data?、options? |
| `PlatformDomainService.publish` | 发布平台领域 | data?、options? |
| `PlatformDomainService.retrieve` | 查看详情 | params?、options? |
| `PlatformDomainService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-platform-domain-user)
