# AI 助手工具发现与管理端 6.1 配套升级

本批次以 9e01e703 为上次发布基线，功能提交截至 6d75a6e6。四个包使用同一批 tarball 完成独立消费验证。下游按下表精确版本同步依赖并刷新锁文件。后端配套 6.1.0-SNAPSHOT，需核对模型主密钥和机器人通知群免打扰字段扩容。详见[模型助手](../../packages/business/oak-base-admin/docs/modules/assistant-dev.md)、[工作流](../../packages/business/oak-base-admin/docs/ai-agent-business.md#用对话设计流程和节点通知)和[排序设置](../../packages/business/admin-framework/docs/crud-sort-settings.md)。

## 交付内容

- 助手改用 OpenAI Agents SDK 原生工具与审批。首轮只开放基础检索和计划，按需发现专用业务、页面、文档和接口工具。生产站点需保留 110 份工具 JSON 和 205 篇独立 Markdown。
- 工作流设计器携带审批路由校验，基础业务包包含流程和报表的草稿核验、机器人多时段配置和助手文档。应用仍须按原有权限运行，包发布不会触发报表或工作流上线。
- 管理框架包含异步组件恢复、可排序字段和通用查询适配。同步包文档时保留排序、操作防重、插件配置与模块手册的入口。

## 验收与文件摘要

前端定向回归 358 项通过。核验包内导出、内部依赖、实际增删文件、业务手册和下游开发规范。以下为本批 npm 包和安装文件 SHA-256。

```text
@levin/admin-framework 6.1.11 085f0e724637d863bd3d885c8a373b4d68e78eec8045a51092df720a7ebecc94
@levin/bpm-designer 6.1.11 f39f8618f050c65a2f61ba35e46f6d4c83c9d5c959e6cba2141dab3b7f9b3d9c
@levin/bpm-runtime-ui 6.1.11 b1b0e247fdf07dc27d97ed1363258034c6343732a95745d2851718bb3790fea8
@levin/oak-base-admin 6.1.13 5a2690b5147105a0c10edbc7101878c4662ee1c11c7d88e04e4bf3fd5e972008
```

四份安装包均通过发布器的独立安装与五个入口的 Vite 构建。四次 npm publish 均成功。使用同批 tarball 的 Chrome 开发态与生产预览验收，冷启动、刷新后点击均通过。测试使用真实 SDK 与本机模拟供应商响应，未使用真实模型密钥。校验脚本提高了读取 SDK 单文件的缓冲上限，未改动构件字节。升级后核对浏览器首次调用时才加载 SDK 的独立测试场景，管理端应用仍允许首页 30 秒预加载。
