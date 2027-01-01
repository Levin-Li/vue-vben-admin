# 2027-01-01 报表、动态模型与公共界面发布

1. 6.1.0 配套分支从 `c500263ca` 比较至 `fe1e41148`，按需发布 5 个补丁包。包含报表与模型审核版本、图表和宽窄屏显示、取色器、菜单及管理框架改动。布局与业务包使用新的取色接口，要求 `@vben/common-ui` 至少为 6.1.5，范围限定在 6.1 系列。升级应用需同步更新锁文件。
2. 版本、前端规则及真实归档检查通过。独立项目安装本批归档并构建管理框架主入口、布局入口和业务包入口成功。标准发布命令完成上传，未部署应用。
3. 发布期间的两组测试分别通过 23 项和 3 项。租户与组织字段扫描 520 项，漏配 0 项，144 项标记为人工核对。页面扫描列出 71 项待核查，OpenAPI 的 1320 个操作中 14 个未生成，方法扫描另列 7 项待核查。这些扫描结果不代表全量人工验收。
4. 管理框架打包生成的 AGENTS.md 未单列源码中的助手设计摘要。完整设计文档仍在包中，源仓库保留该摘要。
5. 模拟线程入口改为无扩展名，应用、预览与独立构建共用 [reportWorker 配置](../../packages/business/oak-base-admin/docs/report-center-development.md#vite-接入)，仅排除浏览器不可用的 NodeFS。模拟器与发布门禁另有 24 项测试通过。
6. 下列路径以包根为基准，按 npm pack dry-run 清单和实际上传归档核对。普通文件核对内容，package.json 核对版本及发布态依赖，测试文件不计入清单。

## @vben-core/ui 6.1.6

归档共 2669 个文件，核对 4 个变更路径。SHA-256 为 `1dd4bc3335c445ad4b6b8af156793c4a97b15053013fc2e3218998da9b2c8e29`。

- `package-version.mjs`
- `package.json`
- `src/vendor/menu/components/menu.vue`
- `src/vendor/menu/menu.vue`

## @vben/common-ui 6.1.5

归档共 1794 个文件，核对 9 个变更路径。SHA-256 为 `2c6887c590f025fb0eabf46e9b8017d32a6183c46f71237883b92713c482c061`。

- `docs/color-picker-design.md`
- `docs/color-picker-implementation.md`
- `docs/color-picker.md`
- `package-version.mjs`
- `package.json`
- `src/components/color-picker/builtin-theme.vue`
- `src/components/color-picker/color-panel.vue`
- `src/components/color-picker/color-picker.vue`
- `src/components/color-picker/gradient-picker.vue`

## @vben/layouts 6.1.9

归档共 1940 个文件，核对 8 个变更路径。SHA-256 为 `6936e356d8f35fbbb596cc8bb477de81f554d994486f4b3c80cbe7994c3062b1`。

- `docs/sidebar-interactions.md`
- `package-version.mjs`
- `package.json`
- `src/basic/layout.vue`
- `src/basic/menu/menu.vue`
- `src/basic/menu/use-mixed-menu.ts`
- `src/basic/menu/use-navigation.ts`
- `src/widgets/preferences/blocks/theme/background-groups.vue`

## @levin/admin-framework 6.1.37

归档共 4399 个文件，核对 43 个变更路径。SHA-256 为 `4093b929d1a2f347e7ee21b169bf0899ada3b7be9b0d31f0dc02dcf690f8d5e6`。

- `AGENTS.md`
- `docs/ai-agent-interaction-design.md`
- `docs/ai-agent-interaction-implementation.md`
- `docs/ai-agent.md`
- `docs/components/user-org-selector.md`
- `docs/crud-layout.md`
- `docs/crud-sort-settings.md`
- `docs/crud-tab-cache.md`
- `docs/url-acl-default-crypto-paths.md`
- `package-version.mjs`
- `package.json`
- `src/framework-commons/agent-operation-policy.ts`
- `src/framework-commons/app/adapter/component/index.ts`
- `src/framework-commons/app/ai-agent/agent-panel.vue`
- `src/framework-commons/app/ai-agent/capability-index.ts`
- `src/framework-commons/app/ai-agent/connector-download.ts`
- `src/framework-commons/app/ai-agent/crud/page-state.ts`
- `src/framework-commons/app/ai-agent/document-lookup.ts`
- `src/framework-commons/app/ai-agent/interface-fallback.ts`
- `src/framework-commons/app/ai-agent/internal-reply.ts`
- `src/framework-commons/app/ai-agent/operation-tools.ts`
- `src/framework-commons/app/ai-agent/page.ts`
- `src/framework-commons/app/ai-agent/rendered-widget.ts`
- `src/framework-commons/app/ai-agent/route-entries.ts`
- `src/framework-commons/app/ai-agent/runtime-directory.ts`
- `src/framework-commons/app/ai-agent/sdk-runner.ts`
- `src/framework-commons/app/ai-agent/task-diagnostics.ts`
- `src/framework-commons/app/ai-agent/tool-protocol.ts`
- `src/framework-commons/app/api/core/menu-route.ts`
- `src/framework-commons/app/api/url-acl-crypto.ts`
- `src/framework-commons/app/layouts/basic.vue`
- `src/framework-commons/shared/created-row-version.ts`
- `src/framework-commons/shared/crud-action-strip.ts`
- `src/framework-commons/shared/crud-column-list.vue`
- `src/framework-commons/shared/crud-data-attr-access.ts`
- `src/framework-commons/shared/date-range-shortcuts.ts`
- `src/framework-commons/shared/dynamic-crud-page.vue`
- `src/framework-commons/shared/enum-option-presentation.ts`
- `src/framework-commons/shared/page-document.ts`
- `src/framework-commons/shared/query-date-range.vue`
- `src/framework-commons/shared/rendered-cell.ts`
- `src/framework-commons/shared/types.ts`
- `src/framework-commons/shared/user-org-selector.vue`

## @levin/oak-base-admin 6.1.29

归档共 6820 个文件，核对 192 个变更路径。SHA-256 为 `fd1838b00e7c5438ea77dacffeaf028365f6b8713726603d6a2c44ae47efdc71`。

- `AGENTS.md`
- `README.md`
- `docs/data-model.md`
- `docs/modules/client-app-user.md`
- `docs/modules/domain-data-dynamic-model-dev.md`
- `docs/modules/domain-data-dynamic-model-user.md`
- `docs/modules/report-definition-user.md`
- `docs/pages/com_levin_oak_base/client-app/第三方应用API接入指南.md`
- `docs/report-center-design.md`
- `docs/report-center-development.md`
- `docs/report-center-implementation.md`
- `docs/report-center.md`
- `package-version.mjs`
- `package.json`
- `scripts/report-worker.d.mts`
- `scripts/report-worker.mjs`
- `src/modules/com_levin_oak_base/agent-report-directory.ts`
- `src/modules/com_levin_oak_base/agent-report-operations.ts`
- `src/modules/com_levin_oak_base/agent-report-schema.json`
- `src/modules/com_levin_oak_base/api/agent-api-candidates.json`
- `src/modules/com_levin_oak_base/api/data-attr-contract.json`
- `src/modules/com_levin_oak_base/api/data-attr-controllers.json`
- `src/modules/com_levin_oak_base/api/data-attr-shards/a3fbd6c7eb7eae22359a.json`
- `src/modules/com_levin_oak_base/api/data-attr-shards/c0f2c53d48383bca1bf3.json`
- `src/modules/com_levin_oak_base/api/data-attr-shards/f779abaaf655781f51c6.json`
- `src/modules/com_levin_oak_base/api/data-attr-types.json`
- `src/modules/com_levin_oak_base/api/data-model-service.ts`
- `src/modules/com_levin_oak_base/api/generated-data-attr-shards.ts`
- `src/modules/com_levin_oak_base/api/report-data-attr-contract.json`
- `src/modules/com_levin_oak_base/api/report-data-attr-controllers.json`
- `src/modules/com_levin_oak_base/api/report-data-attr-types.json`
- `src/modules/com_levin_oak_base/api/report-definition-management-service.ts`
- `src/modules/com_levin_oak_base/api/report-preview-service.ts`
- `src/modules/com_levin_oak_base/api/report-shared-dataset-service.ts`
- `src/modules/com_levin_oak_base/api/swagger-tools/DataModelService.json`
- `src/modules/com_levin_oak_base/api/swagger-tools/ReportDefinitionService.json`
- `src/modules/com_levin_oak_base/generated-menu-permissions.json`
- `src/modules/com_levin_oak_base/generated-menu-review.json`
- `src/modules/com_levin_oak_base/generated-operation-triggers.json`
- `src/modules/com_levin_oak_base/help-content/guide-client-app-user.md`
- `src/modules/com_levin_oak_base/help-content/guide-domain-data-dynamic-model-dev.md`
- `src/modules/com_levin_oak_base/help-content/guide-domain-data-dynamic-model-user.md`
- `src/modules/com_levin_oak_base/help-content/guide-report-definition-user.md`
- `src/modules/com_levin_oak_base/help-content/manifest.json`
- `src/modules/com_levin_oak_base/help-content/sections.json`
- `src/modules/com_levin_oak_base/views/client-app/access-params.ts`
- `src/modules/com_levin_oak_base/views/client-app/config.ts`
- `src/modules/com_levin_oak_base/views/client-app/index.vue`
- `src/modules/com_levin_oak_base/views/data-model-record/condition-tree.ts`
- `src/modules/com_levin_oak_base/views/data-model-record/index.vue`
- `src/modules/com_levin_oak_base/views/data-model-record/model-query-runner.vue`
- `src/modules/com_levin_oak_base/views/data-model-record/record-import.ts`
- `src/modules/com_levin_oak_base/views/data-model-record/standard-crud-adapter.ts`
- `src/modules/com_levin_oak_base/views/design-versions/design-version-dialogs.vue`
- `src/modules/com_levin_oak_base/views/design-versions/index.ts`
- `src/modules/com_levin_oak_base/views/design-versions/version-time.ts`
- `src/modules/com_levin_oak_base/views/domain-data-dynamic-model/build-guide.vue`
- `src/modules/com_levin_oak_base/views/domain-data-dynamic-model/definition-crud-adapter.ts`
- `src/modules/com_levin_oak_base/views/domain-data-dynamic-model/index.vue`
- `src/modules/com_levin_oak_base/views/domain-data-dynamic-model/model-query-editor.vue`
- `src/modules/com_levin_oak_base/views/domain-data-dynamic-model/model-snapshot.vue`
- `src/modules/com_levin_oak_base/views/domain-data-dynamic-model/model-versions.ts`
- `src/modules/com_levin_oak_base/views/domain-data-dynamic-model/operations-manager.vue`
- `src/modules/com_levin_oak_base/views/domain-data-dynamic-model/page-preview.vue`
- `src/modules/com_levin_oak_base/views/domain-data-dynamic-model/query-output.vue`
- `src/modules/com_levin_oak_base/views/domain-data-dynamic-model/standard-query-editor.vue`
- `src/modules/com_levin_oak_base/views/menu/fixed-query-editor.vue`
- `src/modules/com_levin_oak_base/views/query-config/output-position.vue`
- `src/modules/com_levin_oak_base/views/query-config/query-sort.vue`
- `src/modules/com_levin_oak_base/views/report-center/ReportBackgroundControl.vue`
- `src/modules/com_levin_oak_base/views/report-center/database-logos/clickhouse.ico`
- `src/modules/com_levin_oak_base/views/report-center/database-logos/dameng.png`
- `src/modules/com_levin_oak_base/views/report-center/database-logos/h2.png`
- `src/modules/com_levin_oak_base/views/report-center/database-logos/kingbase.ico`
- `src/modules/com_levin_oak_base/views/report-center/database-logos/mariadb.png`
- `src/modules/com_levin_oak_base/views/report-center/database-logos/microsoftsqlserver.svg`
- `src/modules/com_levin_oak_base/views/report-center/database-logos/mysql.png`
- `src/modules/com_levin_oak_base/views/report-center/database-logos/oracle.ico`
- `src/modules/com_levin_oak_base/views/report-center/database-logos/postgresql.png`
- `src/modules/com_levin_oak_base/views/report-center/index.vue`
- `src/modules/com_levin_oak_base/views/report-center/legacy-management.vue`
- `src/modules/com_levin_oak_base/views/report-center/quick-chart.ts`
- `src/modules/com_levin_oak_base/views/report-center/quick-edit.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-activation-button.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-activation.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-chart-data.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-chart-spacing-control.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-comparison.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-condition-tree-editor.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-condition-tree-node.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-condition-tree.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-crud-adapter.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-crud-config.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-dashboard-editor.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-database-icon.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-dataset-catalog.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-decoration-editor.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-design-branch.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-design-editor.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-design-preview-card.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-design.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-external-catalog.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-external-dataset-picker.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-external-relation-editor.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-filter-manager.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-font-scale.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-format-editor.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-formats.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-formula.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-having-editor.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-layout.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-list-return.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-logic-editor.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-object-picker.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-operators.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-pivot-axes.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-print-editor.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-projection-editor.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-projection.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-query-boolean.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-query-case.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-query-dataset.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-query-expression.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-query-validation.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-query-value-picker.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-query-value.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-result-rules.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-save-simulation.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-scope-conditions.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-simulation-engine.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-simulation.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-simulation.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-simulation.worker.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-source-kind.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-source-label.ts`
- `src/modules/com_levin_oak_base/views/report-center/report-version-dialogs.vue`
- `src/modules/com_levin_oak_base/views/report-center/report-visual-settings.vue`
- `src/modules/com_levin_oak_base/views/report-center/template-create.vue`
- `src/modules/com_levin_oak_base/views/report-center/use-report-editor-session.ts`
- `src/modules/com_levin_oak_base/views/report-data-source/crud-config.ts`
- `src/modules/com_levin_oak_base/views/report-data-source/database-type-field.vue`
- `src/modules/com_levin_oak_base/views/report-data-source/index.vue`
- `src/modules/com_levin_oak_base/views/report-data-source/quick-create.vue`
- `src/modules/com_levin_oak_base/views/report-designer/index.vue`
- `src/modules/com_levin_oak_base/views/report-designer/preview-frame.vue`
- `src/modules/com_levin_oak_base/views/report-designer/quick-chart-panel.vue`
- `src/modules/com_levin_oak_base/views/report-designer/saved-canvas-card.vue`
- `src/modules/com_levin_oak_base/views/report-designer/saved-canvas.ts`
- `src/modules/com_levin_oak_base/views/report-designer/shared-dataset-copy.ts`
- `src/modules/com_levin_oak_base/views/report-designer/shared-dataset-options.vue`
- `src/modules/com_levin_oak_base/views/report-shared-dataset/index.vue`
- `src/modules/com_levin_oak_base/views/report-view/index.vue`
- `src/modules/com_levin_oak_base/views/report-view/printing/print-color.ts`
- `src/modules/com_levin_oak_base/views/report-view/printing/print-columns.vue`
- `src/modules/com_levin_oak_base/views/report-view/printing/print-data.ts`
- `src/modules/com_levin_oak_base/views/report-view/printing/print-layout.ts`
- `src/modules/com_levin_oak_base/views/report-view/printing/print-metric.ts`
- `src/modules/com_levin_oak_base/views/report-view/printing/print-panel.vue`
- `src/modules/com_levin_oak_base/views/report-view/printing/print-svg.ts`
- `src/modules/com_levin_oak_base/views/report-view/printing/print-types.ts`
- `src/modules/com_levin_oak_base/views/report-view/report-background.ts`
- `src/modules/com_levin_oak_base/views/report-view/report-chart-geometry.ts`
- `src/modules/com_levin_oak_base/views/report-view/report-chart-option.ts`
- `src/modules/com_levin_oak_base/views/report-view/report-chart-validation.ts`
- `src/modules/com_levin_oak_base/views/report-view/report-chart.vue`
- `src/modules/com_levin_oak_base/views/report-view/report-column-settings.ts`
- `src/modules/com_levin_oak_base/views/report-view/report-dashboard-toolbar.vue`
- `src/modules/com_levin_oak_base/views/report-view/report-dashboard.ts`
- `src/modules/com_levin_oak_base/views/report-view/report-date-range.vue`
- `src/modules/com_levin_oak_base/views/report-view/report-decoration.vue`
- `src/modules/com_levin_oak_base/views/report-view/report-dimension-selector.vue`
- `src/modules/com_levin_oak_base/views/report-view/report-errors.ts`
- `src/modules/com_levin_oak_base/views/report-view/report-extended-chart.ts`
- `src/modules/com_levin_oak_base/views/report-view/report-layout-branch.vue`
- `src/modules/com_levin_oak_base/views/report-view/report-number-format.ts`
- `src/modules/com_levin_oak_base/views/report-view/report-pivot-table.vue`
- `src/modules/com_levin_oak_base/views/report-view/report-presets.ts`
- `src/modules/com_levin_oak_base/views/report-view/report-presets.vue`
- `src/modules/com_levin_oak_base/views/report-view/report-runtime-card.vue`
- `src/modules/com_levin_oak_base/views/report-view/report-runtime-view.vue`
- `src/modules/com_levin_oak_base/views/report-view/report-runtime.ts`
- `src/modules/com_levin_oak_base/views/report-view/visuals/build.ts`
- `src/modules/com_levin_oak_base/views/report-view/visuals/china-geo.ts`
- `src/modules/com_levin_oak_base/views/report-view/visuals/geography.ts`
- `src/modules/com_levin_oak_base/views/report-view/visuals/metric-reading.ts`
- `src/modules/com_levin_oak_base/views/report-view/visuals/metric.vue`
- `src/modules/com_levin_oak_base/views/report-view/visuals/motion.ts`
- `src/modules/com_levin_oak_base/views/report-view/visuals/options.ts`
- `src/modules/com_levin_oak_base/views/report-view/visuals/single-group.vue`
- `src/modules/com_levin_oak_base/views/report-view/visuals/theme-context.ts`
- `src/modules/com_levin_oak_base/views/report-view/visuals/theme.ts`
- `src/modules/com_levin_oak_base/views/report-view/visuals/visual.vue`
