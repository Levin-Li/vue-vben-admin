# 列表美化显示使用与集成指南

## 入口与默认策略

在“页面展示设置 → 展示列表”中设置列表级“美化显示”：默认、关闭。选择左侧某个字段后，属性面板中可设置该字段的“美化显示”：默认、开启。配置入口及上传权限沿用原页面展示设置；没有配置权限的用户只能使用当前生效设置。

两级控件均使用与“截断/换行”一致的分段按钮式开关，以主题色突出当前选中项。

列表选择默认时，枚举、数据字典、布尔和固定选项显示标签；“名称”或以“名称”结尾的普通文本列显示圆形浅底首字标识及名称；其他普通字段保持原展示。字段选择默认时跟随上述策略，字段选择开启时优先于列表关闭，普通标量可显式使用标签。有限选项识别优先于名称后缀，只有两个值的枚举或字典仍显示标签。

列表配置示例：

```json
{
  "version": 1,
  "list": {
    "beautifyDisplay": "off",
    "headers": [
      { "key": "name", "beautifyDisplay": "on" },
      { "key": "status", "beautifyDisplay": "on" },
      { "key": "amount", "beautifyDisplay": "default" }
    ]
  }
}
```

上述设置仅开启名称与状态列。旧设置缺少新属性时均按默认处理。修改后先预览，再按当前权限上传；保存成功后重新加载，确认作用范围、配置与显示一致。修改某个页面不影响其他页面，也不改变查询、新增、编辑或详情。

## 预设、映射与文字

预设池的四种结构依次为空心、实心、空心带点、实心带点；十种颜色依次为晴蓝、湖蓝、薄荷、翠绿、草绿、明黄、蜜橙、珊瑚、樱粉、丁香，共 40 套预设。实心为柔和浅底，空心为细边框，圆点不替代文字。颜色随主题变量变化。

非布尔输入由去除首尾空白的纯文本列名、值类型和原始值组成，不使用选项显示文案或出现顺序。固定组合哈希映射到 40 套预设。同列同值跨刷新、分页和排序保持一致；不同输入可能碰撞，不保证每个选项都有独占颜色。名称使用完整名称参与映射，圆形标识仅取颜色索引，首字按可见字素截取。不要修改预设顺序或算法以“重新配色”。

布尔类型不参与哈希，统一使用浅底带点：真值固定绿色、假值固定中性，跨列和页面不变；保留“是/否”“启用/禁用”文案，空值不伪装成 false。加载状态、未知选项及空值沿用原有文本边界；美化不修改 API 值、导出、复制或格式化语义。颜色属于装饰，不表达成功、失败或等级高低。文件、图片、JSON、HTML、专用摘要、快捷开关、自定义插槽和脚本展示继续保留既有业务呈现与交互。

## 自定义列表集成

```bash
pnpm add @levin/admin-framework@~6.1.20 @levin/oak-base-admin@~6.1.20
```

公共列表升级管理框架后采用已保存配置和默认策略；自定义列表仍需接入以下组件。沿用页面展示设置接口，不新增数据库迁移，其他业务功能继续遵循配套后端契约。

公共列表已接入。自定义列表可从包公开入口导入同一个组件，不复制色板与算法。宿主应使用框架主题变量；来源字段须已授权，显示组件不负责扩大候选或读取权限。本能力自 `@levin/admin-framework@6.1.20` 提供。子项目安装该版本或兼容补丁版本后，从正式公开入口使用；基础业务模块的配套手册由 `@levin/oak-base-admin@6.1.20` 提供。底层最低依赖由发布包声明保证，现有锁文件需要一并更新。

```vue
<script setup lang="ts">
import { ListBeautifyCell } from '@levin/admin-framework';

const statusField = {
  key: 'status',
  label: '合作状态',
  options: [
    { value: 'active', label: '合作中' },
    { value: 'paused', label: '暂停' },
  ],
};
</script>

<template>
  <ListBeautifyCell title="客户名称" value="柠檬放映室" />
  <ListBeautifyCell title="合作状态" :field="statusField" value="active" column-type="enum" />
  <ListBeautifyCell
    title="客户名称"
    value="柠檬放映室"
    list-display="off"
    column-display="on"
  >
    <a href="/customer/detail">柠檬放映室</a>
  </ListBeautifyCell>
</template>
```

