# 专用业务列表复用标准 CRUD 布局

`CrudLayout` 用于确实需要专用交互、无法直接使用标准 `CrudPage` 的页面。标准列表优先使用 `CrudPage`；真实游标分页也已支持，见 [游标列表接入指南](crud-cursor-pagination.md)。流程实例列表直接接入 `CrudPage`。

```vue
<script setup lang="ts">
import CrudLayout from '@levin/admin-framework/framework-commons/shared/crud-layout.vue';
import { Button, Form, Input, Table } from 'ant-design-vue';
</script>

<template>
  <CrudLayout form-id="business-query" form-name="业务查询">
    <template #query>
      <Form.Item label="名称"><Input class="w-full" /></Form.Item>
    </template>
    <template #query-actions><Button type="primary">查询</Button></template>
    <template #toolbar><Button>刷新</Button></template>
    <Table :columns="columns" :data-source="rows" />
  </CrudLayout>
</template>
```

`formId` 和 `formName` 必须稳定且在页面内唯一。字段由页面通过 `Form.Item` 显式提供。查询区的横向标签按内容占宽，字段间距为 16px，并按自身容器宽度使用 1 至 7 列等宽网格；查询按钮在同一网格中靠右排列。标准 CRUD 与本组件共享主题分区和表头样式。

插槽包括 `query`、`query-actions`、`notice`（查询区简短说明）、`toolbar`、默认列表内容和 `footer`（页面自己的分页）。仅使用 `query` 时不会渲染空白列表面板。组件不内置外围页面留白，不生成字段，不读取或保存页面展示设置；已由页面配置控制的布局继续由宿主负责。

组件不查询数据、不判断权限、不生成新增/删除等操作，也不改变分页方式。页面须自行完成 API 授权、手动查询、重置不请求、范围切换清理、异步响应隔离以及原有错误提示。示例仅展示结构，按钮和表格参数必须接入真实业务逻辑。

最小验证：在宽/窄容器下检查查询换行及表头间距；执行查询、重置、分页和范围切换，核对实际请求及权限；卸载页面时观察器会释放。

## 页面专用表单接入展示设置

与 `DynamicCrudPage` 同级的业务弹窗可通过组件引用调用 `registerExternalFormElements`，按 `formId`、`formName`、`view`、字段 `key`、`label` 和实际接口字段 `fieldKeys` 声明字段；设置 `isolateDisplay: true` 后，同一视图中不同 `formId` 的同名字段分别保存。页面实例更换或重新挂载后需要重新登记。未启用该属性的既有表单继续使用原有字段键。

页面可用 `getExternalFormDisplayField(view, formId, key)` 读取字段设置，用 `getExternalFormDisplayGroup(view, groupKey)` 读取引用的分组；宿主负责按设置实现标题、顺序、可见性、角色、表达式和提交行为。登记与读取只负责展示配置，宿主仍须为实际新增、编辑、详情接口分别加载属性权限，在读取和提交前重验授权与范围，不能用隐藏控件代替服务端校验。最小验证包括同名字段隔离、上传回显、权限撤销及未授权字段不提交。

## 耗时操作的防重与进度条

标准 CRUD 的自定义行、工具栏和批量按钮共用请求状态。明确声明 AJAX 且结果为提示或刷新、以及直接返回 Toast 的操作默认启用。自定义 handler 未声明操作类型时，用 `loading: true` 为单按钮启用，或以非空字符串指定互斥组。显式 `false` 关闭。打开编辑、详情、结果弹窗和跳转等操作不接入。

```ts
// 保留各自原有的 permission、visible 和 handler。
const actions = [
  { ...checkAction, loading: 'domain-request' },
  { ...renewAction, loading: 'domain-request', beforeRequest: confirmRenew },
];
```

同一页面内按表和记录主键隔离行操作，工具栏及批量操作分别隔离。使用稳定的 recordKey 和操作 displayKey。beforeRequest 异步返回 false 时取消，确认期间同组防重，确认后触发项显示循环进度条。handler 必须返回真实请求的 Promise，成功或失败后恢复，后续列表刷新不延长锁定。此机制只约束当前页面，服务端仍须校验权限、归属与幂等性。

验证时让第一行请求保持等待，检查同组按钮禁用、其他行可点击，取消确认或模拟失败后应可重试。

## 公共 CRUD 列表加载

使用 `CrudPage` 且已获列表查询权限的页面自动启用，无需配置。打开列表时保留真实表头，超过 150 毫秒显示按表头列宽排列的骨架和主题色四点动画。已有结果时，查询、翻页、排序、刷新和保存后重新读取列表均保留原结果，加轻遮罩。快速响应跳过动画，动画结束淡出 150 毫秒。专用 `CrudLayout` 自行提供的表格不受影响。

请求期间旧行和批量操作不可用。普通错误短暂提示，旧结果仅供查看，点击工具栏刷新重试，成功后恢复操作。切换账号、租户或权限时清除原范围缓存。无查询权限时不请求数据。游标分页沿用原有查询和重置规则。

验收时在浏览器中将列表请求延迟一秒，首次打开再点击刷新，检查骨架仅在首次出现。切换主题、全屏和缩放后，动画与提示应仍在可视表体中间，固定列下半部不应露出可点击的操作。

首屏等待布局时，如果异步配置更新触发字段权限重载，列表会等新策略就绪后再校验查询条件。请求发出后若策略变化，列表丢弃旧响应，当前查询最多自动重试一次。连续失效时清空结果，待配置稳定后可点击刷新。策略加载失败时仍禁止使用未授权字段。

## 公共 CRUD 查询标题与下拉

使用标准动态 CRUD 的列表在查询区默认隐藏字段标题。输入框通过提示识别条件，下拉首项显示“全部开票状态”等文案。在有查询权限的开票申请页选择“草稿”并查询，再选“全部开票状态”并查询，第二次请求应省略该状态条件。多选时选择全部会清空已有选择。重置恢复初始条件。固定筛选与权限始终有效，加载失败时“全部”仍只表示未限定该字段。

如需显示标题，在页面展示设置的查询页关闭“默认不展示标题”（`query.defaultHideFieldTitle: false`），或将单字段 `titleVisibility` 设为 `visible`。专用布局插槽自行提供字段名与清空交互。新增、编辑和详情不使用查询的全部选项。
