# 主题与收藏前端包发布记录

本批交付非经典主题布局标准、菜单展示样式独立设置、收藏项布局与操作、CRUD 间距以及动态菜单别名兼容修复。报表中心在途改动未纳入本批。

发布器按依赖闭包构建并发布以下版本：

- `@vben-core/foundation`、`@vben-core/ui`：`6.0.5`。
- `@vben/runtime`、`@vben/common-ui`、`@vben/layouts`：`6.0.12`。
- `@levin/admin-framework`、`@levin/bpm-designer`、`@levin/bpm-runtime-ui`：`6.0.45`。
- `@levin/oak-base-admin`：`6.0.58`。

发布器使用隔离前后端源码工作树执行；静态字段契约检查、各包构建、真实 tarball 的文档及依赖校验、独立消费者门禁和 npm 上传均通过。主题、收藏与路由定向测试 58 项及 CRUD 布局检查通过。前端静态字段契约同步了已提交后端本人信息响应中的 `canAccessAllOrg` 字段，不改变后端授权逻辑。

本批未发布后端 Maven 构件，未执行数据库迁移或部署。
