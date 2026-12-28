# 新页面另存实现与接入

## 模块和配置

`page-display-settings-drawer-v2.vue` 在标题栏右侧提供入口，并把当前 REM 草稿传给 `page-display-save-as-dialog.vue`。弹窗只读取得当前菜单及上级，生成地址并调用菜单创建接口。`label` 使用页面名称，`name` 由 `toPathRouteName(path)` 生成；`displaySettings` 使用 `saveDisplayRem` 保存，不提交固定基础配置引用。

`menu-route.ts` 根据独立地址、业务 viewPath 和 displaySettings 生成页面菜单元数据。`dynamic-crud-page.vue` 调用 `page-display-runtime.ts`，使用实际页面编码和上下文经正常 UiSetting 解析器加载系统配置，再应用当前菜单覆盖；不存在匹配配置时仍应用页面覆盖。

## 接口与运行

宿主正常配置 `setAdminFrameworkRuntime` 的请求客户端，无需新增配置项。使用 `/Menu/retrieve` 读取菜单和上级、`/Menu/list` 检查重复路径、`/Menu/create` 创建，成功后请求 `/Menu/clearCache` 并完整导航，以重新装载菜单及路由。服务端授权和唯一性校验仍为最终依据。

## 验证和升级边界

组件回归覆盖名称与自动地址、自定义地址预览、重复及权限错误、保留草稿、防重复创建、创建成功后只重试打开。配置解析回归覆盖新地址及上下文、无匹配配置、页面明确值优先和未配置项使用基础值；页面入口和弹窗还应在宿主浏览器验收。

不需要数据库迁移，也不在页面加载时写回旧记录。已有菜单中的固定基础引用不再用于运行时配置加载；新页面按实际地址匹配。已有完整页面配置继续优先。使用步骤和错误提示见[用户手册](page-display-settings-user-guide.md#基础配置页面配置与另存为新页面)，决策见[设计说明](page-save-as-design.md)。
