# 系统主题恢复提示修复发布记录

服务端偏好带有 `@type` 序列化元数据时，恢复主题后参数已还原却仍显示“自定义”。本批在主题快照中排除该元数据，保留其他主题配置。

发布版本：`@vben-core/foundation`、`@vben-core/ui` 6.0.7；`@vben/runtime`、`@vben/common-ui` 6.0.14；`@vben/layouts` 6.0.15；`@levin/admin-framework`、`@levin/bpm-designer`、`@levin/bpm-runtime-ui` 6.0.51；`@levin/oak-base-admin` 6.0.64。

隔离工作树中主题及偏好测试 50 项、CRUD 布局、静态字段契约、包构建与 tarball 文档和依赖校验及独立消费者门禁通过。正式平台复现异常，隔离浏览器使用相同元数据形态验证修复；正式平台部署后的复验尚未执行。

本批没有发布后端 Maven 构件，报表在途改动未纳入。
