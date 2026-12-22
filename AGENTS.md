## Git 版本管理（强制）

1. 每次任务开始及结束必须读取并执行 [Git 版本管理规范](../../docs/Git版本管理规范.md)。按[前后端配套分支规范](../../docs/前后端配套分支规范.md)确定目标，只对当前版本和相关任务做合并判断；按[Git 分支与工作树开发规范](../../docs/Git分支与工作树开发规范.md)隔离任务和清理资源。
2. 先确认两端实际 Git 根，在后端根运行 [只读版本检查](../../scripts/check-git-version.py) `python3 -B scripts/check-git-version.py`，分别报告主工作树、临时资源和版本差距。结束时加 `--check`，按实际任务追加 `--task` 和 `--resource`。只读盘点不授予写入权限。
3. 用 git-version.py start 在每次建分支前同步，严格从本地目标分支创建。用 finish 再同步、合回本地目标、在主工作树验证，随后由本地同名分支普通推送。禁止临时工作树直推正式版本。失败保护现场，未授权提交的成果保留交接。
4. 先按[工作区选择规则](../../docs/Git分支与工作树开发规范.md#基本概念与选择)判断。续办或小改动优先安全复用。明显独立且工作量大的新需求先说明推荐理由，等用户选择分开或合办后执行，合办分开记录。
5. 相对链接以标准配套目录为准。独立工作树请从本项目对应后端检出的 `docs/Git版本管理规范.md` 读取原文，在该后端根运行检查并用 `--frontend` 指定管理前端 Git 根。无法定位时报告缺口并按可用规则手动盘点，不得将上层目录误作管理前端仓库。

## 明确要求推送或部署时直接执行

用户主动说“推送代码”“部署”或同义指令，即已授权对应交付动作及必要步骤。即使之前约定暂不推送或部署，也按最新明确指令执行。无需另提方案、重复确认或等待三分钟。只说推送不自动部署，只说部署不额外推送或发布构件。询问、讨论或假设不构成执行指令。

- 推送时按本次任务和用户指定范围核对差异、敏感信息及目标分支，分别提交相关仓库，依 Git 规范集成、验证并普通推送。默认保留后端无关的 `admin-ui/` 未跟踪文件，使用 `--preserve-admin-ui`，不另问。不得夹带其他任务、绕过钩子或强推。
- 部署时先找到并阅读目标环境对应的部署文档，依文档完成前置检查、部署、健康检查和验收，失败时按文档在授权范围内处置或回滚，报告环境、版本及结果。
- 能从上下文和文档核实的信息自行核实。只有目标无法确定、缺少必要权限、存在冲突或超出授权的破坏性操作等真实阻塞时，才暂停受影响的步骤，仅询问阻塞项。新开发需求仍按下节执行。

## 实施前必须人工确认方案

1. 除上述明确交付指令外，每项新任务都要先提出具体方案，等用户明确同意当前方案后才能开始实施。需求清楚、改动很小、已有 OpenSpec 任务或用户曾批准其他方案，都不能替代本次确认。
2. 确认前只允许必要的只读分析、仓库状态检查和方案沟通。不得修改代码、文档、规则、OpenSpec、配置或数据库，不得创建分支或工作树、安装依赖、生成、测试、构建、部署、发布、提交或推送。
3. 方案用连续编号说明需求理解、现状与可复用能力、具体步骤与涉及模块、影响及兼容风险、验证方式、交付范围（含是否发布、提交、合并、推送）、待确认事项和推荐意见。明确请用户确认后停下等待。
4. 确认不设时限。沉默、超时、自动续跑或仅提出问题均不视为同意。用户要求调整时先更新方案并重新确认。实施中目标、范围、关键技术路线、风险或交付方式发生重大变化时，暂停受影响的工作，说明变化并再次等用户明确确认。
5. 用户确认后先按项目规则核对或更新 OpenSpec，再在确认范围内自主完成实现、验证、修复和交付。同一任务续办且方案未变，不重复索取确认。专项授权仍须遵守。

除上述明确交付指令外，仅在确认后的验证结论和提交交付环节保留最多 3 分钟调整窗口，未收到调整意见时在已授权范围内继续。

[页面尺寸单位](前端页面开发规则.md#页面尺寸单位强制)与[界面缩放兼容开发规则](前端模块开发规则.md#界面缩放兼容开发规则)适用于页面、组件、模板及生成器。

[新页面权限入口强制规则](前端页面开发规则.md#新页面权限入口强制)与[使用示例](packages/business/admin-framework/docs/authorization-context.md)。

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
本文件随 vben-admin-monorepo npm 发布包分发。使用本包进行二次开发、扩展、配置、升级或发布的子项目，必须先读取并遵循 [模块开发规范](docs/MODULE-DEVELOPMENT-STANDARD.md)。规范仅约束公开入口、兼容扩展、安全、测试和升级，不要求采用发布方代码包名、目录或业务实现。



[项目设计和开发参考资料](docs/project-reference/INDEX.md) 为非规范性参考，不构成下游项目的强制要求。
</INSTRUCTIONS>
[2026-11-25 已完成能力发布记录](docs/releases/20261125-completed-features.md)说明发布范围和未完成能力边界。

[2026-11-25 工单弹窗增量发布记录](docs/releases/20261125-ticket-dialog.md)说明包版本和验证范围。

[2026-11-25 组织用户与工单截图修复发布记录](docs/releases/20261125-orguser-ticket-capture.md)说明入口、截图兼容和验证范围。

[机器人通知群免打扰发布记录](docs/releases/20261211-robot-notify-quiet-hours.md)记录版本和部署边界。

[工作流待办配套发布说明](docs/releases/20261213-workflow-todo.md)

[工作流专业设计、运行及管理配套发布](docs/releases/20261214-workflow-studio.md)

报表模型协作说明可直接复制 [levin-report-planner/SKILL.md](docs/skills/levin-report-planner/SKILL.md)。

[独立 Go 连接助手源码、下载安装、局域网与兼容接口](tools/codex-connector/README.md)

[6.1.0 管理端包发布与构建体积](docs/releases/20261217-610.md)

[复杂报表双向配置发布记录](docs/releases/20261221-report-e2e.md)

[标准 CRUD 助手与权限扫描发布记录](docs/releases/20261221-crud-agent-permissions.md)

- Galaxy 系统主题的[使用说明](packages/effects/layouts/docs/sidebar-interactions.md#galaxy-系统主题)和[集成指南](packages/@core/foundation/docs/聚合包使用与迁移指南.md#galaxy-主题集成)。

- 墨韵青系统主题的[使用说明](packages/effects/layouts/docs/sidebar-interactions.md#墨韵青)与[偏好兼容指南](packages/@core/foundation/docs/聚合包使用与迁移指南.md#墨韵青偏好兼容)。
