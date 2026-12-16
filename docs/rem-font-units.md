# REM 字号检查和保留清单

## 页面和组件

管理端设置见[界面缩放指南](../packages/business/admin-framework/docs/interface-scale.md)。[表单预览](../apps/bootstrap-app/public/complex-form-preview.html)和[权限树性能页](../apps/bootstrap-app/rbac-performance.html)独立运行，不读取管理端账户或个人偏好。两页共用[独立页面样式](../apps/bootstrap-app/public/standalone-rem.css)，默认浏览器字号 16px 时，按 1920×1080 基准和 75% 增长比例适配，无上限。直接打开表单文件时需一并保留同目录样式表。性能页通过 bootstrap-app 的 rbac-performance.vite.mts 启动。

[报表装饰编辑器](../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-center/report-decoration-editor.vue)新增文字和图标时不再写入固定大小。标题、文字和图标统一设置倍率。清空数值恢复默认倍率。详见[报表指南](../packages/business/oak-base-admin/docs/report-center.md)。[拖拽手柄](../packages/effects/common-ui/src/components/resize/resize.vue)为空元素，宽高由 stickSize 和父级缩放决定，已删除无效字号。

## 保留的 17 处像素写法

按管理前端源码位置计数，同一组件不同使用次数不重复统计。统计涵盖字号声明、像素拼接及 toFixedPx 的字号参数，不含根字号公式里的兜底值、注释、测试、构建产物、外部依赖和无单位数值。

| 位置 | 数量 | 原因 |
| --- | ---: | --- |
| [亮色](../packages/@core/foundation/src/vendor/design/design-tokens/default.css)和[暗色](../packages/@core/foundation/src/vendor/design/design-tokens/dark.css)的 --font-size-base | 2 | 根字号的初始基准，偏好以像素保存。 |
| [工作流固定坐标画布](../packages/business/bpm-designer/src/workflow-graph-canvas.vue)的 graph-surface、连线文字、节点状态、名称和连接手柄 | 5 | 与节点尺寸、SVG 路线及命中区域共享局部坐标，跟随画布缩放。单独放大文字会破坏对齐。 |
| [省略文字提示](../packages/effects/common-ui/src/components/ellipsis-text/ellipsis-text.vue)的 tooltipFontSize | 1 | 显式数值是调用方约定的像素，未指定时用 0.875rem。 |
| [流程树适配组件](../packages/business/bpm-designer/third-party/lowflow-design/src/views/flowDesign/nodes/TreeNode.vue)的 node-topline 和 node-name | 2 | 保留导入源码，宿主 PostCSS 已把 11px、14px 转换为 0.6875rem、0.875rem。直接使用源码的其他宿主也要启用对应转换。 |
| [上游参考源码](../packages/business/bpm-designer/third-party/lowflow-design/ORIGIN.md) | 7 | ApprovalPanel.vue 两处、Node.vue 和 Add.vue 各一处、el-segmented.scss 和 index.scss 各一处、SvgIcon/index.tsx 动态尺寸一处。未接入管理端，保留上游参考版本。 |

## 其他数值和检查边界

报表设计预览和运行标题从同一个倍率生成 REM。图表库的坐标轴、图例和饼图标签需要数字，按所在文档 0.75rem 换算，提示按 0.875rem 换算。独立预览窗口继承偏好参数，使用自己的视口。加载画面在接管主题前按默认规则显示。文档站沿用自身根字号。

原有迁移检查主要遍历 src 内的样式声明，未覆盖独立 HTML、加载模板和脚本设置的标题变量。只检查 CSS 的 font-size 属性也无法判断变量的来源。现在额外检查单行标题变量和内联赋值，用浏览器对照设计器、预览和运行卡片的计算值。

[Ant 主题](../packages/business/admin-framework/src/framework-commons/shared/ant-typography.ts)接收布局像素，已按实际根字号计算并应用正文下限。验证码 SVG 按独立画布坐标绘制。打印版图表按纸张和 SVG 坐标设置数字字号，不能直接传入 rem 字符串。打印实现只在配套版本线核对源码，未在本地工作区执行打印。这些无单位值不计入上表。

在管理前端根目录运行 `pnpm run check:rem`。除已有样式迁移检查外，[单行字号检查](../scripts/check-font-units.mjs)会报告 apps、packages、report-center-preview、internal、playground、docs 中的直接字号和常见字号变量、内联样式、常见动态拼接、数字 fontSize 和 Tailwind 字号。排除第三方目录、测试夹具及构建输出。跨行拼接、变量传播、运行时表达式和外部样式需要另行验证。通过检查不能证明每个页面的每段文字都随根字号变化。

[浏览器用例](../apps/bootstrap-app/tests/e2e/rem-fonts.spec.ts)覆盖七种视口、独立页面、提示、报表、拖拽手柄和流程组件。启动本地管理前端后，在 apps/bootstrap-app 设置 INTERFACE_SCALE_ORIGIN 指向本机服务，执行 `pnpm exec playwright test -c interface-scale.playwright.config.ts rem-fonts.spec.ts`。独立页面用原始 HTML，组件验证使用本地样例，不保存业务数据。


## 宽高、间距和控件

[报表尺寸计算](../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-center/report-size.ts)与[报表使用指南](../packages/business/oak-base-admin/docs/report-center.md)说明行数、上下限、预留和画布边界。[弹窗和表单](../packages/business/admin-framework/docs/interface-scale.md)区分内置设计尺寸与用户指定的像素值。[尺寸检查](../scripts/migrate-design-rem.mjs)补查业务源码中 Modal、Drawer、ReportChart 静态属性和 modalWidth 字面量。动态绑定、分支表达式及第三方内部默认值需要结合[浏览器用例](../apps/bootstrap-app/tests/e2e/rem-layout.spec.ts)核对。使用上述 Playwright 配置运行 rem-layout.spec.ts。

按原排查口径归入尺寸的 9 处保留值包括点选图的 300×220 默认图像尺寸（外层和卡片分别声明）、打印 SVG 临时测量区域的 3 个位置和尺寸值、滚动条测量的屏幕外偏移、文档标签指示线的厚度。图像坐标和指针需要一致，打印及测量不能依赖显示字号。点选卡片的外部留白已经独立改为 rem。线宽、阴影、响应断点和旧坐标画布继续遵循原规则。动态拼接中还有拖拽位置、截图裁剪、视口大小、已折算的表单宽度和尺寸提示，不能按字符串批量换算。
