# @levin/admin-framework

[列表标签化显示指南](docs/list-beautify-guide.md)说明列表与字段配置、40 套稳定预设及自定义列表接入。

列表标签化显示的 [设计](docs/list-beautify-design.md) 与 [实现说明](docs/list-beautify-implementation.md)。

所有子项目必须遵循 [模块开发规范](docs/MODULE-DEVELOPMENT-STANDARD.md) 和 [开发规范总索引](docs/00-开发规范总索引.md)，统一执行 Git、OpenSpec 和 AI Agent 工作流程。按[接入手册](docs/manual/downstream.md)配置根入口和检查工具。

API 方法权限的服务级默认值与覆盖规则见 [服务权限默认值使用指南](docs/service-permission-defaults.md)。

[标准 CRUD 自动查询指南](docs/crud-auto-search.md)说明页面默认配置及已保存设置的优先级。

[标准 CRUD 帮助入口接入指南](docs/crud-help-action.md)说明帮助链接注册及权限边界。

[标准 CRUD 详情字段使用指南](docs/crud-detail-static-fields.md)说明详情响应字段的开发期声明、检查门禁和未声明字段的展示边界。

[请求错误提示接入](docs/api-error-notification.md)说明后端消息、统一兜底及去重方法。

[会话复核与 HTTP 状态](docs/session-http-status.md)说明 401 复核、403 和服务异常的处理。

[默认加密 API 路径使用指南](docs/url-acl-default-crypto-paths.md)列出主动加密路径、协议边界与最小验证方法。

[标准 CRUD 填写模式接入指南](docs/crud-brief-form.md)说明简要、向导、快捷与普通模式、权限过滤和状态保留。

JSON Schema 编辑器的显式来源、自描述数据和 `:xxx` 属性引用见 [使用指南](docs/json-schema-editor-reference.md)。

角色与用户数据权限分配的操作与继承语义见 [数据权限分配使用指南](docs/data-permission-checklist.md)。

组织与人员归属的授权、统一提交和失败处理见 [绑定归属面板接入](docs/party-ownership-panel.md)。

资源权限编辑器的可选菜单祖先补全策略见 [菜单祖先选择策略](docs/resource-permission-menu-ancestors.md)。

Levin 后台基础组件和公共运行时框架包，面向第三方后台系统提供应用启动、布局、路由、权限、菜单同步、通用 CRUD、页面注册、页面覆盖、事件总线、顶部栏扩展区和窗口级可拖拽悬浮面板等基础能力。

## 安装

```bash
pnpm add @levin/admin-framework@~6.1.20
```

通常还会按业务需要安装基础模块：

```bash
pnpm add @levin/oak-base-admin@~6.1.20
```

## 使用方式

第三方最终应用应保持薄宿主结构，只负责启动、配置后端地址、启用模块、主题偏好和页面覆盖。公共框架和业务模块通过 npm 私服包安装，不建议复制源码长期集成。包的正式入口指向 `dist` 构建结果；随包携带的 `src` 只用于源码查看、调试和问题定位，不应通过 `@levin/admin-framework/src/...` 参与第三方应用编译。

```ts
import {
  configureAdminApplication,
  defineAdminPageOverrides,
  type AdminPageMap,
} from '@levin/admin-framework';

const pageOverrides = defineAdminPageOverrides(
  import.meta.glob('./pages/**/*.vue') as AdminPageMap,
);

configureAdminApplication({
  modules: enabledFrontendModules,
  pageOverrides,
});
```

菜单版本提醒及手动上传见[第三方用户手册](src/framework-commons/docs/第三方用户手册.md)。发布包会携带 `src`，构建后的 `dist/framework-commons/docs/第三方用户手册.md` 也会包含同一份手册，第三方项目可在安装后的 `node_modules/@levin/admin-framework` 下查看。

组件专用文档位于包根 `docs/components/`，例如 [UserOrgSelector 用户与组织选择器](docs/components/user-org-selector.md)。该目录随 npm tarball 发布，适合第三方项目直接阅读，无需依赖 `src` 或 `dist` 的构建布局。

公共 CRUD 的复杂对象归属、页面展示设置和验证方法见[复杂对象分组使用指南](docs/complex-object-groups.md)。
本地长期与临时上传方法及公开临时 URL 的边界见[本地文件上传 API 使用指南](docs/local-file-storage-upload.md)。
标准 CRUD 的标签缓存接入与失效边界见[标签缓存接入指南](docs/crud-tab-cache.md)。

服务端提供游标的列表直接使用 `CrudPage`，见[标准 CRUD 游标列表接入指南](docs/crud-cursor-pagination.md)。

标准 CRUD 工具栏支持 `toolbar-before-create` 插槽，内容显示在内置“新增”按钮前。插槽接收 `isListOperationVisible`、`editingRecord`、`formState`、`loadList`；调用方应结合列表操作权限判断是否显示按钮。原有 `toolbar-extra` 插槽仍显示在“新增”之后。

