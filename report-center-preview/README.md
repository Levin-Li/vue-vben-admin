# 报表隔离预览

## 新版统一权限控件验收

启动现有 Vite 预览后访问 query-permissions.html。页面复用正式 ResourcePermissionDialog 和 ResourcePermissionTreeEditor，用虚构报表、两个数据集查询和一个属性组检查统一界面加载、选择、保存和再次打开。目录及角色为当前页面内替身，不访问业务授权 API；后端转授与范围以服务测试及隔离数据库记录为准。新版树和值组件说明见 [开发指南](../packages/business/oak-base-admin/docs/report-center-development.md#组件复用入口)。
