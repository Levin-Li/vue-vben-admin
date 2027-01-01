# 单色与多色渐变选择器

## 安装与入口

使用项目配套版本的 `@vben/common-ui`，在已安装 AntD 样式、主题和语言配置的 Vue 3 应用中导入：

```ts
import {
  ColorPicker, GradientPicker, ColorPanel,
  colorGradientImage, gradientColorPositions,
  type GradientPreset,
} from '@vben/common-ui/color-picker';
```

同名组件也从 `@vben/common-ui` 包根导出。不得导入 `src` 或内部文件。偏好设置、报表和业务表单均可使用，组件不访问偏好管理器、接口或本地存储。

## 单色选择

```vue
<ColorPicker
  v-model="color"
  v-model:transparency="transparency"
  label="图表背景单色"
  @confirm="(color, transparency) => saveBackground(color, transparency)"
/>
```

`modelValue` 是 HEX 颜色，默认 `#ffffff`；`transparency` 是 0～100 的透明度，0 为不透明。`label` 是弹窗标题及入口可访问名称；`disabled` 禁用入口。`zIndex` 默认 1200，由外层弹窗宿主传入更高值；`showPreview=false` 可保留颜色输入值但不填充入口色块。点击色块打开原有内置色板、原生颜色和 HEX 编辑；透明度用滑块调整。只有确认才发出 `update:modelValue`、`update:transparency`、`confirm(color, transparency)`；取消不写入调用方。

## 多色渐变

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { GradientPicker, colorGradientImage, type GradientPreset } from '@vben/common-ui/color-picker';

const gradient = ref<GradientPreset>({
  name: '蓝紫',
  colors: [{ color: '#dbeafe', weight: 1 }, { color: '#ddd6fe', weight: 1 }],
  angle: 135,
  transparency: 10,
});
const gradients = ref<GradientPreset[]>([gradient.value]);
// 报表消费者可把确认结果存入自己的设计草稿；这里不自动上传或修改报表接口协议。
function choose(result: { value?: GradientPreset; presets: GradientPreset[] }) {
  gradients.value = result.presets;
  if (result.value) gradient.value = result.value;
}
</script>
<template>
  <GradientPicker :model-value="gradient" :presets="gradients" label="图表背景渐变" @confirm="choose" />
  <div :style="{ backgroundImage: colorGradientImage(gradient) }">预览</div>
</template>
```

`modelValue` 是当前渐变，`presets` 是可选择列表，默认空列表；`label`、`disabled`、`zIndex` 与单色相同。`previewValue` 仅控制入口预览，不自动登记到已有列表；可与当前 `modelValue` 分开。配置只含名称、颜色、占比、角度和透明度，没有租户、平台、归属或独立 ID。

`previewImage` 可传入主题自带的只读 CSS 渐变，`previewBaseColor` 提供底色；仅用于默认预览，不进入列表、确认结果或持久化。组件拒绝 URL、图片函数、变量及声明片段。普通业务优先使用结构化 `previewValue`。`prefix` 插槽位于编辑按钮前，可由宿主放置表示覆盖状态的 Checkbox；组件不决定互斥和保存语义。

弹窗统一使用 AntD Modal、Table、InputNumber、Slider 和 Button。左侧可选择、添加或删除已有渐变；卡片左上角小字显示“不透明”或“10%透明”，名称在左下角，方形绿色选中框在右下角；删除使用垃圾桶图标。右侧不再重复显示大预览。右侧支持添加、删除及拖动颜色，或用上移按钮调整顺序；颜色选择复用单色组件。颜色数为 2～32，每个占比为 1～1000 的正整数，默认 1。“恢复等分”将全部占比恢复为 1，不另列权重和百分比。实际比例为 `当前数值 / 全部数值之和`，例如 `1、2、1` 为 25%、50%、25%；用色带中心插值平滑过渡。角度只有 0～360 滑块与只读数字；0° 向上、90° 向右、180° 向下、270° 向左。整体透明度与每色透明度相乘。

确认发出 `update:modelValue`、`update:presets` 和 `confirm({value, presets})`，传递深复制结果；取消及关闭不触发这些事件。删除全部列表项后仍可确认空列表，此时 `value` 不存在、不更新当前颜色，调用方只保存列表删除结果。删除或修改列表不改变其他区域已选中的配置副本。

## 内嵌编辑

`<ColorPanel v-model="color" :is-dark="false" />` 可嵌入消费者自己的弹窗。它实时输出颜色，不提供事务或保存操作；如需取消语义，消费者传入独立草稿。`BuiltinColorPalette` 同时公开，原主题设置与单色面板复用这一份色板实现。

## 算法与安全边界

`colorGradientImage(gradient)` 返回经过验证的线性渐变 CSS，不执行任意样式文本。非法 HEX、非有限数值、非正占比、颜色数量越界返回空字符串；角度与透明度限制在有效区间。`gradientColorPositions(colors)` 返回按相对占比推导的色带中心位置。颜色配置仍应由后端按自己的接口契约验证，前端选择不能替代服务端权限。

## 最小验证

打开选择器添加第三种颜色，占比改为 `1、2、1`，拖动角度和透明度，检查即时预览及卡片透明度；取消后原值不变。重新打开并确认，只更新当前消费者。删除列表项后确认，检查其他背景副本不变。刷新是否保留取决于调用方保存流程；偏好设置沿用原上传设置，报表由报表设计草稿负责。切换到单色后应停止当前元素的渐变。


## 自定义模式与层级接入

两个选择器都提供 `prefix` 插槽，可在外框前方放入调用方受控的 AntD Checkbox。两个框共用一个模式值，例如 `theme / solid / gradient`；最多选一个，都不选表示主题默认。Checkbox 与编辑按钮互为兄弟节点，不把交互控件嵌在按钮中。名称和色块仍通过默认插槽及当前值显示。

偏好设置传入 12000 的选择层级，覆盖偏好抽屉及其粘性页签；渐变内部的颜色面板使用外层值加 1。组件以框架逻辑视口定位，支持根 zoom；独立应用无缩放时自动使用普通视口。

默认预览应只填入主题实际采用的那个模式框，且不勾选。主题单色用 ColorPicker 的颜色值；主题渐变用 GradientPicker 的 `previewValue`，不应因显示预览而写入覆盖配置。固定外框尺寸并预留默认标签位置，可以避免切换时抖动。

## 单色与渐变共用窗口

GradientPicker 的 allowSingle 可选，默认关闭。启用后可删除至一个颜色，角度、恢复等分和占比隐藏，保留透明度。添加第二个颜色时自动恢复这些控件。confirm 返回原始颜色列表，一个节点表示单色。调用方按需合并节点和整体透明度，组件不写业务存储。可在报表页面样式中打开背景颜色，增删第二个颜色验证。

启用单色时，有效透明度统一在外层调节。悬停入口查看数值，只有完全透明时标注透明。ColorPicker 的 hideTransparency 可隐藏透明度滑块，适用于只接受不透明颜色的主题设置。

向 ColorPicker 或 GradientPicker 传入响应式 systemColor（六位十六进制颜色）可启用“系统主题色”。回调返回 SYSTEM 标识，调用方保存标识并在渲染时按当前系统色解析。渐变节点也支持该标识。未传入 systemColor 时维持固定色选择。
