# Web Agent 权限管理前端发布记录

2026-12-20 从 6.1.0 分支基线 0d4549f3 开发并发布。四个 @levin 包 admin-framework、oak-base-admin、bpm-designer 和 bpm-runtime-ui 均为 6.1.2，使用 latest 标签。配套后端为 6.1.0-SNAPSHOT，需包含 AgentAuthorization 接口。本次未部署站点。

## 验证范围

菜单权限扫描、助手接口候选检查、字段分片校验、应用类型检查、20 个文件的 173 项测试和独立安装验证通过。隔离浏览器使用真实 DeepSeek 测试了授权、移除前取消及确认、菜单查询依赖修复及复验。部分自然语言请求需补充准确的目标 ID。用独立测试账号核对用户列表、字段和下拉，未覆盖全部业务页面。

使用步骤与权限边界见[业务助手说明](../../packages/business/oak-base-admin/docs/ai-agent-business.md)。
