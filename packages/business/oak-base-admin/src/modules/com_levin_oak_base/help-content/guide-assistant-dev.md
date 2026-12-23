# AI 助手 · 开发与测试

## 入口与边界

从管理端布局、路由和对应的组件入口定位此功能。

关联入口与内嵌视图包括 `全局布局 → AI助手`。

## 实现与回归

注册 AgentSkill 的输入契约、权限和执行函数。Session 维护对话，Runner 调用原生工具，RunState 恢复审批。验收调整任务、工具失败纠正、权限撤销和草稿读回。禁止将密钥写入文档。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 对照结果来源和业务页面。对写入说明是只看预览还是保存草稿；删除及敏感操作需核对审批清单。停止不会撤销已发出的请求。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

[查看操作步骤](?doc=guide-assistant-user)

## 前端构建全量 Swagger 工具

1. 在构建机从同版本隔离后端导出 `/v3/api-docs` 到临时文件。在管理前端仓库根执行 `LEVIN_AGENT_OPENAPI_FILE=/path/to/openapi.json node scripts/scan-agent-api-candidates.mjs`。支持 OpenAPI 3.0、3.1 JSON 和项目的 Base64 JSON 包装。不提交原文档。生产网关无需开放 Swagger。
2. 核对 `scripts/agent-swagger.snapshot.json` 与 `scripts/agent-swagger.coverage.json`。快照剔除服务器地址、认证配置、默认值和示例。离线构建从快照复现，后端接口变化须刷新。报告按方法加路径逐项列出生成状态、风险、权限来源和缺项原因。路径数与操作数不同。通配路由需有具体契约才能调用。
3. 构建业务包后执行 `node scripts/scan-agent-api-candidates.mjs --check --dist`，检查独立 JSON 索引和模块文件。框架仅缓存文件，工具按当前运行及账号动态启用。接口生成不依赖菜单、CRUD、服务类、原方法名或字段白名单。装饰器只补充权限表达式。存在映射时由当前 RBAC 先校验，无映射时以服务端鉴权为准。所有请求沿用登录客户端、当前数据范围及字段策略。发现接口不等于授予权限。
4. 用 `swagger_search` 的 query 指定资源、服务名或业务名，action 指定操作，page 从 1 开始。优先精确搜索，例如 DomainService 和 list。返回的 tool 可直接调用。路径与查询参数放在顶层，JSON 请求体放在 body。数组、枚举、嵌套对象与必填项按文档校验。用 `swagger_describe` 查 input、input.body、input.body.items.[] 或 output.data。结果较大时分页或缩小查询范围，truncated 表示仅展示了部分结果。上传由用户本地选择文件，模型不得指定本机文件路径。外部签名和第三方身份不能由网页登录替代。
5. 权限、删除、发布、资金、外发等高风险操作需通过 SDK 审批。清缓存即使是 GET 也应显示确认卡。通用写入回执只证明请求结果，须按返回标识或业务键另行读回核验，结果不明时禁止重复提交。报表与流程优先用专用设计工具，保留版本、租约及草稿核验。
6. 在隔离环境按有权和无权身份验证接口可见性、服务端拒绝、撤销权限、切换租户、未知字段、审批前无请求及审批后复核。通过 `report_find` 传入已保存草稿的 reportId、componentId 和 previewCounts=true，核对实际计数和按日计数。仅返回前 20 行及 hasMore。明细、外部源、共享数据集、必填筛选或受限输出请在设计器核对。

## 验证业务工具按需发现

管理端新任务初始提供 find_tools、swagger_search 和 show_plan。find_tools 的 query 可用“报表”“工作流设计”“文档”“页面”“专家”或工具名，多项用逗号分开。模型收到的下一次请求中才有命中函数的参数。接口契约通过 swagger_search 单独检索。业务查询和审批走原生 SDK，目录查询不会执行写入。

在开发环境核对首轮请求、检索后的函数、取消审批和撤权后的结果。查询返回 hasMore 时可用 page 翻页。新任务重新发现工具，已保存对话不会授予旧权限。
