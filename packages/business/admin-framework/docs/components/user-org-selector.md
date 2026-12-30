# UserOrgSelector 用户与组织选择器

## 组织多选时独立勾选父级和子级

标准 CRUD 的组织树查询字段可设置 `type: 'org-tree-select', multiple: true, orgCheckStrictly: true`。直接使用组件时指定 `:selectable-types="['org']"`、`multiple`、`:max-select-count="0"` 和 `org-check-strictly`。选父级只返回父级，追加子级后两项同时保留，取消父级不会删除子级。清空返回空数组。仅在纯组织多选生效，默认仍按原有父子联动方式选择。该设置不改变候选权限、租户隔离或后端组织范围。

`UserOrgSelector` 是 `@levin/admin-framework` 提供的树形业务选择器，用于在授权组织树中选择组织、用户或两者。它适合表单字段、查询条件、权限范围和业务范围选择。

它不是“全局当前组织”状态管理器：组件只加载和输出选择结果，不会持久化选择、广播跨页面事件、修改登录权限，或自动为其它页面请求追加 `orgId`。框架顶部全局选择器在组件外统一维护共享状态，业务代码可直接使用[全局选中状态](../global-user-org-context.md)。

## 安装后的阅读路径

本文件作为发布包静态资料分发。安装后可直接查看：

```text
node_modules/@levin/admin-framework/docs/components/user-org-selector.md
```

组件运行时和类型请始终从包根入口导入，不要从 `src` 或框架内部路径导入：

```ts
import {
  UserOrgSelector,
  type UserOrgSelectorRecord,
} from '@levin/admin-framework';
```

## 默认数据与交互

组件首次展开时默认请求当前登录用户有权限访问的组织树，调用 `rbacService.fetchAuthorizedOrgTree()`，接口语义为 `/rbac/authorizedOrgList`，默认携带 `assembleTree=true`。设置 `loadOnInitialValue` 后，已有选择值会触发一次预加载以完成名称回显。

- 默认一次性加载授权组织树（`orgLoadMode="all"`）。
- 允许选择用户时，用户不会预加载；用户展开某个组织后才加载该组织下的用户。
- 默认用户加载器调用 `/User/list`，请求包含 `orgId`、`loadOrg=true`、`enable=true`、`pageIndex=1` 和 `pageSize=500`；可通过参数替换。
- 树内的组织与用户使用不同的内部键，调用方只需使用组件输出的 ID 或记录，不应依赖内部键格式。
- 已加载的组织和用户支持名称、拼音及拼音首字母搜索。公共 CRUD 用户字段还会在已授权组织内按名称远程搜索未展开的用户；远程搜索不支持拼音。自定义用户加载器不自动启用远程搜索，独立组件可通过 `userSearchApi` 显式提供受限搜索。

## 基础示例

### 只选择一个组织

```vue
<script setup lang="ts">
import { ref } from 'vue';

import {
  UserOrgSelector,
  type UserOrgSelectorRecord,
} from '@levin/admin-framework';

const currentOrganization = ref<UserOrgSelectorRecord | null>(null);
</script>

<template>
  <UserOrgSelector
    v-model="currentOrganization"
    :max-select-count="1"
    :selectable-types="['org']"
    placeholder="请选择组织"
    value-mode="record"
  />
</template>
```

### 选择组织或用户，并保留完整记录

```vue
<script setup lang="ts">
import { ref } from 'vue';

import {
  UserOrgSelector,
  type UserOrgSelectorRecord,
} from '@levin/admin-framework';

const selectedRecords = ref<UserOrgSelectorRecord[]>([]);
const selectedValue = ref<UserOrgSelectorRecord | null>(null);
const oakBaseApiModule = '/com.levin.oak.base/V1/api';
</script>

<template>
  <UserOrgSelector
    v-model="selectedValue"
    v-model:selected-records="selectedRecords"
    :org-types="['Department']"
    :user-types="['Internal']"
    :selectable-types="['org', 'user']"
    :user-api-module-base="oakBaseApiModule"
    value-mode="record"
  />
</template>
```

## 选择、模型和事件