专用业务列表可复用[标准 CRUD 查询与列表布局](docs/crud-layout.md)，由页面保留实际 API、权限和分页契约。
平台公共角色的只读权限查看见 [使用指南](docs/platform-role-permission-readonly.md)。
系统原生网页 Agent 的聊天入口和技能登记见[网页 Agent 使用与扩展指南](docs/ai-agent.md)。
标准 CRUD 金额字段的四位分组、默认单位与页面覆盖见[金额展示使用说明](docs/crud-money-display.md)。

租户公共记录的 CRUD 声明和权限边界见[使用指南](docs/crud-tenant-public-records.md)、[设计](docs/crud-tenant-public-records-design.md)、[实现说明](docs/crud-tenant-public-records-implementation.md)及[开发指南](docs/crud-tenant-public-records-development.md)。
标准 CRUD 本地下拉的文本、拼音与首字母搜索见[本地选项搜索使用说明](docs/crud-local-search.md)。

标准 CRUD 查询字段若以成对的起止前缀或 `After`/`Before` 后缀命名，且类型同为日期、日期时间或时间，将合并显示为一个范围选择器；查询请求仍分别使用原字段名。单独的时间字段仍使用单值组件。配置时须以列表接口实际接受的参数名为准，不能为了合并控件伪造查询参数。
`EditableObject` 的全局字段显隐及超管编辑行为见[EditableObject 标准 CRUD 使用说明](docs/crud-editableobject-access.md)。
页面展示设置的默认值编辑方式与设置记录信息见[页面展示设置使用说明](docs/page-display-setting-record.md)。
紧凑列表的表头固定列图标、临时状态和列配置入口见[紧凑表格固定列使用指南](docs/crud-compact-fixed-columns.md)。
公共 CRUD 的表头临时拖动及刷新恢复见[临时列宽使用指南](docs/crud-temporary-column-resize.md)。
公共 CRUD 导入导出与 XLSX：[使用指南](docs/公共CRUD导入导出使用指南.md)、[设计](docs/公共CRUD导出设计.md)、[实现说明](docs/公共CRUD导出实现说明.md)、[开发指南](docs/公共CRUD导出开发指南.md)。
默认管理员首次登录后的强制改密接入与验证见[默认管理员首次改密指南](docs/initial-password-change.md)。
新增时由页面生成的隐藏必需字段见[CRUD 隐藏字段提交指南](docs/crud-create-hidden-fields.md)。
HTML 字段与独立页面的安全富文本编辑接入见[公共富文本编辑器使用指南](docs/rich-text-editor.md)。

全局选中记录、组织 ID、用户 ID 和变化监听的用法见[全局组织与用户选择器：选中状态使用说明](docs/global-user-org-context.md)；请求 Header、显式参数优先和后端授权边界见[全局选择器 Header 与授权契约](docs/global-selector-header-contract.md)。

## 子项目开发规范

使用本包进行二次开发、配置、扩展或升级的子项目，必须遵循包内的[模块使用与二次开发规范](docs/MODULE-DEVELOPMENT-STANDARD.md)。该规范不要求子项目采用本包发布方的代码包名、源码目录或业务实现。

## 模块开发与设计资料

[项目设计和开发参考资料](docs/project-reference/INDEX.md) 提供发布方的设计、需求及规则背景，不构成下游强制约束。

公共组件：[通用行为验证码组件](docs/behavior-captcha.md)，登录与 API 二次验证共用，包含操作指引、题面刷新和验证结果事件。

业务应用公共启动入口及界面偏好加载见[管理端公共启动入口](docs/admin-bootstrap.md)。

个人消息服务与可信工作流目标：[接入指南](docs/personal-message-integration.md)。

企业 App 内网页授权及会话边界：[免登集成指南](docs/enterprise-inapp-login.md)。

API 字段分组的开发期静态声明、登录有效许可、本地合并及缺失默认见 [属性组授权接入指南](docs/api-attribute-group-permissions.md)；运行时模型专属契约见[运行时元数据接入指南](docs/runtime-crud-metadata.md)。

字段契约按需加载：[设计](docs/data-attr-shards-design.md)、[实现说明](docs/data-attr-shards-implementation.md)、[使用与二次开发指南](docs/data-attr-shards-usage.md)。
接口操作内的信息组与枚举／字典值勾选及权限串格式见 [接口级数据授权接入指南](docs/api-scoped-attribute-grants.md)，模块边界见[设计](docs/api-scoped-attribute-grants-design.md)与[实现说明](docs/api-scoped-attribute-grants-implementation.md)。

枚举字段对应记录的访问范围授权见[枚举记录范围授权接入指南](docs/enum-record-scope-permissions.md)。

## CRUD 表单编辑与关闭

公共 CRUD 的新增、编辑和单 JSON 字段编辑在业务值有修改时，取消、关闭或 Escape 会先询问继续编辑或放弃修改；取消确认保留输入，恢复原值后不再提示。保存失败保留输入及原始比较基准，保存中禁用关闭。分组折叠和快捷填写不视为业务修改。普通表单沿用用户展示设置的宽高上限，并限制顶部偏移以保持窄屏操作按钮可达；密码及密钥输入不使用浏览器保存的后台登录凭据自动填入。

