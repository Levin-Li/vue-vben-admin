# 2026-12-23 登录页与头像菜单发布

管理端 6.1.0 从上批 fe399c40 计算变更，包含 e48163bc 和本次登录页调整。五个候选包全部发布至 Nexus，未部署站点。

1. @vben/layouts 6.1.3 更新 header.vue 和 user-dropdown.vue，提供搜索显示控制和个人中心后的插槽。
2. @levin/admin-framework 6.1.13 更新 auth.vue、basic.vue、interface-scale-control.vue、user-dropdown-menu-service.ts 和界面缩放指南。登录页移除调色板和布局切换，保留语言和明暗模式。缩放移至头像菜单，搜索默认只对平台用户显示。
3. @levin/oak-base-admin 6.1.15 更新 module-common.ts、接口索引和帮助清单，文档中心菜单限平台超管，直接访问规则不变。
4. @levin/bpm-designer 和 @levin/bpm-runtime-ui 均为 6.1.13，仅同步精确依赖和版本元数据，未改变流程功能。
5. 上传前核对实际压缩包的源码、构建入口、随包文档和内部依赖版本，独立安装与生产构建通过。应用测试夹具不单独发布。49 项单元测试通过。登录页在 1440 和 390 像素宽下通过工具栏验证，本地后端未运行，未覆盖租户自定义配置。

## 本批压缩包 SHA-256

```text
76e2e437ba23ab6c80b08fd6f91efde3722c0cb6154d861b3c338f9bc1a984ad  levin-admin-framework-6.1.13.tgz
c5edae2993efd99a237eef4713751c65d811cdc82b87e36867a1e79b8df816e5  levin-bpm-designer-6.1.13.tgz
5fce5339b15446c0c757b6edca48e1adcd10005523931e362506c365f9abf2f9  levin-bpm-runtime-ui-6.1.13.tgz
11adf7da17590ca455b694134f477b8132dd0d1c2afcf764cf6ff8becc8ec053  levin-oak-base-admin-6.1.15.tgz
e47603db07f7912c49870170352f45389704b223e9773ba0c4878dafcb204b26  vben-layouts-6.1.3.tgz
```
