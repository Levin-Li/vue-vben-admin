# 工作流设计、运行与管理配套发布

1. 2026-12-14，以 abdd980a 为上次发布基线，业务源码截至 00531694，配套后端 47b9f0a90 与 6.0.0-SNAPSHOT。标准发布器已将 @levin/admin-framework、@levin/bpm-designer、@levin/bpm-runtime-ui 各 6.0.71 和 @levin/oak-base-admin 6.0.85 上传到 Nexus hosted npm 仓库，标签 latest。未部署生产站点。
2. 四个包分别涉及 1、17、9、17 个已提交变更文件。实际 tarball 逐项核对全部 44 个文件、构建入口、声明文件及精确内部依赖。工作流设计器依赖框架 6.0.71，运行包依赖框架与设计器 6.0.71，管理包引用上述三包 6.0.71。四包独立安装及五个公开入口构建通过。
3. 首次构建发现同步过程移除权限指南链接及菜单复制说明，已在上传前停止。修复模板和源手册后使用同一候选版本重新发布。前端功能测试 446 项、发布与文档测试 63 项通过。静态字段契约 958 个业务接口和 32 个报表接口一致。详情检查 78 项中 59 项通过、10 项有既有边界、9 项不适用。租户及组织检查 485 项中未检测到字段漏配，105 项需人工核对，未按全站通过统计。
4. 先升级后端再启用新配置。见[工作流设计器使用指南](../../packages/business/bpm-designer/docs/工作流设计器使用指南.md)、[办理指南](../../packages/business/bpm-runtime-ui/docs/工作流执行界面使用指南.md)、[管理页面说明](../../packages/business/oak-base-admin/docs/workflow-pages.md)及[菜单复制说明](../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/help-content/system-user-manual.md)。