详情首次打开会为当前权限与UI设置允许的选择字段读取既有只读选项标签；组织选择器沿用原有授权接口。该行为不会增加业务字段、改变提交范围或扩大凭据权限。最小验证：打开标准CRUD编辑记录，修改后模拟保存失败，点击取消并选择继续编辑应保留输入；还原原值后取消可直接关闭。

运行时模型与独立页面复用公共 CRUD 的字段、策略和服务回调见[运行时元数据接入指南](docs/runtime-crud-metadata.md)。

## 公共 CRUD 表头排序

标准查询栏默认按租户、组织、名称或 ID、其他条件排列。具有实体映射和权限的名称、类型、类别、枚举、字典、日期时间及不超过 128 字符的普通字符串默认提供表头排序；其他后端标量字段可通过页面展示设置开启。配置入口与边界见 [表头排序使用指南](docs/crud-sort-settings.md)。

# MP4 JSON 元数据

浏览器读写本地或可访问的网络 MP4 标记：[MP4 JSON 元数据使用指南](docs/mp4-json-metadata.md)。

## 删除确认说明

标准 CRUD 删除确认框可配置业务说明，详见 [CRUD 删除确认说明](docs/crud-delete-confirmation.md)。

页面组织与用户摘要：[使用指南](docs/page-user-org-summary.md)。

个人中心手机布局与操作见 [使用指南](docs/profile-mobile.md)。

界面缩放与 REM 的设置和本地偏好见 [使用指南](docs/interface-scale.md)。

- [统一权限入口与操作字段判断](docs/authorization-context.md)

## 异步组件加载

在 Vue 页面中从 `@levin/admin-framework/framework-commons/shared/async-component` 导入 `defineAdminAsyncComponent`，传入只负责加载组件的函数，例如 `defineAdminAsyncComponent(() => import('./settings.vue'))`。不要在加载器内提交业务请求。

组件资源加载失败时，框架在 300 毫秒后重试一次。仍失败时检查入口版本并询问是否刷新，取消可保留未保存内容。不会改变权限或重放业务操作。可在测试环境阻断组件脚本，检查刷新提示，解除阻断后刷新并重新打开组件。

连接助手的[独立静态目录和 CDN 配置](docs/ai-agent.md#独立下载目录)需由站点单独提供。

AI 助手调整页面展示配置见[使用说明](docs/page-display-setting-record.md#通过-ai-助手配置)、[设计](docs/page-display-agent-design.md)与[实现](docs/page-display-agent-implementation.md)。

公共表单选择展示：[设计](docs/form-choice-design.md)、[实现](docs/form-choice-implementation.md)、[使用](docs/crud-layout.md#查询排列占位符与全部选项)。

[页面展示设置用户手册](docs/page-display-settings-user-guide.md) 是管理员和 AI 助手的完整操作说明。

页面配置与另存：[使用说明](docs/page-display-settings-user-guide.md#基础配置页面配置与另存为新页面)、[设计](docs/page-save-as-design.md)、[实现与接入](docs/page-save-as-implementation.md)。

网页助手通用交互：[使用指南](docs/ai-agent.md)、[设计](docs/ai-agent-interaction-design.md)、[实现说明](docs/ai-agent-interaction-implementation.md)。

网页助手[最小参数与续读](docs/ai-agent.md#网页助手工具协议)、[设计](docs/ai-agent-interaction-design.md#模型可见协议)和[实现](docs/ai-agent-interaction-implementation.md#工具契约和局部观察)。

网页助手[待确认事项与未完成成果](docs/ai-agent.md#待确认事项与未完成成果)、[人工决定与成果边界](docs/ai-agent-interaction-design.md#人工决定与成果边界)及[续办机制](docs/ai-agent-interaction-implementation.md#续办机制)。

网页助手[自动续办](docs/ai-agent.md#上下文不足时自动续办)、[会话边界](docs/ai-agent-interaction-design.md#模型会话和任务的边界)和[交接实现](docs/ai-agent-interaction-implementation.md#上下文交接与参数恢复)。

- [核对交接成果](docs/ai-agent.md#核对交接成果) · [成果与工作副本](docs/ai-agent-interaction-design.md#成果与工作副本) · [交接证据验证](docs/ai-agent-interaction-implementation.md#交接证据验证)

- [工作状态去重与兼容性](docs/ai-agent-interaction-implementation.md#工作状态去重)

- [保护停止后的结果](docs/ai-agent.md#保护停止后的结果) · [换段与保护答复](docs/ai-agent-interaction-implementation.md#换段与保护答复)

- [敏感字段设置](docs/ai-agent.md#敏感字段设置) · [字段规则实现](docs/ai-agent-interaction-implementation.md#字段规则)

- [本地编辑器取消与重开](docs/ai-agent-interaction-implementation.md#本地编辑器取消与重开)
