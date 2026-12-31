# Published Package AGENTS.md

[客户端应用与对接参数复制](docs/modules/client-app-user.md) · [页面帮助](src/modules/com_levin_oak_base/help-content/guide-client-app-user.md) · [第三方应用 API 接入指南](docs/pages/com_levin_oak_base/client-app/第三方应用API接入指南.md)

[组织机构操作](src/modules/com_levin_oak_base/help-content/guide-org-structure-user.md)和[开发说明](src/modules/com_levin_oak_base/help-content/guide-org-structure-dev.md)覆盖简版表单、组织归属和成员导航。

报表前端必须遵守[统计计算边界](docs/report-center-development.md#统计计算边界强制)。

[服务插件配置和分步检查](docs/服务插件配置指南使用说明.md)

[工作流草稿、节点通知与审批](docs/ai-agent-business.md#用对话设计流程和节点通知)

[AI 助手业务指南](docs/ai-agent-business.md#通过助手配置服务插件)说明服务插件的目录查询、范围选择和表单保存。

[复杂报表对话示例](docs/ai-agent-business.md#复杂报表对话示例)

[域名与验证码插件指南](src/modules/com_levin_oak_base/help-content/domain-provider-guide.md)说明免费域名标识、供应商申请条件和已有域名的解析管理。

[系统使用手册](src/modules/com_levin_oak_base/help-content/system-user-manual.md)包含租户自定义菜单的复制新增操作及权限说明。

<INSTRUCTIONS>
本文件随 @levin/oak-base-admin npm 发布包分发。

所有子项目必须遵循 [模块开发规范](docs/MODULE-DEVELOPMENT-STANDARD.md) 和 [开发规范总索引](docs/00-开发规范总索引.md)，统一执行 Git、OpenSpec 和 AI Agent 工作流程。按[接入手册](docs/manual/downstream.md)配置根入口和检查工具。

字段契约分片的入口、使用和二次开发见 [字段契约按需加载指南](docs/data-attr-shards.md)。

[页面展示设置用户手册](src/modules/com_levin_oak_base/help-content/page-display-settings-guide.md) 可在文档中心和 AI 助手中检索。

[租户站点登录组织范围指南](docs/tenant-site-org-login.md)说明登录组织范围与验证步骤。

[新租户管理员创建指南](docs/tenant-admin-creation.md)说明管理员创建与验证步骤。

[用户个性化设置使用指南](docs/用户个性化设置使用指南.md)说明本人范围、加载失败恢复与操作步骤。

工作流页面、业务详情与节点办理接入见 [工作流页面使用说明](docs/workflow-pages.md)。具名数据范围验收与集成边界见 [docs/named-scope-variable-acceptance.md](docs/named-scope-variable-acceptance.md)；界面设置范围、历史与租户站点覆盖见 [docs/ui-setting-management.md](docs/ui-setting-management.md)。

邮件、个人消息、支持邮箱、工单与通知投递：[工作台使用指南](docs/communication-workbench.md)。

系统内工单：[设计](docs/internal-ticket-workbench-design.md)、[实现与扩展](docs/internal-ticket-workbench-implementation.md)。

服务插件的单选/多选供应商配置与 OAuth 登录、绑定入口见 [供应商选择模式接入指南](docs/provider-selection-modes.md)。

电子合同模板、商户服务开通与签署入口见 [电子合同使用指南](docs/electronic-contract-template.md)。

标准 CRUD 标签状态保留见 [标签状态使用说明](docs/crud-tab-state.md)。

领域模型定义、字段管理与动态记录使用见 [数据模型管理页面指南](docs/data-model.md)。

法律主体、合作伙伴一对多关系和电子发票合作关系选择见 [法律主体与合作伙伴页面接入指南](docs/partner-legal-subject-relations.md)。

客户、供应伙伴与渠道伙伴的 [快捷添加使用指南](docs/快捷添加客户与伙伴使用指南.md) 说明主体查询、人工补录、管理员账号与失败回滚。

快捷添加的 [设计](docs/快捷添加客户与伙伴设计.md)、[实现说明](docs/快捷添加客户与伙伴实现说明.md) 和 [开发指南](docs/快捷添加客户与伙伴开发指南.md) 说明界面决策、接口落点与扩展边界。

[权限变化、角色来源与刷新说明](docs/role-permission-preview.md)

[用户与角色普通资料编辑指南](docs/profile-authorization-edit.md)

用户角色分配和选项刷新见 [使用指南](docs/role-assignment-refresh.md)。

邀请链接查看租户筛选与签发权限边界见 [邀请链接使用指南](docs/invitation-registration.md)。

报表中心：[使用指南](docs/report-center.md)、[设计](docs/report-center-design.md)、[实现说明](docs/report-center-implementation.md)、[开发指南](docs/report-center-development.md)。

右上角在线文档入口、文档命名和构建登记见 [文档中心使用指南](docs/文档中心使用指南.md)。

[项目设计和开发参考资料](docs/project-reference/INDEX.md) 为非规范性参考，不构成下游项目的强制要求。
</INSTRUCTIONS>

[模块文档索引（用户与开发者）](docs/modules/README.md)

[成员管理用户手册](docs/modules/member-management-user.md#核对结果与排错)说明如何核对成员资料、排查查询范围和区分只读权限。

[网页模型上下文不足](docs/ai-agent-business.md#网页模型上下文不足)说明长任务续办与安全限制。

- [助手字段可见性](docs/report-center.md#助手字段可见性)

- [多维统计与排行](docs/report-center.md#多维统计与排行) · [报表管理用户指南](docs/modules/report-definition-user.md#多维统计与排行)

- [快捷统计与编辑边界](docs/report-center-development.md#快捷统计与编辑边界)
