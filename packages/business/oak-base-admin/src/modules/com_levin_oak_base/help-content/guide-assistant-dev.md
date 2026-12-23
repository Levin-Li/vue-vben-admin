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

## 前端构建 Swagger 工具

1. 从同版本隔离后端导出 `/v3/api-docs` 到构建机临时文件。在管理前端根执行 `LEVIN_AGENT_OPENAPI_FILE=/path/to/openapi.json node scripts/scan-agent-api-candidates.mjs`。输入支持 OpenAPI 3.0、3.1 JSON 以及本项目的 Base64 JSON 包装。不要提交原文件。
2. 核对 `scripts/agent-swagger.snapshot.json` 与 `api/swagger-tools` 的差异。快照只含经审查的字段和操作。接口变化须重新导出，常规离线构建复用快照，生产环境无需开放 Swagger。页面契约、服务方法、权限、HTTP 方法、路径或必填项不匹配时跳过操作，空包构建失败。
3. 构建业务包后执行 `node scripts/scan-agent-api-candidates.mjs --check --dist`。生产构建应有独立索引和服务 JSON。浏览器搜索时只下载索引与命中服务，Markdown 在打开条目时加载。检查网络中没有原始 Swagger 请求。
4. 用 `swagger_search` 输入业务名或服务名，按页查看已授权函数。SDK 按当前会话启用函数，调用前复核授权。用区域列表核对分页和 total，再撤销权限复查。目录找不到时检查构建快照、字段约束和当前权限，禁止传入任意 URL 或执行下载的源码。
5. 通过 `report_find` 传入已保存草稿的 reportId、componentId 和 previewCounts=true，核对实际计数和按日计数。仅返回前 20 行及 hasMore。明细、外部源、共享数据集、必填筛选、受限输出或字段不匹配时请在设计器核对。
