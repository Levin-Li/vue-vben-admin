# AI 助手与菜单展示设置发布记录

1. 在 6.1.0 分支比较 eeac71704 至 8f41a6136。[91 项变更清单](20261230-assistant-runtime-files.json)逐行列出 Git 状态、文件名和归属。管理框架 42 项、基础业务包 32 项、工作区及应用 17 项。已核对 dry-run 与实际归档的路径、版本和构建目录。其他包依赖范围兼容。
2. 标准入口为 `pnpm run publish:packages -- --since=eeac71704`。首次独立安装请求公网过慢，上传前中止。第二次使用全局缓存优先策略，重新执行构建和消费者检查。专家目录远端更新超时，沿用 d95ccb836e58cca4b2577abcec3275393fe05ccd。权限报告仍有 58 项待核查，接口扫描有 7 项待核查。
3. @levin/admin-framework 从 6.1.34 升至 6.1.35。归档 4351 个文件，SHA-256 为 `26963bde49fa780d12b7ae970150f539cb220db487a44fa3b0337414573d4210`。发布脚本生成的 AGENTS.md 未保留源码顶部单独的核心思路摘要，正文与设计文档入口仍在包内。见[设计思路](../../packages/business/admin-framework/docs/ai-agent-interaction-design.md#ai-助手核心设计思路)。
4. @levin/oak-base-admin 从 6.1.27 升至 6.1.28。归档 6492 个文件，SHA-256 为 `9e67039ce59e468857c777d0ad7faa11194aa425905cca36c1b2967f66673ba6`。
5. 下游同步更新依赖、锁文件和后端 6.1.0-SNAPSHOT。先按后端菜单展示设置迁移指南核查旧引用。旧 UiSetting/use/base 调用改用 UiSetting/use/resolve。此次没有部署应用。

6. 两个包均通过独立安装，管理框架入口、基础布局及基础业务入口通过独立生产构建。标准发布器已将两个版本上传至 Nexus。