### 选择模式

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `selectableTypes` | `['org', 'user']` | 候选节点类型；传 `['org']` 时仅输出组织，也可选择用户或租户节点。 |
| `multiple` | `false` | 是否多选；多选时启用树形勾选。 |
| `maxSelectCount` | `0` | 最大选择数；`0` 不限制，`1` 强制单选，其他正数超限时提示。 |
| `allowClear` | `true` | 是否允许清空。 |
| `disabled` | `false` | 是否禁用组件。 |
| `placeholder` | `请选择用户或组织` | 空值提示文案。 |
| `showSearch` | `true` | 是否支持按节点标题搜索。 |
| `loadOnInitialValue` | `false` | 已有 ID 时提前加载当前组织树完成名称回显；默认仍在首次展开时加载。 |
| `inline` | `false` | 在手机抽屉等受限空间内直接展示搜索框和可滚动候选树，不打开第二层浮动下拉。候选权限、懒加载与选中事件与默认模式相同。 |
| `actionOnly` | `false` | 与 `inline` 一起使用时关闭树自身的选中和勾选，改由 `org-action` 节点插槽提供操作；普通选择器行为不变。 |
| `autoExpandOrgIds` | `[]` | 已配置组织 ID 列表；树加载后自动展开这些组织的祖先路径，列表更新时继续展开新增路径，不替调用方保存选择。 |

`org-action` 是内嵌树的组织节点操作插槽，参数 `node` 含当前组织的 `id`、`name` 等记录字段。适合在树节点上放置由业务方管理的状态控件；组件仍负责授权组织树、搜索与层级展示，业务方必须独立保存操作结果并由服务端校验权限。

调用方可让外层容器统一滚动；`actionOnly` 模式的节点操作会靠右对齐。

`maxSelectCount=1` 会优先于 `multiple=true`，按单选处理。`onlyLeafNode` 与 `onlyNotLeafNode` 不能同时开启。

### v-model 和记录类型

| 参数 / 事件 | 说明 |
| --- | --- |
| `modelValue` / `v-model` | 选中值。输出形态由 `valueMode` 决定。 |
| `valueMode` | 默认 `'id'`，单选输出 `string \| undefined`，多选输出 `string[]`；设为 `'record'` 时单选输出记录或 `null`，多选输出记录数组。 |
| `selectedRecords` / `v-model:selected-records` | 始终输出完整选中记录数组，适合回显和读取名称、类型、归属组织。 |
| `resolveRecords` | 当 `v-model` 只持有尚未加载到当前树的 ID 时，异步解析对应记录，用于补全名称和回显。 |
| `change` | 选择变化时触发，参数依次为单个记录或记录数组（单选无值时为 `null`）以及本次 `v-model` 值。 |

记录类型如下：

```ts
interface UserOrgSelectorRecord {
  id: string;
  kind: 'org' | 'user';
  name: string;
  type?: string;
  raw?: Record<string, any>;
  orgId?: string; // 用户所属组织 ID
  orgName?: string; // 用户所属组织名称
}
```

如果已有 ID 但节点尚未加载到当前树中，可通过 `selectedRecords` 预置记录；也可提供 `resolveRecords(ids)` 异步解析记录，组件会将解析结果放到“当前选择”分组中回显。

## 组织范围、类型和层级

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `orgTypes` | `[]` | 可选择组织、以及可加载用户的组织类型白名单；空数组不限制。 |
| `userTypes` | `[]` | 用户类型白名单；默认用户请求会传为 `inType`，组件还会二次过滤。 |
| `rootOrgIdList` | `[]` | 限定授权组织树根节点；空数组使用默认授权根。 |
| `onlyLeafNode` | `false` | 仅叶子组织可选，树形路径仍可展示。 |
| `onlyNotLeafNode` | `false` | 仅非叶子组织可选，树形路径仍可展示。 |
| `orgCategories` | `[]` | 组织类别字典编码，限制组织选择和人员来源。 |
| `userCategories` | `[]` | 账号类别枚举名，应用于人员展开和搜索。 |
| `compressUnmatchedNodes` | `true` | 设置面板“压缩层级”开关的初始值。 |
| `showMatchHint` | `false` | 悬停输入框显示生效条件。剪空时提示不受此参数限制。 |
| `onlyShowTypeMatchNode` | 已废弃 | 保留旧参数声明，传入 `false` 也不能关闭剪枝。 |
| `maxLoadDeep` | `0` | 最大组织加载深度；`0` 不限制，根组织按第 1 层计算。 |

### 按条件选取组织或人员

使用配套的授权接口。标准 CRUD 的 `org-tree-select` 与 `user-tree-select` 字段以及独立组件均可直接传入下列条件。下例只限制人员来源组织，用户类型及账号类别不限。

```vue
<UserOrgSelector
  v-model="userId"
  :selectable-types="['user']"
  :org-types="['ChannelPartner']"
  :org-categories="['Distributor']"
  show-match-hint
/>
```

