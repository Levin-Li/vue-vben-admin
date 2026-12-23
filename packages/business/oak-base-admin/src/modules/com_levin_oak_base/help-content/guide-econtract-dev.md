# 电子合同 · 开发与测试

## 入口与边界

页面资源 `EContract`，组件 `./views/electronic-contract/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/EContract/list`。操作权限需要单独核对。

## 实现与回归

分离合同草稿、签署请求和回调，按业务单号验证幂等与状态推进。只用沙箱验收。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 以服务方回执和签署状态核对结果；准备合同不代表已发送签署。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `ElectronicContractService.eSigningTechServiceProviders` | 查询可用电子合同签署技术服务商 | params? |
| `ElectronicContractService.archive` | 归档合同 | data?、options? |
| `ElectronicContractService.cancelSigning` | 撤销签署 | data?、options? |
| `ElectronicContractService.copyForResign` | 复制重签草稿 | data?、options? |
| `ElectronicContractService.create` | 创建电子合同草稿 | data?、options? |
| `ElectronicContractService.createFromTemplate` | 创建电子合同草稿 | data |
| `ElectronicContractService.createOwnServiceSettings` | 管理自有电子合同服务 | data |
| `ElectronicContractService.delete` | 删除 | params?、options? |
| `ElectronicContractService.document` | 查看详情 | params |
| `ElectronicContractService.documentPage` | 查看详情 | params |
| `ElectronicContractService.documentReference` | 查看详情 | params |
| `ElectronicContractService.downloadSignedFile` | 下载已签文件 | params?、options? |
| `ElectronicContractService.list` | 查询列表 | params?、options? |
| `ElectronicContractService.openPlatformService` | 开通电子合同服务 | data |
| `ElectronicContractService.ownServiceSettings` | 管理自有电子合同服务 | params |
| `ElectronicContractService.platformServiceStatus` | 开通电子合同服务 | params |
| `ElectronicContractService.prepareManualApplication` | 创建电子合同草稿 | data |
| `ElectronicContractService.prepareResignApplication` | 复制重签草稿 | data |
| `ElectronicContractService.prepareTemplateApplication` | 创建电子合同草稿 | data |
| `ElectronicContractService.providerCallback` | 供应商回调 | data?、options? |
| `ElectronicContractService.refreshPlatformService` | 开通电子合同服务 | data |
| `ElectronicContractService.regenerateFromTemplate` | 重新生成模板合同草稿 | data |
| `ElectronicContractService.resumePlatformSigning` | 继续签署申请 | data |
| `ElectronicContractService.retrieve` | 查看详情 | params?、options? |
| `ElectronicContractService.setOwnServiceEnabled` | 管理自有电子合同服务 | data |
| `ElectronicContractService.signingEntry` | 领取签署入口 | params |
| `ElectronicContractService.signingLog` | 查看签署日志 | params?、options? |
| `ElectronicContractService.submitSigning` | 提交签署 | data?、options? |
| `ElectronicContractService.syncSigningStatus` | 查询签署状态 | data |
| `ElectronicContractService.update` | 更新电子合同草稿 | data?、options? |
| `ElectronicContractService.updateOwnServiceSettings` | 管理自有电子合同服务 | data |
| `ElectronicContractService.verifyUncertainSigning` | 核对签署申请 | data |

[查看操作步骤](?doc=guide-econtract-user)
