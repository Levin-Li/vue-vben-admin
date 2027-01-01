# 2027-01-02 管理端公共控件与报表数据集发布

1. 从 6.1.0 的 c25a17636 比较，仅发布本批公共前端框架与基础管理模块。其他包按需更新。先刷新后端 6.1.0-SNAPSHOT，再更新下方两个前端包及应用锁文件。未部署应用，未执行数据库迁移。
2. 公共包修正空下拉宽度、缩放和嵌套弹窗。报表管理移除指标模板创建入口。设计器支持日期时间与日期比较、选择范围端点决定条件是否生效、未关联图表暂存与按图表提示。见[报表中心使用指南](../../packages/business/oak-base-admin/docs/report-center.md#先保存图表再补数据)。
3. 123 个测试文件 1136 项通过，Node 演示模型 6 项通过，报表类型、rem、标准页面和布局检查通过。框架全量类型检查仍报告与原分支一致的 209 条诊断。独立安装使用本次打包产物，包内导出、路由、内部版本、文档和发布归档均经过检查。管理框架打包同步生成的 AGENTS.md 未单列源码中的助手设计摘要，源仓库保留该摘要。
4. 下列路径均以对应包根为基准，逐项核对变更内容及归档。package.json 另按发布态核对名称、版本和内部依赖协议。扫描提示不等于全部人工验收。

## @levin/admin-framework 6.1.38

共 4399 个文件，SHA-256 为 `84845703b38976ed75552fbdffced2caa6fb50d5cb24e21eb9636f251dea130d`。

- `docs/crud-local-search.md`
- `package-version.mjs`
- `src/framework-commons/app/styles/form-control-presentation.css`
- `src/framework-commons/shared/__tests__/form-control-presentation.test.ts`
- `src/framework-commons/shared/form-control-presentation.ts`

## @levin/oak-base-admin 6.1.31

共 7322 个文件，SHA-256 为 `74366a60630ad354f279b35114018ab9aabc7953ae8a9a141f67c70642457d7d`。

- `docs/report-center-design.md`
- `docs/report-center-development.md`
- `docs/report-center-implementation.md`
- `docs/report-center.md`
- `package-version.mjs`
- `src/modules/com_levin_oak_base/__tests__/report-center-route.test.ts`
- `src/modules/com_levin_oak_base/agent-report-operations.ts`
- `src/modules/com_levin_oak_base/agent-report-schema.json`
- `src/modules/com_levin_oak_base/help-content/manifest.json`
- `src/modules/com_levin_oak_base/views/report-center/__tests__/report-activation.test.ts`
- `src/modules/com_levin_oak_base/views/report-center/__tests__/report-design.test.ts`
- `src/modules/com_levin_oak_base/views/report-center/__tests__/report-management.test.ts`
- `src/modules/com_levin_oak_base/views/report-center/__tests__/report-query-boolean.test.ts`
- `src/modules/com_levin_oak_base/views/report-center/__tests__/report-simulation.test.ts`
- `src/modules/com_levin_oak_base/views/report-center/index.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-activation-button.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-activation.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-date-comparison.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-design-preview-card.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-design.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-query-boolean.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-query-expression.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-simulation.ts`
- `src/modules/com_levin_oak_base/views/report-designer/index.vue`
- `src/modules/com_levin_oak_base/views/report-view/report-runtime-card.vue`
- `src/modules/com_levin_oak_base/views/report-view/report-runtime.ts`
