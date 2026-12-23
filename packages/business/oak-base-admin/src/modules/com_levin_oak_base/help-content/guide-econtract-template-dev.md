# 电子合同模板 · 开发与测试

## 入口与边界

页面资源 `EContractTemplate`，组件 `./views/electronic-contract-template/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/EContractTemplate/list`。操作权限需要单独核对。

## 实现与回归

校验变量绑定、模板版本及历史合同引用，未验证模板不得发起签署。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 检查长文本、空字段和多签署方的版式。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

[查看操作步骤](?doc=guide-econtract-template-user)
