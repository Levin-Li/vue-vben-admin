# 2026-12-24 管理端与工作流配套发布

以 063ce9fe 为上次发布基线，源码至 46836ef8。通过项目标准入口 `pnpm run publish:packages -- --since=063ce9fe` 发布到 Nexus。8 个包通过制品检查，管理框架、设计器、运行时、基础业务的独立安装与生产构建通过，8 次上传均成功。未部署站点。

## 升级说明

建议同时更新下列版本与应用锁文件。布局依赖 runtime 6.1.3 的单页标签保留方法，管理框架使用 layouts 6.1.4 的页面模式，工作流运行时和基础业务要求管理框架至少 6.1.14，基础业务依赖工作流运行时至少 6.1.14。内部依赖使用同次版本的补丁兼容范围，foundation 仍为 6.1.1。首次切换补丁兼容声明，部分包仅更新依赖元数据。

后端使用配套 6.1.0-SNAPSHOT。存量数据库需先执行后端菜单页面文案迁移。验收时核对标签栏切换、组织机构、布尔查询、工作流列表及助手公有模型权限。组织机构和菜单文案手册可从基础业务包 README 打开。

## 发布清单

| 包 | 版本 | 本地上传包 SHA-256 |
| --- | --- | --- |
| @levin/admin-framework | 6.1.14 | `9502640df52567800a490e324345504a3f51053582e434ac823a09a70dec67bf` |
| @levin/bpm-designer | 6.1.14 | `6af3a019fde2e80a01167f03785375a4bd7bb034720cc8caff99314fc45217b3` |
| @levin/bpm-runtime-ui | 6.1.14 | `2fdeb35b22f04dbe15214312c6314591402ea052cd586e7d30cb67aaedfbe18f` |
| @levin/oak-base-admin | 6.1.16 | `8052183a4b82ac8c1eabfea8669d33cef16aff601d09d938b22f3a8493193cc0` |
| @vben-core/ui | 6.1.3 | `f76e1f95540b3d7a57c94bbdb923b695dc2dc86228e5a3a8078f1e9c9c0258b6` |
| @vben/common-ui | 6.1.3 | `9008f27aeeb6c9535d3b854761fb819309995093800c96a8def02a88a9d59866` |
| @vben/layouts | 6.1.4 | `1cd452bff2d8c08accccfdc636a25d5bff37fd268a2a56cae150f32cd23623c1` |
| @vben/runtime | 6.1.3 | `41d4a3dfb54637fe9fd280d140d09264975bcfb11125cc44f5cb76730ed4fcff` |
