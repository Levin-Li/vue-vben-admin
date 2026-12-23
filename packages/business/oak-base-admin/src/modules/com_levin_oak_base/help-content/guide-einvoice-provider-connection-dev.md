# 开票授权 · 开发与测试

## 入口与边界

页面资源 `EInvoiceProviderConnection`，组件 `./views/electronic-invoice-provider-connection/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/EInvoiceProviderConnection/list`。操作权限需要单独核对。

## 实现与回归

绑定供应商返回的授权标识；覆盖撤权和过期，回调及票据凭据不得进入助手上下文。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 检查授权状态、有效期和所属主体，异常时核对是否已过期。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

[查看操作步骤](?doc=guide-einvoice-provider-connection-user)
