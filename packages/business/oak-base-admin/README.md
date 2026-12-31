# @levin/oak-base-admin

[客户端应用与对接参数复制](docs/modules/client-app-user.md) · [页面帮助](src/modules/com_levin_oak_base/help-content/guide-client-app-user.md) · [第三方应用 API 接入指南](docs/pages/com_levin_oak_base/client-app/第三方应用API接入指南.md)

[AI 决策入口](src/modules/com_levin_oak_base/help-content/permission-framework-ai-guide.md)和[权限框架使用手册](src/modules/com_levin_oak_base/help-content/permission-framework-manual.md)说明对象关系、资源与数据权限、角色及用户配置、转授失败和 AI 阅读方法。

[组织机构与成员管理使用指南](docs/组织机构与成员管理使用指南.md)

所有子项目必须遵循 [模块开发规范](docs/MODULE-DEVELOPMENT-STANDARD.md) 和 [开发规范总索引](docs/00-开发规范总索引.md)，统一执行 Git、OpenSpec 和 AI Agent 工作流程。按[接入手册](docs/manual/downstream.md)配置根入口和检查工具。

[域名与验证码插件指南](src/modules/com_levin_oak_base/help-content/domain-provider-guide.md)说明免费域名标识、供应商申请条件和已有域名的解析管理。

[系统使用手册](src/modules/com_levin_oak_base/help-content/system-user-manual.md)包含租户自定义菜单的复制新增操作及权限说明。

[字段契约按需加载指南](docs/data-attr-shards.md)说明兼容入口、配置和二次开发。

[租户站点登录组织范围指南](docs/tenant-site-org-login.md)说明“登录组织范围”字段与验证步骤。

[新租户管理员创建指南](docs/tenant-admin-creation.md)说明创建表单、账号口令规则与验证步骤。
[用户个性化设置使用指南](docs/用户个性化设置使用指南.md)说明本人范围、操作与旧菜单地址。


[用户管理重置密码使用指南](docs/用户管理重置密码使用指南.md)说明独立重置入口、权限与前端请求加密。

[组织与用户简要表单使用指南](docs/组织与用户简要表单使用指南.md)说明组织树和用户列表的重点字段填写、完整表单切换及角色失败后的重试。

组织职能字典与组织管理页面的使用方式见 [组织职能使用指南](docs/组织职能使用指南.md)。

客户、供应伙伴与渠道伙伴页面的[快捷新增使用指南](docs/快捷添加客户与伙伴使用指南.md)说明主体查询、人工补录、管理员账号与整单失败语义。

快捷新增的 [设计](docs/快捷添加客户与伙伴设计.md)、[实现说明](docs/快捷添加客户与伙伴实现说明.md) 和 [开发指南](docs/快捷添加客户与伙伴开发指南.md) 说明界面决策、接口落点与扩展边界。

[机器人通知群管理页使用指南](docs/robot-notify-group.md)说明基础设置中的配置入口、权限、Webhook 安全和最小验证。

Levin Oak 基础后台前端业务模块，提供 `com.levin.oak.base` 的基础管理页面、API service、页面注册表、后端菜单路由映射和国际化资源。本包依赖 `@levin/admin-framework` 的基础组件和公共运行时能力。

数据脱敏设置页面的操作与安全边界见 [数据脱敏设置页面指南](docs/data-masking-setting.md)。

## 安装

```bash
pnpm add @levin/admin-framework@5.6.45 @levin/oak-base-admin@~6.1.20
```

## 启用

```ts
import type { AdminFrontendModule } from '@levin/admin-framework';

import { createOakBaseAdminModule } from '@levin/oak-base-admin';

export const enabledFrontendModules: AdminFrontendModule[] = [
  createOakBaseAdminModule(),
];
```

默认 API 前缀为 `/com.levin.oak.base/V1/api`，默认 CRUD 父级路由为 `/clob/V1/index`，子页面路由为 `/clob/V1/<Resource>`。真实菜单应以后端当前用户授权菜单为准，前端根据菜单路径匹配模块注册页面。上传页面路由时，模块 ID 必须使用后端 Java 根 POM 约定的模块包名 `com.levin.oak.base`，不能由前端自定义；前端目录名使用 `com_levin_oak_base`，短包名 `clob` 只用于后端菜单路径。用户可见展示名称如果后端 Java 根 POM 配置了中文名称，应优先使用该中文名称。

包的正式入口指向 `dist` 构建结果；随包携带的 `src` 只用于源码查看、调试和问题定位，不应通过 `@levin/oak-base-admin/src/...` 参与第三方应用编译。

标准 CRUD 切换标签时的分页与查询状态见[标签状态使用说明](docs/crud-tab-state.md)。
动态业务表定义、结构预览和记录操作见[数据模型管理页面指南](docs/data-model.md)。
两方电子合同模板与签署入口见[电子合同模板使用指南](docs/electronic-contract-template.md)。
业务处理与超级管理员故障诊断见[AI 网页 Agent 使用指南](docs/ai-agent-business.md)。

