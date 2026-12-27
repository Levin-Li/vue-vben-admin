- 公共组件复用前查阅[公共组件登记](公共组件登记.md)，包括单色/渐变及组织/用户选择器。

## Git 版本管理（强制）

1. 每次任务开始及结束必须读取并执行 [Git 版本管理规范](../../docs/Git版本管理规范.md)。按[前后端配套分支规范](../../docs/前后端配套分支规范.md)确定目标，只对当前版本和相关任务做合并判断；按[Git 分支与工作树开发规范](../../docs/Git分支与工作树开发规范.md)隔离任务和清理资源。
2. 先确认两端实际 Git 根，在后端根运行 [只读版本检查](../../scripts/check-git-version.py) `python3 -B scripts/check-git-version.py`，分别报告主工作树、临时资源和版本差距。结束时加 `--check`，按实际任务追加 `--task` 和 `--resource`。只读盘点不授予写入权限。
3. 用 git-version.py start 在每次建分支前同步，严格从本地目标分支创建。用 finish 再同步、合回本地目标、在主工作树验证，随后由本地同名分支普通推送。禁止临时工作树直推正式版本。失败时保护现场，按下文的默认 Git 交付规则执行。
4. 先按[工作区选择规则](../../docs/Git分支与工作树开发规范.md#基本概念与选择)判断。续办或小改动优先安全复用。明显独立且工作量大的新需求先说明推荐理由，等用户选择分开或合办后执行，合办分开记录。
5. 相对链接以标准配套目录为准。独立工作树请从本项目对应后端检出的 `docs/Git版本管理规范.md` 读取原文，在该后端根运行检查并用 `--frontend` 指定管理前端 Git 根。无法定位时报告缺口并按可用规则手动盘点，不得将上层目录误作管理前端仓库。

## 已确认任务的默认 Git 交付（强制）

1. 用户确认开发方案后，默认已授权本任务必要的提交、合并、普通推送与清理。验证通过后主动分仓提交，用 git-version.py finish 同步并合回配套本地目标，在主工作树验证后从同名分支普通推送。无需另问、等待调整窗口或等用户提醒。不得自行在方案里加入“暂不合并、暂不推送”。
2. 用户明确说不提交、不合并或不推送时，按最新指令限制对应步骤及依赖步骤。不得用会推送的 finish 越过限制。保留未交付成果，说明已做步骤、分支、路径和如何续办。用户明确放弃的任务不合并，清理前仍须核对归属和保全要求。
3. 推送成功后核实提交已纳入目标，逐项清理本任务不再使用的临时分支、工作树、登记与构建资源，执行带 --check、--task 和适用 --resource 的本地复查。未提交、未合入、未推送或未清理的任务不得报告为全部完成。发现遗留先核对实际差异，不能只看提交数量或 OpenSpec 勾选状态。
4. 默认授权仅覆盖已确认范围。验证失败、冲突未解决或归属不清时保护现场，先在范围内修复并重试，仍受阻则说明原因与剩余工作。只读检查不触发写入。仍须确认新需求和重大变更，部署、发布构件及其它专项操作另按用户授权执行。

## 明确要求推送或部署时直接执行

用户主动说“推送代码”“部署”或同义指令，即已授权对应交付动作及必要步骤。即使之前约定暂不推送或部署，也按最新明确指令执行。无需另提方案、重复确认或等待三分钟。只说推送不自动部署，只说部署不额外推送或发布构件。询问、讨论或假设不构成执行指令。

- 推送时按本次任务和用户指定范围核对差异、敏感信息及目标分支，分别提交相关仓库，依 Git 规范集成、验证并普通推送。默认保留后端无关的 `admin-ui/` 未跟踪文件，使用 `--preserve-admin-ui`，不另问。不得夹带其他任务、绕过钩子或强推。
- 部署时先找到并阅读目标环境对应的部署文档，依文档完成前置检查、部署、健康检查和验收，失败时按文档在授权范围内处置或回滚，报告环境、版本及结果。
- 能从上下文和文档核实的信息自行核实。只有目标无法确定、缺少必要权限、存在冲突或超出授权的破坏性操作等真实阻塞时，才暂停受影响的步骤，仅询问阻塞项。新开发需求仍按下节执行。

## 实施前必须人工确认方案

1. 除上述明确交付指令外，每项新任务都要先提出具体方案，等用户明确同意当前方案后才能开始实施。需求清楚、改动很小、已有 OpenSpec 任务或用户曾批准其他方案，都不能替代本次确认。
2. 确认前只允许必要的只读分析、仓库状态检查和方案沟通。不得修改代码、文档、规则、OpenSpec、配置或数据库，不得创建分支或工作树、安装依赖、生成、测试、构建、部署、发布、提交或推送。
3. 方案用连续编号说明需求理解、现状与可复用能力、具体步骤与涉及模块、影响及兼容风险、验证方式、交付范围（按默认 Git 交付执行，列明用户明确限制和发布授权）、待确认事项和推荐意见。明确请用户确认后停下等待。
4. 确认不设时限。沉默、超时、自动续跑或仅提出问题均不视为同意。用户要求调整时先更新方案并重新确认。实施中目标、范围、关键技术路线、风险或交付方式发生重大变化时，暂停受影响的工作，说明变化并再次等用户明确确认。
5. 用户确认后先按项目规则核对或更新 OpenSpec，再在确认范围内自主完成实现、验证、修复和交付。同一任务续办且方案未变，不重复索取确认。专项授权仍须遵守。


## 页面规范入口

列表中的枚举、字典、布尔及固定选项，统一遵循 [有限取值字段标签展示](前端页面开发规则.md#列表有限取值字段标签展示强制)：四种结构与十种轻快柔和颜色组成 40 套预设；公共方法传列名、列值、列类型，布尔固定真绿假中性，状态分正常/成功/失败三系，仅布尔和状态标签带点。适用于所有列表页面。

统计数据列表的统计指标列默认必须可排序，适用范围、完整结果集排序和业务例外见 [统计数据列表指标默认排序](前端页面开发规则.md#统计数据列表指标默认排序强制)。

页面开发先读 [页面规则的适用范围与优先级](前端页面开发规则.md#页面规则的适用范围与优先级)。开发期 Schema 来源与布局由 [页面规范](前端页面开发规则.md#json-schema-来源与布局) 维护；查询由 [查询规则](前端查询表单规则.md) 维护；内容表单默认顺序由 [三段式规范](表单字段三段式分组与排序规范.md) 维护；模式切换、显隐提交和选项加载回显由 [运行时规则](前端表单运行时规则.md) 维护。模块与操作入口引用这些正式章节，保留各自的工程与业务动作要求。

[页面尺寸单位](前端页面开发规则.md#页面尺寸单位强制)与[界面缩放兼容开发规则](前端模块开发规则.md#界面缩放兼容开发规则)适用于页面、组件、模板及生成器。

[新页面权限入口强制规则](前端页面开发规则.md#新页面权限入口强制)与[使用示例](packages/business/admin-framework/docs/authorization-context.md)。

[2026-12-23 AI 助手与管理端配套发布](docs/releases/20261223-agent-discovery.md)

[2026-12-18 管理端 6.1.1 增量发布](docs/releases/20261218-611.md)记录本批构件、验证及范围。


[AI 助手、工作流与复杂报表发布记录](docs/releases/20261221-ai-workflow-reports.md)

[伙伴入口与 CRUD 发布记录](docs/releases/20261213-party-tenant-crud.md)说明本批范围及验证。

[查询标签冒号修复发布记录](docs/releases/20261208-query-label-no-colon.md)说明本批范围与验证。

[服务权限默认值发布记录](docs/releases/20261208-service-permission-defaults.md)说明本批范围与验证。

[2026-12-06 系统主题恢复提示修复发布记录](docs/releases/20261206-theme-reset.md)说明版本、验证与交付边界。

[2026-12-06 已完成前端改动发布记录](docs/releases/20261206-completed-ui.md)说明版本、验证与交付边界。

[2026-12-05 JSON 编辑器与组织用户摘要发布记录](docs/releases/20261205-json-org-summary.md)说明版本、验证与边界。

[2026-12-04 主题悬停与深色模式发布记录](docs/releases/20261204-theme-hover.md)说明版本、验证与发布边界。

[2026-12-01 报表布局与装饰图表发布记录](docs/releases/20261201-report-decoration.md)说明版本和验证边界。

[2026-11-24 公共 CRUD 与快捷新增修复发布记录](docs/releases/20261124-crud-quick-form.md)说明版本和验证边界。

[2026-11-21 数据脱敏配置发布记录](docs/releases/20261121-data-masking.md)说明版本、tarball 校验和验证边界。

# Published Package AGENTS.md

[2026-11-19 公共表单分步填写发布记录](docs/releases/20261119-crud-stepper.md)说明版本、验证与页面验收限制。

[2026-11-17 组织字段与关联列常量发布记录](docs/releases/20261117-org-join-constants.md)记录版本、校验和数据迁移边界。

[2026-11-15 前端页面开发规则发布记录](docs/releases/20261115-page-rules-release.md)说明规则正文随包交付、版本及验证。

[2026-11-15 全页面租户与组织字段补漏发布记录](docs/releases/20261115-crud-tenant-org-coverage.md)列出本次全视图核对、包版本、验证及部署边界。

[2026-11-15 管理前端全部可交付变更发布记录](docs/releases/20261115-all-changes.md)列出本批包版本、验证和部署边界。

<INSTRUCTIONS>
管理端源码仓库按配套后端的[开发规范总索引](../../docs/release/00-开发规范总索引.md)和[模块开发规范](../../docs/release/MODULE-DEVELOPMENT-STANDARD.md)组织交付。所有子项目必须统一执行 Git、OpenSpec 和 AI Agent 工作流程。各公共包内的规范索引和接入手册分别位于 docs/00-开发规范总索引.md 和 docs/manual/downstream.md。



[模块开发与集成](docs/frontend-module-development-rules.md)及[构件发布与文档检查](docs/admin-modules-publish.md)说明包内入口、版本与交付范围。
</INSTRUCTIONS>
[2026-11-25 已完成能力发布记录](docs/releases/20261125-completed-features.md)说明发布范围和未完成能力边界。

[2026-11-25 工单弹窗增量发布记录](docs/releases/20261125-ticket-dialog.md)说明包版本和验证范围。

[2026-11-25 组织用户与工单截图修复发布记录](docs/releases/20261125-orguser-ticket-capture.md)说明入口、截图兼容和验证范围。

[机器人通知群免打扰发布记录](docs/releases/20261211-robot-notify-quiet-hours.md)记录版本和部署边界。

[工作流待办配套发布说明](docs/releases/20261213-workflow-todo.md)

[工作流专业设计、运行及管理配套发布](docs/releases/20261214-workflow-studio.md)

报表模型协作说明可直接复制 [levin-report-planner/SKILL.md](docs/skills/levin-report-planner/SKILL.md)。

[连接助手独立下载配套 npm 发布及升级顺序](docs/releases/20261223-connector-static.md)

[独立 Go 连接助手源码、下载安装、局域网与兼容接口](tools/codex-connector/README.md)

[6.1.0 管理端包发布与构建体积](docs/releases/20261217-610.md)

[复杂报表双向配置发布记录](docs/releases/20261221-report-e2e.md)

[标准 CRUD 助手与权限扫描发布记录](docs/releases/20261221-crud-agent-permissions.md)

- Galaxy 系统主题的[使用说明](packages/effects/layouts/docs/sidebar-interactions.md#galaxy-系统主题)和[集成指南](packages/@core/foundation/docs/聚合包使用与迁移指南.md#galaxy-主题集成)。

- 墨韵青系统主题的[使用说明](packages/effects/layouts/docs/sidebar-interactions.md#墨韵青)与[偏好兼容指南](packages/@core/foundation/docs/聚合包使用与迁移指南.md#墨韵青偏好兼容)。

- [Page Agent 独立对照试验](scripts/page-agent-pilot/README.md)

- [2026-12-22 子项目统一规范与九包版本](docs/releases/20261222-downstream-standards.md)

## 页面操作

业务页面只需正常编写控件、事件和权限，不手写助手标记或注册业务工具。参阅[共用界面操作](packages/business/admin-framework/docs/ai-agent.md#共用界面操作)及[覆盖检查](scripts/check-shared-actions.mjs)。

## 独立 SDK 兼容资料（助手面板不加载）

[Swagger 全量生成及权限验收](packages/business/oak-base-admin/docs/modules/assistant-dev.md#前端构建全量-swagger-工具) · [逐操作覆盖报告](scripts/agent-swagger.coverage.json)

[登录页与头像菜单发布记录](docs/releases/20261223-avatar-tools.md)
