# 根域名管理 · 开发与测试

## 入口与边界

页面资源 `Domain`，组件 `./views/domain/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Domain/list`。操作权限需要单独核对。

## 实现与回归

区分域名实体、供应商凭据和 DNS 记录 ID。先查当前值，写入后回读同一记录。核对同名异类记录、冲突和超时后的真实状态。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 保存后先查供应商回读，再查权威解析。记录已受理和公网生效是两个阶段。若需 HTTPS，再到 SSL 证书管理核对覆盖范围。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `DomainService.operationProfile` | 获取域名动态操作画像 | id、options? |
| `DomainService.checkEmailReceiving` | 检查邮件接收 | id、options? |
| `DomainService.enableEmailReceiving` | 开启邮件接收 | id、options? |
| `DomainService.syncEmailReceiving` | 同步修复邮件接收 | id、options? |
| `DomainService.applyDomain` | 申请域名 | data?、options? |
| `DomainService.availableSuffixes` | 获取所有可用域名后缀 | params?、options? |
| `DomainService.canApply` | 检查域名是否可注册 | data?、options? |
| `DomainService.create` | 新增 | data?、options? |
| `DomainService.createDnsRecord` | 添加解析记录 | id、data?、options? |
| `DomainService.delete` | 删除 | params?、options? |
| `DomainService.deleteDnsRecordById` | 删除解析记录 | id、recordId、data?、options? |
| `DomainService.batchDeleteDnsRecords` | 批量删除解析记录 | id、data?、options? |
| `DomainService.list` | 查询列表 | params?、options? |
| `DomainService.listDnsRecords` | 查询解析记录 | id、params?、options? |
| `DomainService.publicIp` | 获取服务器公网IP | params?、options? |
| `DomainService.renewDomain` | 续期域名 | id、data?、options? |
| `DomainService.retrieve` | 查看详情 | params?、options? |
| `DomainService.syncDomainStatus` | 同步域名状态 | id、data?、options? |
| `DomainService.update` | 更新 | data?、options? |
| `DomainService.updateDnsRecordById` | 更新解析记录 | id、recordId、data?、options? |

[查看操作步骤](?doc=guide-domain-user)
