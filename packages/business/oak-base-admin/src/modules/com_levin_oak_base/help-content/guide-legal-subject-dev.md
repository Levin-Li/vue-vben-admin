# 法律主体 · 开发与测试

## 入口与边界

页面资源 `LegalSubject`，组件 `./views/legal-subject/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/LegalSubject/list`。操作权限需要单独核对。

## 实现与回归

验证证照标识唯一性和受限字段，不将签署授权从另一主体继承。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 在合同和开票入口复核主体，发现重名先按标识确认。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `LegalSubjectService.bindOwnershipStatus` | 绑定归属 | params |
| `LegalSubjectService.adjustOwnershipStatus` | 调整归属 | params |
| `LegalSubjectService.bindOwnership` | 绑定归属 | group、data |
| `LegalSubjectService.adjustOwnership` | 调整归属 | group、data |
| `LegalSubjectService.approveCertification` | 认证通过 | data?、options? |
| `LegalSubjectService.create` | 新增 | data?、options? |
| `LegalSubjectService.createMine` | 新增我的法律主体 | data?、options? |
| `LegalSubjectService.mineCreateAvailable` | 新增我的法律主体 | 无 |
| `LegalSubjectService.delete` | 删除 | params?、options? |
| `LegalSubjectService.list` | 查询列表 | params?、options? |
| `LegalSubjectService.rejectCertification` | 认证拒绝 | data?、options? |
| `LegalSubjectService.retrieve` | 查看详情 | params?、options? |
| `LegalSubjectService.revokeCertification` | 撤销认证 | data?、options? |
| `LegalSubjectService.submitCertification` | 提交认证 | data?、options? |
| `LegalSubjectService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-legal-subject-user)
