# 统一权限入口

在已经完成管理框架登录初始化的 Vue 组件 setup 中，从 `@levin/admin-framework` 导入 `usePermission`。普通 CRUD 已接入原有操作、字段组与字段值规则，业务页不需要重复扫描授权表达式。

```ts
import { usePermission } from '@levin/admin-framework';

const permission = usePermission();
const operation = 'com.levin.oak.base:系统数据-用户::查询列表';
const canList = permission.can(operation);
const canShowName = await permission.canReadField(operation, 'loginName');
const list = await permission.forOperation(operation, {
  method: 'GET',
  path: '/com.levin.oak.base/V1/api/User/list',
});
const showPhone = list.canReadField('telephone');
```

1. `can(operation)` 同步判断已登录用户的操作权限，空操作拒绝。`hasRole(code)` 按当前用户信息里的角色编码精确匹配，不把显示名称当作编码。该值仅用于界面显示。仍可用 `hasPermission`、`hasAllPermissions` 或原有 `useRbacAccess()` 处理旧配置。
2. `canReadField(operation, path, target?)`、`canWriteField(operation, path, target?)` 分别检查响应和输入，返回 Promise。需要多个字段时使用 `await permission.forOperation(operation, target)` 后同步判断，避免在模板里直接使用 Promise。相同操作存在多个接口时提供 HTTP 方法与实际路径。目标不符、策略不唯一、授权世代变化会抛错，应停止当前操作并重新读取。
3. 新入口要求在对应方向有明确的字段路径，支持模型名、JSON 名和嵌套路径。未登录、未就绪、没有操作许可、字段未声明或旧句柄失效均不授予字段。原有 CRUD 的扩展显示字段仍使用其既有映射和兼容规则。
4. `await permission.getAllowedValues(operation, path, formValues, requireCompleteContext, target)` 返回可选编码集合。没有字段值限制时为 undefined，没有可选项或字段不可写时为空集合。编辑时传入当前表单及 true 校验完整上下文。受控字段值许可缺失或契约不一致会抛错，不可放宽为全部可选。使用已准备的句柄时可调用 `list.getAllowedValues(path, formValues, true)`，实际应使用对应新增或编辑操作的句柄。
5. 静态字段分片继续在本地按需加载。授权变化、退出或换号后重新准备句柄，可使用已有的 `subscribeDataAttrPolicyInvalidation` 在页面重新初始化时刷新。前端判断不能替代服务端鉴权和 DAO 的操作范围校验。
6. 最小验证为使用只具备列表授权的员工确认查询字段可见且写操作不可用，撤权后旧句柄返回拒绝。恢复权限并重新准备句柄后字段可见。
