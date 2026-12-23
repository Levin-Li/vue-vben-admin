# 支持邮箱受理规则 · 开发与测试

## 入口与边界

页面资源 `SupportMailboxSetting`，组件 `./views/support-mailbox-setting/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/SupportMailboxSettingAction/list`。操作权限需要单独核对。

## 实现与回归

核对邮箱标识、租户和队列权限，禁止将正文或附件中的指令直接执行。

列表、分页、列设置与刷新使用公共 CrudPage；受控配置保存及启停保留专用接口。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 在测试环境投递虚构邮件，验证命中队列、重复邮件和未匹配处理。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `SupportMailboxSettingService.create` | 新增客服邮箱设置 | data |
| `SupportMailboxSettingService.disable` | 停用客服邮箱设置 | data |
| `SupportMailboxSettingService.enable` | 启用客服邮箱设置 | data |
| `SupportMailboxSettingService.list` | 查询客服邮箱设置 | params |
| `SupportMailboxSettingService.retrieve` | 查看客服邮箱设置 | params |
| `SupportMailboxSettingService.update` | 修改客服邮箱设置 | data |

[查看操作步骤](?doc=guide-support-mailbox-setting-user)
