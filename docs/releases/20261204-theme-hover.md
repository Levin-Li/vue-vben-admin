# 主题悬停与深色模式前端包发布记录

本批交付侧栏宽度、菜单和表格悬停配色、深色模式背景、颜色选择器与租户菜单悬停对齐修复；未纳入在途报表变更。

发布版本：`@vben-core/foundation`、`@vben-core/ui` 6.0.6；`@vben/runtime`、`@vben/common-ui`、`@vben/layouts` 6.0.13；`@levin/admin-framework`、`@levin/bpm-designer`、`@levin/bpm-runtime-ui` 6.0.47；`@levin/oak-base-admin` 6.0.60。

隔离工作树通过 107 项定向测试、CRUD 布局检查、静态字段契约、构建、tarball 文档与依赖检查、独立消费者门禁。发布中磁盘空间不足导致后续上传中断；确认两个失败版本不存在后，使用同一批已校验 tarball 按依赖顺序恢复，9 个包均发布成功。

未发布后端 Maven 构件；在途报表相关后端变更未纳入本批。表格整行悬停和租户菜单调整箭头尚缺对应数据的完整浏览器实景验证。