基础组件项目第三方使用手册见 `@levin/admin-framework` 包内的 `src/framework-commons/docs/第三方用户手册.md`；本模块补充手册见[第三方用户手册](src/modules/com_levin_oak_base/docs/第三方用户手册.md)。具名范围变量的非生产验收入口、页面和后端集成边界见[具名数据范围变量验收与使用说明](docs/named-scope-variable-acceptance.md)，界面设置管理、历史与租户站点覆盖见[界面设置管理](docs/ui-setting-management.md)。发布包会携带 `src`，构建后的 `dist/modules/com_levin_oak_base/docs/第三方用户手册.md` 也会包含同一份手册，第三方项目可在安装后的 `node_modules/@levin/oak-base-admin` 下查看。

## 子项目开发规范

工作流设计、个人办理与无状态字段业务样例的操作说明见[工作流页面使用指南](docs/workflow-pages.md)。

使用本包进行二次开发、配置、扩展或升级的子项目，必须遵循包内的[模块使用与二次开发规范](docs/MODULE-DEVELOPMENT-STANDARD.md)。该规范不要求子项目采用本包发布方的代码包名、源码目录或业务实现。

## 模块开发与设计资料

[项目设计和开发参考资料](docs/project-reference/INDEX.md) 提供发布方的设计、需求及规则背景，不构成下游强制约束。

邮件、个人消息、支持邮箱配置、工单与投递审计：[工作台使用指南](docs/communication-workbench.md)。

系统内工单工作台：[设计](docs/internal-ticket-workbench-design.md)、[实现与扩展](docs/internal-ticket-workbench-implementation.md)。
右上角在线文档入口、文档命名和构建登记：[文档中心使用指南](docs/文档中心使用指南.md)。
服务插件按模式选择供应商：[供应商选择模式接入指南](docs/provider-selection-modes.md)。
服务插件配置指南：[使用说明](docs/服务插件配置指南使用说明.md)。
法律主体与合作伙伴一对多页面：[接入与使用指南](docs/partner-legal-subject-relations.md)。
独立客户管理：[客户页面使用指南](docs/customer-page.md)。
法律主体、客户与伙伴多方组织和负责人：[管理页面使用指南](docs/external-org-master-ownership.md)。

企业平台登录与组织同步配置：[插件配置指导](docs/enterprise-login-guidance.md)。

供应伙伴与渠道伙伴分开的维护入口及选择器见 [供应商与渠道伙伴页面](docs/partner-inheritance.md)。

结算单交易双方、多方归属、财务资料、分笔打款及凭证上传见 [结算单使用指南](docs/settlement-order.md)、[页面设计](docs/settlement-order-design.md)和[实现说明](docs/settlement-order-implementation.md)。

## 邀请链接

签发权限、注册方式、组织创建与链接失效规则见 [邀请链接使用指南](docs/invitation-registration.md)。

## 性能监控

网络访问、OS、Java 和数据库四个标签的指标口径与权限要求见 [使用指南](docs/daily-access-monitor.md)。

[报表设计页面使用指南](docs/report-center.md)说明报表配置入口、权限及当前限制。

报表中心另提供[设计](docs/report-center-design.md)、[实现说明](docs/report-center-implementation.md)及[开发指南](docs/report-center-development.md)。

# 用户角色分配

角色分配、刷新时机及权限边界见 [使用指南](docs/role-assignment-refresh.md)。

[权限变化、角色来源与刷新说明](docs/role-permission-preview.md)

[角色列表组织范围](docs/role-permission-preview.md#查看组织范围) · [菜单管理页面缩放](docs/menu-fixed-query.md#菜单管理页面缩放)

## 页面基本权限和操作依赖

在管理端源码仓库运行 `pnpm run scan:menu-permissions` 更新基础业务包的菜单依赖，运行 `pnpm run check:menu-permissions` 核对是否与源码同步。业务包构建自动扫描，应用运行时只加载生成的服务方法引用。扩展模块可直接声明路由映射的 `requireAuthorizations` 及各项 `operations[].requireAuthorizations`，使用现有授权元数据，禁止从路径猜测权限表达式。

源码仓库的 `scripts/menu-permission-report.json` 按页面列出 dependencies、authenticatedOnly 和 review。basic 为列表及必要辅助读取，其他键为实际操作方法。需登录的接口不因此取得资源权限。条件渲染、动态方法和无法确认归属的依赖请逐项核查，只有实际页面操作才使用操作权限。登录平台超管后上传页面路由，查看“基本权限与页面操作”列。更新已存在菜单需选择覆盖，同名操作的原有关联会保留。额外权限在菜单管理的具体页面操作中补充，再在角色资源分配中核对保存。上传不会自动修改角色、字段或数据权限。

验证时打开用户管理，核对列表、岗位下拉及字典查询。检查电子合同的模板选择仅随新增和编辑关联。重复上传后确认已补充的同名操作权限仍在。用户缺少任一必要的基本权限可能导致菜单不可见。

[菜单管理、标题和描述](docs/menu-page-copy.md)

- [用户与角色普通资料编辑指南](docs/profile-authorization-edit.md)

[成员管理用户手册](docs/modules/member-management-user.md#核对结果与排错)说明如何核对成员资料、排查查询范围和区分只读权限。

[网页模型上下文不足](docs/ai-agent-business.md#网页模型上下文不足)说明长任务续办与安全限制。

- [助手字段可见性](docs/report-center.md#助手字段可见性)

- [多维统计与排行](docs/report-center.md#多维统计与排行) · [报表管理用户指南](docs/modules/report-definition-user.md#多维统计与排行)

- [快捷统计与编辑边界](docs/report-center-development.md#快捷统计与编辑边界)
