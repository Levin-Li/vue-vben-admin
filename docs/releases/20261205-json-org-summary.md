# JSON 编辑器与组织用户摘要发布

本批交付 JSON Schema 编辑器来源优先级、元数据保存验证及组织用户摘要、归属权限和流程日志界面。发布版本：`@levin/admin-framework`、`@levin/bpm-designer`、`@levin/bpm-runtime-ui` 均为 `6.0.49`，`@levin/oak-base-admin` 为 `6.0.62`。此前 `6.0.48` / `6.0.61` 已上传，但包内 AGENTS.md 缺少两项指南索引，后续版本通过模板修正。

发布前定向前端测试 65 项、发布文档同步测试 24 项通过；真实浏览器和隔离 H2 验证编辑后重新读取时保留 Schema。标准发布器完成静态字段契约、构建、精确依赖、实际 tarball 和独立消费者检查；实际框架包 AGENTS.md 与 README 均包含编辑器及摘要指南链接。字段契约仅按后端导出顺序调整，按 ID 比较内容一致。未覆盖生产业务认证链或 PostgreSQL。
