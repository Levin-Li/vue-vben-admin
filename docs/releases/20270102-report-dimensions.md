# 2027-01-02 报表设计与维度切换发布

1. 从 6.1.0 的 038946513 比较至 499ada5c8。候选与实际发布均只有 @levin/oak-base-admin 6.1.32。先刷新后端 6.1.0-SNAPSHOT，再更新管理端依赖和锁文件。未执行环境部署或数据库迁移。
2. 设计器简化图表入口和大屏幕轮播，支持未关联图表示例、标题旁编辑数据集、页面变量和生效条件计数、字段自动匹配。预览和展示时通过标题标签切换统计维度，点击数据点筛选。预统计明细表仅改变显示列。见[报表中心使用指南](../../packages/business/oak-base-admin/docs/report-center.md#图表自动匹配与点击筛选)。
3. 88 个文件的 900 项报表测试及预览类型检查通过。试打包核对 37 个变更路径。发布器校验实际归档中的包名、版本、内部依赖、路由、导出和文档，通过独立安装与消费构建后上传。核对归档与源文件一致，package.json 单独按发布协议检查。未连接正式业务环境。

## @levin/oak-base-admin 6.1.32

共 7343 个文件，SHA-256 为 `cc737f0ef726d24e06c2296f44908bbfa3fbded514735ce1456b271cf4773f10`。

内部依赖声明包括 `@levin/admin-framework 6.1.38`、`@vben-core/ui 6.1.6`、`@vben/common-ui 6.1.5`、`@vben/runtime 6.1.4`、`@levin/bpm-designer ~6.1.13`、`@levin/bpm-runtime-ui ~6.1.14`、`@vben/tsconfig 5.6.0`。

## 已核对的变更文件

- `docs/report-center-development.md`
- `docs/report-center.md`
- `package-version.mjs`
- `package.json`
- `src/modules/com_levin_oak_base/api/report-definition-management-service.ts`
- `src/modules/com_levin_oak_base/help-content/manifest.json`
- `src/modules/com_levin_oak_base/views/report-center/__tests__/report-activation.test.ts`
- `src/modules/com_levin_oak_base/views/report-center/__tests__/report-auto-fields.test.ts`
- `src/modules/com_levin_oak_base/views/report-center/__tests__/report-design-editor.test.ts`
- `src/modules/com_levin_oak_base/views/report-center/__tests__/report-design-preview-card.test.ts`
- `src/modules/com_levin_oak_base/views/report-center/__tests__/report-filter-bindings.test.ts`
- `src/modules/com_levin_oak_base/views/report-center/__tests__/report-projection-editor.test.ts`
- `src/modules/com_levin_oak_base/views/report-center/chart-catalog.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-activation-button.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-chart-gallery.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-dashboard-editor.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-dataset-link.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-dataset-link.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-design-branch.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-design-editor.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-design-preview-card.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-display-fields.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-filter-manager.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-projection-editor.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-projection.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-query-dataset.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-visual-settings.vue`
- `src/modules/com_levin_oak_base/views/report-center/use-report-editor-session.ts`
- `src/modules/com_levin_oak_base/views/report-designer/__tests__/saved-canvas.test.ts`
- `src/modules/com_levin_oak_base/views/report-designer/saved-canvas-card.vue`
- `src/modules/com_levin_oak_base/views/report-view/__tests__/report-dashboard.test.ts`
- `src/modules/com_levin_oak_base/views/report-view/__tests__/report-presets.test.ts`
- `src/modules/com_levin_oak_base/views/report-view/__tests__/report-runtime-view.test.ts`
- `src/modules/com_levin_oak_base/views/report-view/__tests__/report-runtime.test.ts`
- `src/modules/com_levin_oak_base/views/report-view/report-dashboard.ts`
- `src/modules/com_levin_oak_base/views/report-view/report-dimension-pills.vue`
- `src/modules/com_levin_oak_base/views/report-view/report-dimension-selection.ts`
- `src/modules/com_levin_oak_base/views/report-view/report-presets.ts`
- `src/modules/com_levin_oak_base/views/report-view/report-runtime-card.vue`
- `src/modules/com_levin_oak_base/views/report-view/report-runtime.ts`
