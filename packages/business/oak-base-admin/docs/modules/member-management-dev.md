# 成员管理 · 开发与测试

入口 `./views/member-management/index.vue` 复用 UserService 和公共 CRUD，菜单路径为 `/clob/V1/UserSimple`，保留 MemberManagement 资源标识。成员列表沿用用户查询权限及服务端数据范围。

## 切换组织

从组织机构跳转后检查带入的组织筛选。连续选择两个有权组织，核对较早返回的列表或未关闭表单不会作用于另一个组织。以无用户查询权账号复查，不能因页面可见获得数据。

## 成员资料和授权

成员页面和组织行内新增复用同一字段配置。校验姓名和三个登录标识，验证编辑不会提交密码或角色。用户查询与单组织范围由 UserService 保留。普通资料经 create 和 update 提交，角色由 assignRoles 维护，数据范围经 retrieve 和 update，密码只经 resetPassword。旧链接仅在具备目标菜单授权时兼容。
