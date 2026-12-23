# SSL证书管理 · 开发与测试

## 入口与边界

页面资源 `DomainSslCert`，组件 `./views/domain-ssl-cert/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/DomainSslCert/list`。操作权限需要单独核对。

## 实现与回归

区分 applySslCert、applyForDnsRecord 与 configManualSslCert。核对申请记录和状态更新；下载及本地文件生成另需权限。测试仅用隔离凭据，不记录申请令牌、私钥和证书包。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 查看申请中、续期中、申请成功或申请失败状态。核对证书覆盖的主机名和有效期，再检查实际访问端使用的证书。失败先排查验证记录和供应商授权，勿连续重申。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `DomainSslCertService.create` | 新增 | data?、options? |
| `DomainSslCertService.list` | 查询列表 | params?、options? |
| `DomainSslCertService.retrieve` | 查看详情 | params?、options? |
| `DomainSslCertService.applySslCert` | 申请SSL | data?、options? |
| `DomainSslCertService.applyForDnsRecord` | 申请SSL | data?、options? |
| `DomainSslCertService.configManualSslCert` | 配置SSL | data?、options? |
| `DomainSslCertService.downloadCert` | 下载证书 | data? |

[查看操作步骤](?doc=guide-domain-ssl-cert-user)
