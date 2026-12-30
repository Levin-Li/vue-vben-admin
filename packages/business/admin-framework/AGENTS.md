# Published Package AGENTS.md

<INSTRUCTIONS>

[AI 助手核心设计思路](docs/ai-agent-interaction-design.md#ai-助手核心设计思路)　静态扫描负责建立业务知识，编译时注入负责建立控件关联，运行时负责提供真实状态，DOM 和视觉识别负责兜底，由模型自主决定如何使用。

[表头排序与虚拟列映射](docs/crud-sort-settings.md)

[公共 CRUD 耗时操作与按钮防重](docs/crud-layout.md#耗时操作的防重与进度条)

[公共 CRUD 查询、详情与表单布局](docs/crud-layout.md)

页面展示设置与助手操作：[使用说明](docs/page-display-setting-record.md)、[设计](docs/page-display-agent-design.md)、[实现](docs/page-display-agent-implementation.md)。
本文件随 @levin/admin-framework npm 发布包分发。

所有子项目必须遵循 [模块开发规范](docs/MODULE-DEVELOPMENT-STANDARD.md) 和 [开发规范总索引](docs/00-开发规范总索引.md)，统一执行 Git、OpenSpec 和 AI Agent 工作流程。按[接入手册](docs/manual/downstream.md)配置根入口和检查工具。

页面展示设置：[用户手册](docs/page-display-settings-user-guide.md)、[设计](docs/form-choice-design.md)、[实现](docs/form-choice-implementation.md)。

全局选择器 Header 与授权契约见 [docs/global-selector-header-contract.md](docs/global-selector-header-contract.md)；业务应用公共启动入口及界面偏好加载见 [docs/admin-bootstrap.md](docs/admin-bootstrap.md)。

个人消息服务与可信来源导航：[接入指南](docs/personal-message-integration.md)。

默认管理员强制改密：[接入指南](docs/initial-password-change.md)。

API 属性组权限的轻量分配、后端元数据契约与保存语义见 [属性组授权接入指南](docs/api-attribute-group-permissions.md)。

字段契约按需加载见 [设计](docs/data-attr-shards-design.md)、[实现说明](docs/data-attr-shards-implementation.md) 和 [使用与二次开发指南](docs/data-attr-shards-usage.md)。

公共 CRUD 新增时生成的隐藏必需字段见 [CRUD 隐藏字段提交指南](docs/crud-create-hidden-fields.md)。

标准删除确认框的业务说明见 [CRUD 删除确认说明](docs/crud-delete-confirmation.md)。

标准 CRUD 标签缓存接入与失效边界见 [标签缓存接入指南](docs/crud-tab-cache.md)。

标准 CRUD 帮助入口注册与权限边界见 [帮助入口接入指南](docs/crud-help-action.md)。

标准 CRUD 详情字段开发期声明、排序及检查见 [详情字段使用指南](docs/crud-detail-static-fields.md)。

标准 CRUD 金额字段的四位分组、默认单位和页面覆盖见 [金额展示使用说明](docs/crud-money-display.md)。

标准 CRUD 本地下拉的文本、拼音与首字母搜索见 [本地选项搜索使用说明](docs/crud-local-search.md)。

实现 EditableObject 的实体在标准 CRUD 中的超管可见性与编辑规则见 [EditableObject 标准 CRUD 使用说明](docs/crud-editableobject-access.md)。

紧凑列表的表头固定列图标与临时收展见 [紧凑表格固定列使用指南](docs/crud-compact-fixed-columns.md)。

公共 CRUD 的当前页表头拖动、列宽边界及刷新恢复见 [临时列宽使用指南](docs/crud-temporary-column-resize.md)。

公共 CRUD 导入导出与 XLSX：[使用指南](docs/公共CRUD导入导出使用指南.md)、[设计](docs/公共CRUD导出设计.md)、[实现说明](docs/公共CRUD导出实现说明.md)、[开发指南](docs/公共CRUD导出开发指南.md)。

本地长期与临时上传 API 见 [本地文件上传 API 使用指南](docs/local-file-storage-upload.md)。

列表标签化显示：[使用与集成指南](docs/list-beautify-guide.md)、[设计](docs/list-beautify-design.md)、[实现说明](docs/list-beautify-implementation.md)。

API 方法权限的服务级默认值与覆盖规则见 [服务权限默认值使用指南](docs/service-permission-defaults.md)。

默认主动加密路径及协议边界见 [使用指南](docs/url-acl-default-crypto-paths.md)。

租户公共记录：[使用指南](docs/crud-tenant-public-records.md)、[设计](docs/crud-tenant-public-records-design.md)、[实现说明](docs/crud-tenant-public-records-implementation.md)、[开发指南](docs/crud-tenant-public-records-development.md)。

平台公共角色只读权限查看见 [使用指南](docs/platform-role-permission-readonly.md)。

[权限变化、角色来源与刷新说明](docs/api-scoped-attribute-grants.md)

[统一权限入口与操作字段判断](docs/authorization-context.md)

[AI 助手统一索引与按需加载](docs/ai-agent.md#统一索引入口)

[AI 助手使用与本机 Codex 连接](docs/ai-agent.md)

界面缩放与 REM 的设置和本地偏好见 [使用指南](docs/interface-scale.md)。

个人中心手机布局与操作见 [使用指南](docs/profile-mobile.md)。

标准 CRUD 租户与组织选择及查询联动见 [用户与组织选择器使用指南](docs/components/user-org-selector.md) 和 [第三方用户手册](src/framework-commons/docs/第三方用户手册.md)。

页面组织和用户摘要见 [页面摘要指南](docs/page-user-org-summary.md)。

JSON Schema 编辑器见 [编辑器使用指南](docs/json-schema-editor-reference.md)。

[项目设计和开发参考资料](docs/project-reference/INDEX.md) 为非规范性参考，不构成下游项目的强制要求。
</INSTRUCTIONS>

网页助手[最小参数与续读](docs/ai-agent.md#网页助手工具协议)、[设计](docs/ai-agent-interaction-design.md#模型可见协议)和[实现](docs/ai-agent-interaction-implementation.md#工具契约和局部观察)。

网页助手[待确认事项与未完成成果](docs/ai-agent.md#待确认事项与未完成成果)、[人工决定与成果边界](docs/ai-agent-interaction-design.md#人工决定与成果边界)及[续办机制](docs/ai-agent-interaction-implementation.md#续办机制)。

网页助手[自动续办](docs/ai-agent.md#上下文不足时自动续办)、[会话边界](docs/ai-agent-interaction-design.md#模型会话和任务的边界)和[交接实现](docs/ai-agent-interaction-implementation.md#上下文交接与参数恢复)。

- [核对交接成果](docs/ai-agent.md#核对交接成果) · [成果与工作副本](docs/ai-agent-interaction-design.md#成果与工作副本) · [交接证据验证](docs/ai-agent-interaction-implementation.md#交接证据验证)

- [工作状态去重与兼容性](docs/ai-agent-interaction-implementation.md#工作状态去重)

- [保护停止后的结果](docs/ai-agent.md#保护停止后的结果) · [换段与保护答复](docs/ai-agent-interaction-implementation.md#换段与保护答复)

- [敏感字段设置](docs/ai-agent.md#敏感字段设置) · [字段规则实现](docs/ai-agent-interaction-implementation.md#字段规则)

- [本地编辑器取消与重开](docs/ai-agent-interaction-implementation.md#本地编辑器取消与重开)