公共方法为 `getListBeautifyPreset(columnName, columnValue, columnType)`，三个参数分别是列名、原始列值、列类型；类型显式分为 `boolean`、`enum`、`dictionary`、`other`。布尔类型返回固定语义描述而不返回哈希索引；其他已启用标量按类型及色系返回稳定预设。第二参数也可传 `{value: 1, label: "支付成功"}`，适用于数字编码的枚举/字典；value 参与哈希，label 只用于状态色系。只有布尔及枚举/字典的状态标签带点；普通枚举、字典及 `other` 显式开启均不带点。状态显示文案任意位置包含失败/错误进入失败色系，包含成功且非否定表述进入成功色系，其余正常；失败/错误优先，并识别常见通过/完成/正常等正向词和异常/拒绝/超时等负向词及英文枚举。等待/草稿/关闭等正常，未完成/未成功/无错误等边界不误染；这是显示启发式，不影响业务、权限或动作。正常色池为 [0,1,2,9]，成功 [3,4]，失败 [5,6,7,8]，在各自池中稳定映射。名称首字仍使用十种装饰色。

组件接收 `title`、原始 `value`、可选 `columnType`、可选 `field/options`、`listDisplay`、`columnDisplay`、`loading` 和只读 `formatValue`。枚举和字典应传带来源声明的字段及已加载选项；异步候选加载时传 `loading`，不将加载文案当成选项哈希。多值默认显示前三项加剩余数量，完整内容沿用原有详情，原数组和导出不裁剪。默认插槽可保留原链接等内容，但调用方仍负责链接及操作权限。需要自行渲染时，使用公开 `resolveListBeautifyMode`、三参数 `getListBeautifyPreset`、`getListNameInitial`；布尔值按返回的 `booleanValue` 消费固定语义，不把缺省的 index 当作某个颜色。

## 子项目必要覆盖

公共方法是默认视觉规则。子项目确有品牌、业务语义或展示需要时，可以在自己的代码中封装或改写同样三个参数的方法，并从自定义列表、单元格 slot 或既有页面覆盖入口显式调用；未改写的部分继续调用默认实现。不要直接修改 `node_modules`、上游源码或只读模块导出，也不要把在线配置脚本当作算法注册机制。

默认 `ListBeautifyCell` 内部仍调用公共方法，不会自动查找子项目同名函数。需要改算法时，由子项目自己的单元格组件消费自定义描述并渲染；这属于已有列表/页面扩展，不表示存在全局替换或在线脚本覆盖 API。

```ts
import { getListBeautifyPreset } from '@levin/admin-framework';

export const getProjectListPreset: typeof getListBeautifyPreset = (
  columnName, columnValue, columnType,
) => {
  const defaults = getListBeautifyPreset(columnName, columnValue, columnType);
  // 示例：本项目已明确约定合作等级统一使用丁香实心标签。
  if (columnName === '合作等级' && columnType === 'enum') {
    return { ...defaults, colorIndex: 9, filled: true, dotted: false,
      styleIndex: 1, index: 37 };
  }
  return defaults;
};
```

覆盖须有本项目可追溯的业务理由与验证，不改变接口原始值、字段授权、流程动作或导出边界；保持主题适配、可读文字、空值与同值稳定性。单纯开关需求优先使用已有美化设置，不必重写算法。

## 最小验证

准备名称、两态枚举、字典、布尔和普通金额/备注列，检查默认仅前四类美化；总设置关闭后原展示保留，指定字段开启后仅该列美化。上传后重新加载验证回显；刷新、分页、排序后同列同值预设不变。切换主题和深浅模式，检查文字与浅底可辨、索引不变；空值、emoji 首字、数字与字符串值及导出沿用真实契约。
