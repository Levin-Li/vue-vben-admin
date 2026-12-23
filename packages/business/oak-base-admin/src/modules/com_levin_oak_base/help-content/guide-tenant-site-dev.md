# 租户站点 · 开发与测试

## 入口与边界

页面资源 `TenantSite`，组件 `./views/tenant-site/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Brand/list`、`/TenantSite/list`。操作权限需要单独核对。

## 实现与回归

校验租户、站点、域名的对应关系。测试域名重复、别名访问、停用和上下文切换。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 用目标域名检查租户识别和页面入口，再用另一站点对照。异常时区分域名解析、证书和站点绑定。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `TenantSiteService.createDnsRecord` | 添加解析记录 | id、data?、options? |
| `TenantSiteService.applyDomain` | 申请域名 | data?、options? |
| `TenantSiteService.applyExistingDomain` | 申请域名 | id、data?、options? |
| `TenantSiteService.availableSuffixes` | 获取所有可用域名后缀 | params?、options? |
| `TenantSiteService.canApply` | 检查域名是否可注册 | data?、options? |
| `TenantSiteService.configManualSslCert` | 配置SSL证书 | id、data?、options? |
| `TenantSiteService.generateNginxConfig` | 生成NG配置 | id、data?、options? |
| `TenantSiteService.generateSslCertFiles` | 生成证书文件 | id、data?、options? |
| `TenantSiteService.clearCache` | 清除缓存 | params?、options? |
| `TenantSiteService.create` | 新增 | data?、options? |
| `TenantSiteService.delete` | 删除 | params?、options? |
| `TenantSiteService.deleteDnsRecord` | 删除解析记录 | id、recordId、data?、options? |
| `TenantSiteService.deleteDnsRecordById` | 删除解析记录 | id、recordId、data?、options? |
| `TenantSiteService.list` | 查询列表 | params?、options? |
| `TenantSiteService.publicIp` | 获取服务器公网IP | params?、options? |
| `TenantSiteService.sslRenewBeforeDays` | 获取SSL证书提前续期天数 | params?、options? |
| `TenantSiteService.listDnsRecords` | 查询解析记录 | id、params?、options? |
| `TenantSiteService.renewDomain` | 续期域名 | id、params?、options? |
| `TenantSiteService.retrieve` | 查看详情 | params?、options? |
| `TenantSiteService.syncDomainStatus` | 同步域名状态 | id、params?、options? |
| `TenantSiteService.applySslCert` | 申请SSL证书 | id、data?、options? |
| `TenantSiteService.syncSslCertStatus` | 同步SSL证书状态 | id、data?、options? |
| `TenantSiteService.update` | 更新 | data?、options? |
| `TenantSiteService.updateDnsRecord` | 更新解析记录 | id、data?、options? |
| `TenantSiteService.updateDnsRecordById` | 更新解析记录 | id、recordId、data?、options? |

[查看操作步骤](?doc=guide-tenant-site-user)