组织请求（含指定租户）和用户请求（含展开、搜索）分别传递本对象的 `inType` 与 `inCategory`。同字段多值用“或”，不同字段同时满足。固定与动态条件求交集，无交集时不放宽查询。只在授权范围内显示候选。指定租户的人员接口仍只返回 ID 和名称。改动租户或条件会刷新已打开的候选并丢弃旧请求结果。

指定组织条件后，前后端均从叶子向上递归剪掉无匹配的分支。后端保留有效路径的全部层级。未查明的懒加载分支在确认前保留。非匹配上级只能展开，不可选择或加载本级人员。仅选用户且限定用户条件时，展开后确认没有候选和有效后代的组织也会移除。

打开面板，在顶部切换“压缩层级”。例如华东、销售部、上海组之下只有甲分销商匹配，开启后保留华东和甲分销商，悬停华东可见“华东 → 销售部 → 上海组”。每个连续非匹配的单路区间保留首节点，遇到匹配节点、有效分叉、共享引用、租户边界或未知分支即停止。关闭后检查完整有效路径，无效叶子不会恢复。开关只作用于当前组件，重开沿用，搜索、选择和展开路径保留，无需重新查询。

剪空时首行显示“无匹配的数据”，次行直接显示“匹配条件：组织类型 = 渠道伙伴；组织类别 = 分销商”等实际条件，无需悬停；长条件自然换行。无匹配、无搜索结果、加载中或加载失败时隐藏压缩层级开关及工具栏。组织类型、账号类别用枚举，组织类别、用户类型用数据字典。无法取得标签时回退原始编码。加载中、加载失败和无搜索结果有独立提示。验证时可在两种模式下分别测试有匹配和无匹配的组织，再检查返回的 ID 一致。

## 组织和用户加载

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `orgLoadMode` | `'all'` | `'all'` 一次性加载树，`'lazy'` 在展开节点时加载子组织。 |
| `orgLoadApi` | — | 自定义组织树加载器，优先于兼容参数 `loadOrgTree`。 |
| `loadOrgTree` | — | `orgLoadApi` 的兼容旧名称。 |
| `userLoadApi` | — | 自定义用户加载器，优先于兼容参数 `loadUsers`。 |
| `loadUsers` | — | `userLoadApi` 的兼容旧名称。 |
| `userApiModuleBase` | `''` | 默认 `/User/list` 请求的模块 API 前缀。 |
| `userListPath` | `'/User/list'` | 默认用户列表路径。 |
| `userPageSize` | `500` | 默认加载某组织下用户的数量。 |

自定义组织加载器会接收当前选择规则；懒加载时额外获得父组织上下文：

```ts
const orgLoadApi = async ({
  depth,
  maxLoadDeep,
  selectableTypes,
  onlyLeafNode,
  onlyNotLeafNode,
  orgLoadMode,
  orgTypes,
  orgCategories,
  parentOrg,
  parentOrgId,
  rootOrgIdList,
}) => {
  // 返回组织记录数组或树形组织记录数组
};
```

自定义用户加载器接收当前展开组织和用户类型：

```ts
const userLoadApi = async ({ org, orgId, userTypes, userCategories }) => {
  const result = await userService.list({
    enable: true,
    inType: userTypes.length > 0 ? userTypes : undefined,
    inCategory: userCategories?.length ? userCategories : undefined,
    loadOrg: true,
    orgId,
    pageIndex: 1,
    pageSize: 500,
  });

  return result.items || [];
};
```

懒加载不要求后端提供子节点数量。未加载过的组织会保留展开入口；尝试加载完成后，组件根据实际返回的组织子节点和用户节点判断是否仍是叶子节点。

## 顶部全局选择器接入

框架已提供“全局组织与用户选择器”，由运行时读取同名配置编码并维护共享选中记录。业务页面应复用既有状态，导入、空值处理、监听和解除订阅见[全局选中状态使用说明](../global-user-org-context.md)。

独立 `UserOrgSelector` 仍只负责自身选择；单独放置组件不会自动接入全局状态。框架顶部选择器会按其既有规则通过请求 Header 传递组织和用户上下文，具体边界见上述说明。

## 公共 CRUD 组织字段

公共 CRUD 将 `type: 'org-tree-select'` 字段接入本组件，固定使用 `selectableTypes=['org']`、`valueMode='id'`。单选字段只写入组织 ID，多选字段写入 ID 数组；字段被禁用时不得通过选择器修改。查询、新增和编辑中若已有 ID，使用 `loadOnInitialValue` 完成名称回显，未匹配 ID 保留原值。

公共 CRUD 用户字段默认只加载启用用户；业务可显式设置 `userEnable: false` 查询停用用户。多个已有用户 ID 的回显按每批最多 100 个 ID。

