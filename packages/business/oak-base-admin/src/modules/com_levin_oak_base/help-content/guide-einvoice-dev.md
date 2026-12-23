# 开票申请 · 开发与测试

## 入口与边界

页面资源 `EInvoice`，组件 `./views/electronic-invoice/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/EInvoice/list`。操作权限需要单独核对。

## 实现与回归

验证金额精度、重复申请和异步回执，测试不得向真实税务通道发起开票。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 按申请单号查实际结果，受理不等于开具成功。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `ElectronicInvoiceService.create` | 申请开票 | data?、options? |
| `ElectronicInvoiceService.list` | 查询列表 | params?、options? |
| `ElectronicInvoiceService.reconcile` | 对账电子发票 | data?、options? |
| `ElectronicInvoiceService.redIssue` | 申请红冲 | data?、options? |
| `ElectronicInvoiceService.retrieve` | 查看详情 | params?、options? |

[查看操作步骤](?doc=guide-einvoice-user)
