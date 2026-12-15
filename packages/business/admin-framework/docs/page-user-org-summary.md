# 页面组织和用户摘要

已确认的同租户普通账号可直接使用服务端当前租户，缓存仍按记录租户隔离。若本人资料未返回租户 ID，且业务服务保证普通租户账号只能读取本租户组织，可在页面调用 `providePageUserOrgSummaryCache({ tenantBoundOrganizations: true })`。此选项仅影响明确标记为租户用户的纯组织请求。平台用户、用户摘要及明确不同租户的请求仍使用原租户参数。未满足上述约束的页面保持默认调用。

标准 CRUD 的 `org-tree-select` 和 `user-tree-select` 字段在列表与详情自动显示名称，禁用时显示删除线；未获得授权摘要时显示当前已授权返回的原 ID。接口未返回不代表记录不存在，可能是当前范围无权访问。

非标准页面可在 Vue 组件 setup 中使用页面级缓存：

```ts
import { usePageUserOrgSummaryCache, formatUserOrgSummary } from '@levin/admin-framework/framework-commons/shared/page-user-org-summary';
const summaries = usePageUserOrgSummaryCache();
await summaries.load({ tenantId, orgIds: ['org-id'], userIds: ['user-id'] });
const org = summaries.get('org', 'org-id', tenantId);
const label = org ? formatUserOrgSummary(org) : 'org-id';
```

同一实例去重并分批请求，列表和详情应共用实例。用户、会话、字段权限和顶部租户、组织、用户或领域范围变化时自动清空；异步调用方应监听 `contextRevision`，在变化后重新调用 `load`。组件卸载时缓存释放，旧请求不能写回。接口错误由调用方处理并允许下次重试；成功响应未返回的 ID 在本页短时记录未命中，30 分钟后允许重试，权限或上下文变化时立即失效。缓存不扩大服务端授权，租户应取自受授权的当前记录，无法明确跨租户范围时不得猜测。验证时以同一组织或用户在列表和详情重复出现，检查名称、状态及网络请求复用，再切换权限范围检查旧结果不再显示。

## 设计与实现

缓存由页面实例持有，而不是跨页面共享；键包含租户、组织或用户类别及 ID。并发查询共享未完成的请求，每类目标每批最多 1000 个，通过 POST 请求体传输以避免 URL 长度限制。结果只保存服务端本次实际返回且 ID 属于请求目标的摘要；禁用名称使用删除线。用户及授权或顶部上下文变化时清空缓存并增加代次，过期响应不能写回。标准 CRUD 只对当前可见且已通过输出授权的列表和详情字段收集 ID，详情复用列表的摘要；为空的字段保持空值。

## 开发与验证

新页面应正确声明组织和用户字段类型；非标准页面以一个实例服务该页面的多个视图，避免重复创建缓存。调用 `load` 前先完成字段可见性和输出权限过滤；身份或上下文变化后按新的 `contextRevision` 重新收集已授权 ID。不要从其它页面复制缓存，不要将未返回目标视为已删除或暴露受限信息。涉及修改、禁用或切换状态的交互，可调用 `clear()` 后重新加载。

定向测试覆盖列表与详情复用、组织/用户类别和租户隔离、并发请求、分批、失败重试及清除后的迟到响应。完整业务页面仍需结合真实权限和登录环境验收。

## 列表、详情与导出

列表的首行显示名称（禁用时使用删除线），次行显示 ID；详情显示名称，禁用时使用删除线，悬停或键盘聚焦可在名称附近查看 ID。未返回摘要或请求失败时显示已授权的原 ID。导出时一个组织或用户字段拆为名称及 ID 两列，名称列不包含状态文字；先为导出范围中未缓存的 ID 补查，未返回摘要则名称列为空、ID 列保留原值。

表单不是组织或用户选择器时，可为字段显式配置 `userOrgSummary: 'org'` 或 `userOrgSummary: 'user'`，支持单个 ID 或 ID 数组，不改变表单输入方式。自定义父页面可调用 `providePageUserOrgSummaryCache()`，让子级标准 CRUD 共用相同实例。