字段未声明候选来源时读取当前授权组织树；显式 `loadOptions` 或固定 `options` 则覆盖默认来源。这里选择的是业务字段值，不会改变顶部全局组织上下文；提交时仍由后端校验组织范围和权限。

## 公共 CRUD 用户字段

公共 CRUD 用户字段配置 `type: 'user-tree-select'`，查询和表单只允许选择用户，默认单选并提交用户 ID；业务明确需要多选时配置 `multiple: true`。组织节点用于浏览，不作为用户字段的选中值。配置 `apiModuleBase` 指向用户接口所属模块，例如 `/com.levin.oak.base/V1/api`；默认用户请求及已有 ID 的名称回显均使用该前缀。

租户用户默认按展开的授权组织逐页请求 `/User/list` 的可用用户，默认只查询启用用户。可通过 `userEnable` 显式筛选。若业务有更窄的用户候选范围，配置 `userLoadApi`，按传入的组织加载该范围内的用户，并配置 `userResolveRecords` 安全解析已有 ID。自定义加载器负责完整分页与授权范围，不能把只返回第一页的通用选项加载器直接用作白名单。服务端仍须校验最终提交的用户和组织范围。

平台用户在查询区选择租户时，会清除旧组织和用户条件，使用所选租户的授权目录及人员候选。平台用户操作声明了 `tenantId` 的 CRUD 表单时，组织和用户字段依照所选租户加载，未选租户时不可选择；切换租户会清除组织、用户及声明 `tenantDependent: true` 的关联字段，并使旧候选请求失效。授权组织使用 `authorizedOrgListByTenant`；用户候选使用受控 `User/selectorCandidates` 接口，服务端校验资源权限、租户、授权组织、领域和密级，输出仅含用户 ID 与名称；用户回显也使用目标租户授权组织范围。需要按租户获取自定义候选的字段提供 `tenantLoadOptions(tenantId, keyword)`，组织候选须包含 `tenantId`；普通关联候选加载器须自行核验租户归属与授权。

普通下拉字段配置 `tenantDependent: true` 和 `allowWithoutTenant: true` 后，未选择租户时使用 `loadOptions(keyword)`，已选时使用 `tenantLoadOptions(tenantId, keyword)`。两个加载器都应遵循当前用户的数据权限。以租户站点的完整域名为例，切换租户应清空旧值，重新打开下拉时只列出新租户的域名。清空租户后请求应省略 `tenantId`。

查询面板由页面按真实列表查询对象声明租户与组织字段。平台用户选定查询租户后，组织树只列该租户内已授权的组织；切换租户会清除旧组织条件，未选租户时沿用当前授权组织候选。`orgIdList` 等多选查询字段须与接口真实参数类型一致；前端候选过滤不能替代服务端对最终查询组织范围的校验。查询状态与新增、编辑表单状态相互独立。

搜索只覆盖已展开并加载的组织用户，不支持跨组织远程搜索。需要跨组织远程搜索的业务应保留专门实现，直到选择器提供相应能力。

## 维护说明

本文件是组件发布文档的唯一详细入口。修改组件公开参数、默认值、事件、记录结构或加载/过滤语义时，必须同步更新本文件、相关测试以及综合使用手册中的入口说明，并在发布前确认本文件进入 npm tarball。

归属管理选择器在已确定目标租户时，也对租户用户使用受组织范围约束的 `User/selectorCandidates`。服务端要求目标租户与当前租户一致，并仅返回已授权组织内的用户 ID 与名称；最终提交仍由业务服务重新读取并校验人员所属组织。

租户节点使用地标图标，与公司的楼宇图标区分；该图标同时用于下拉树和内嵌树。

### 组织归属清空

标准 CRUD 页面需要在实体实现 `OrganizedObject` 时显式配置 `organizedObject: true`。编辑时仅当本人信息中的 `canAccessAllOrg` 为 `true`、组织字段有权且实际参与提交，框架将 `orgId` 加入 `forceUpdateFields`，清空值提交为 `null`。新增、未声明和权限信息缺失时不自动加入；后端仍独立验证管理员、租户及组织范围。权限变更后应刷新本人信息再操作。可用有权限和无权限账号分别编辑并检查更新请求验证。

下拉候选树在下方可用高度（扣除屏幕边距和输入框间距后）至少为 360px 时优先向下展开，否则选择上下空间较大的一侧，并限制弹层大小以尽量与视口四边保持 60px 距离；内容过长时可滚动，输入框仍可搜索。视口过小或输入框本身靠近边缘时，可能无法同时满足全部边距。
