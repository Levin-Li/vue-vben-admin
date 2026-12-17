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

## 新页面与分配入口

标准 CRUD 的通用权限已由组件处理。自定义页面在 setup 中调用一次 `usePermission()`。例如在用户列表中给用户分配角色，使用服务已声明的操作和真实 HTTP 目标。

```ts
const permission = usePermission();
const canAssign = () => permission.canCall(userService, 'assignRoles');

async function checkAssignment() {
  if (!canAssign()) return false;
  const source = await permission.forMethod(userService, 'list', {
    method: 'GET', path: userService.buildRequestPath('list'),
  });
  const target = await permission.forMethod(userService, 'assignRoles', {
    method: 'PUT', path: userService.buildRequestPath('assignRoles'),
  });
  return source.canReadField('roleList') && target.canWriteField('roleList');
}
```

1. 操作必须有明确方法授权元数据。缺失、仅登录和免鉴权声明不能充当分配许可。`canCall` 返回 false，`forMethod` 会拒绝。打开前与确认提交前都调用检查，失败时停止并提示重新加载。授权刷新后旧句柄不可继续使用。
2. 必须确认当前目标仍是打开时的记录。未返回原角色列表时禁止将其视为空列表。明确清空同样需要写权限。实际操作必须调用专用分配接口，继续由服务端核对操作者、目标、可转授范围和版本。
3. 新页面不直接使用旧权限入口。既有组件可以通过兼容层逐步迁移。对有字段限制的入口，单独调用 canCall 不能替代可读可写检查。

在已登录的组件中，可将 `usePermission().permissionContext` 作为 Vue watch 的来源，在权限变化时清空旧记录、取消待确认操作。此值只用于监听，不能用于鉴权或写入日志。账号、租户和组织变化仍要独立监听。切换授权后检查旧对话框和迟到的响应不能作用于新上下文。
