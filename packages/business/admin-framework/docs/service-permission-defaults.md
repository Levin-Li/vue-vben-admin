# API 服务权限默认值

使用 `@levin/admin-framework` 的 `Service` 和 `ResAuthorize` 为前端 API 服务声明与后端一致的资源权限。`Service` 可配置 `domain` 和 `type`，方法注解未配置的字段分别使用服务上的默认值：

```ts
@Service({ domain: 'example', type: '供应伙伴' })
class PartnerService {
  @ResAuthorize({ action: '查询列表' })
  list() {}

  @ResAuthorize({ type: '财务资料', action: '查看' })
  financialDetails() {}
}
```

`list` 的资源权限为 `example:供应伙伴::查询列表`；`financialDetails` 的类型使用方法上的 `财务资料`。方法上的 `domain` 或 `type` 未配置、为 `undefined` 或为空字符串时，继承服务值；非空字符串覆盖服务值。方法类型以 `-` 结尾时仍按已有规则结合服务标题解析。

服务默认值只补全已声明资源字段的方法，不会单独为没有注解、空注解或仅角色约束的方法创建资源权限。`ignored` 和 `onlyRequireAuthenticated` 的按钮权限语义保持不变；仅登录方法如果还声明了资源字段，字段权限仍使用其操作标识。页面操作和字段权限使用同一解析逻辑。前端的显示控制不能代替后端鉴权，默认值必须与后端实际权限一致。

接入后可在测试中通过公开子路径 `@levin/admin-framework/framework-commons/shared/crud-permissions` 导入 `buildApiMethodPermissions`，检查完整表达式，并验证没有相应权限的用户无法使用受控操作；字段权限场景还应验证操作标识与后端字段契约匹配。配置错误会导致按钮不可用或字段策略匹配失败，应核对服务与方法声明，不应关闭后端校验。

## 与后端的空值处理

后端 `service-support 2.2.0-SNAPSHOT` 将空字符串当作未覆盖。仅含空格的字符串在后端属于覆盖：空白 `domain` 会使受保护接口的后端校验失败，前端也拒绝该配置；空白 `type` 会使用后端控制器标签作为类型，因此前端需把该标签配置在 `Service.title`，缺少标题时会报错而不猜测权限。配置 `Service.title` 时须与后端控制器实际 `@Tag.name` 一致。
