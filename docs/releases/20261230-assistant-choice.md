# AI 助手 6.1.36 发布记录

1. 配套版本 6.1.0。前端从 5846756a7 至 0f5fd242d，唯一候选和实际上传包为 @levin/admin-framework，从 6.1.35 升至 6.1.36。下游更新依赖与锁文件，构建并部署应用后生效。基础业务包维持 6.1.28。
2. 本批支持普通偏好等待三分钟后由模型自行判断，补充菜单、相邻禁用状态与操作回执。详见[使用指南](../../packages/business/admin-framework/docs/ai-agent.md#选择方案)。不改变审批要求。发布过程未调用在线模型。
3. 标准命令为 `pnpm run publish:packages -- --since=5846756a7`。首次上传超时，失败版本查询未命中。修正超时后重新构建，独立安装、框架入口和基础布局生产构建均通过，发布至 Nexus hosted npm，标签 latest。专家目录刷新超时，沿用 4a84e211b225dc3759b3bec8308c56c5a612bc4f。包内自动生成的 AGENTS.md 未保留源文件单列摘要，完整设计文档仍在包中。
4. 归档 levin-admin-framework-6.1.36.tgz 内部版本 6.1.36，4351 个文件，SHA-256 为 `0e640494724648246382b32cf34f6b7ceb9fd5a6b121340678b67e2e3d7c6b79`。以下 16 个相对包根目录的路径全部通过 dry-run 清单与上传前归档逐文件内容核对。

- `docs/ai-agent-interaction-design.md`
- `docs/ai-agent-interaction-implementation.md`
- `docs/ai-agent.md`
- `src/framework-commons/app/ai-agent/__tests__/business-discovery.test.ts`
- `src/framework-commons/app/ai-agent/__tests__/context-continuity.test.ts`
- `src/framework-commons/app/ai-agent/__tests__/decision-queue.test.ts`
- `src/framework-commons/app/ai-agent/__tests__/interface-fallback.test.ts`
- `src/framework-commons/app/ai-agent/agent-panel.vue`
- `src/framework-commons/app/ai-agent/business-discovery.ts`
- `src/framework-commons/app/ai-agent/capability-index.ts`
- `src/framework-commons/app/ai-agent/decision-queue.ts`
- `src/framework-commons/app/ai-agent/interface-fallback.ts`
- `src/framework-commons/app/ai-agent/operation-tools.ts`
- `src/framework-commons/app/ai-agent/runtime-directory.ts`
- `src/framework-commons/app/ai-agent/sdk-runner.ts`
- `src/framework-commons/app/ai-agent/tool-protocol.ts`
