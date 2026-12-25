# @vben/common-ui

所有子项目必须遵循 [模块开发规范](docs/MODULE-DEVELOPMENT-STANDARD.md) 和 [开发规范总索引](docs/00-开发规范总索引.md)，统一执行 Git、OpenSpec 和 AI Agent 工作流程。按[接入手册](docs/manual/downstream.md)配置根入口和检查工具。

## 模块开发与设计资料

[项目设计和开发参考资料](docs/project-reference/INDEX.md) 提供发布方的设计、需求及规则背景，不构成下游强制约束。

个人中心组件响应式布局与接入方式见 [组件指南](docs/profile-component.md)。

## Tippy 提示尺寸

应用安装 `initTippy(app)` 后，指令和组件沿用默认 21.875rem 宽度上限、1rem 箭头与 0.625rem 弹出距离。可通过组件选项覆盖 maxWidth、offset 或关闭 arrow。保留组件样式入口和 arrow.css，避免将三角形边宽当作固定线宽。切换字号后分别从上下左右触发提示，确认尖端对齐且不遮挡触发元素。仅向允许 HTML 的提示传递可信内容。

单色与多色渐变选择：[使用手册](docs/color-picker.md)、[设计](docs/color-picker-design.md)、[实现](docs/color-picker-implementation.md)。
