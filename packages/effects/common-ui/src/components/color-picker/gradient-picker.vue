<script setup lang="ts">
import type {
  GradientColor,
  GradientPreset,
} from '@vben-core/foundation/shared/color-gradient';
import { computed, ref } from 'vue';
import { TinyColor } from '@vben-core/foundation/shared/color';
import {
  Button,
  Checkbox,
  Input,
  InputNumber,
  Modal,
  Slider,
  Table,
  Tooltip,
} from 'ant-design-vue';
import { createIconifyIcon } from '@vben/runtime/icons';
import {
  colorGradientImage,
  safeGradientPreview,
} from '@vben-core/foundation/shared/color-gradient';
import ColorPicker from './color-picker.vue';

defineOptions({ inheritAttrs: false });
const TrashIcon = createIconifyIcon('lucide:trash-2');
const UpIcon = createIconifyIcon('lucide:arrow-up');
const GripIcon = createIconifyIcon('lucide:grip-vertical');

// 参数与返回值保持纯配置，业务页面负责保存及单色/渐变的互斥关系。
const props = withDefaults(
  defineProps<{
    /** 允许只保留一个颜色节点；默认仍要求至少两色。 */
    allowSingle?: boolean;
    modelValue?: GradientPreset;
    systemColor?: string;
    previewValue?: GradientPreset;
    previewImage?: string;
    previewBaseColor?: string;
    presets?: GradientPreset[];
    label?: string;
    disabled?: boolean;
    zIndex?: number;
  }>(),
  { presets: () => [], label: '选择渐变', disabled: false, zIndex: 1200 },
);
const emit = defineEmits<{
  'update:modelValue': [value: GradientPreset];
  'update:presets': [value: GradientPreset[]];
  confirm: [result: { value?: GradientPreset; presets: GradientPreset[] }];
}>();
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const create = (): GradientPreset => ({
  name: props.allowSingle ? '新配色' : '新渐变',
  colors: [
    { color: '#dbeafe', weight: 1 },
    { color: '#ddd6fe', weight: 1 },
    { color: '#fce7f3', weight: 1 },
  ],
  angle: 135,
  transparency: 0,
});
// 未选中的入口也可以显示主题或上次配置的预览，不自动登记到列表。
// 仅对预览副本解析主题色。单色绘制时复制端点，确认后仍保留原节点和动态标识。
function paint(value: GradientPreset) {
  const system = props.systemColor;
  const colors = system
    ? value.colors.map((stop) =>
        stop.color === 'SYSTEM' ? { ...stop, color: system } : stop,
      )
    : value.colors;
  if (props.allowSingle && colors?.length === 1) {
    const only = colors[0]!;
    return colorGradientImage({ ...value, angle: 0, colors: [only, only] });
  }
  return colorGradientImage({ ...value, colors });
}
// 单色只有一个透明度来源。只处理弹窗草稿，不能修改外部预设。
function effectiveTransparency(value: GradientPreset) {
  if (
    value.transparency === 100 ||
    (value.colors.length > 0 &&
      value.colors.every((stop) => stop.transparency === 100))
  )
    return 100;
  const inner =
    value.colors.length === 1 ? (value.colors[0]?.transparency ?? 0) : 0;
  const combined = 100 - ((100 - value.transparency) * (100 - inner)) / 100;
  // 不能将 99.9% 之类仍有可见色的值四舍五入成完全透明。
  return Math.min(99.99, Math.round(combined * 100) / 100);
}
function normalizeSingle(value: GradientPreset) {
  if (!props.allowSingle || value.colors.length !== 1) return;
  value.transparency = effectiveTransparency(value);
  delete value.colors[0]!.transparency;
}
function removeColor(value: GradientPreset, index: number) {
  if (value.colors.length <= (props.allowSingle ? 1 : 2)) return;
  value.colors.splice(index, 1);
  normalizeSingle(value);
}
function alphaLabel(value?: GradientPreset) {
  if (!value) return undefined;
  const percent = effectiveTransparency(value);
  return percent === 100
    ? '透明（100%）'
    : percent === 0
      ? '不透明（0%）'
      : '透明度 ' + percent + '%';
}
function cardLabel(value: GradientPreset) {
  const percent = effectiveTransparency(value);
  return percent === 100
    ? '透明'
    : percent === 0
      ? '不透明'
      : '透明度 ' + percent + '%';
}
const previewImage = computed(() => {
  const value = props.modelValue ?? props.previewValue;
  const checker = 'repeating-conic-gradient(#e5e7eb 0% 25%, white 0% 50%)';
  const material = !props.modelValue
    ? safeGradientPreview(props.previewImage)
    : undefined;
  if (material) {
    const baseColor =
      props.previewBaseColor === 'SYSTEM'
        ? props.systemColor
        : props.previewBaseColor;
    const parsed = new TinyColor(baseColor || '#ffffff');
    const base = parsed.isValid ? parsed.toRgbString() : '#ffffff';
    return `${material}, linear-gradient(${base}, ${base})`;
  }
  const image = value ? paint(value) : '';
  return value ? (image ? `${image}, ${checker}` : checker) : undefined;
});
const previewBackgroundSize = computed(() =>
  !props.modelValue && safeGradientPreview(props.previewImage)
    ? 'auto'
    : 'auto, .5rem .5rem',
);
const isOpen = ref(false);
const drafts = ref<GradientPreset[]>([]);
const selected = ref(0);
const dragged = ref<number>();
const current = computed(() => drafts.value[selected.value]);
const solid = computed(
  () => props.allowSingle && current.value?.colors.length === 1,
);
// 公共渐变函数会校验解析后的节点并在无效时返回空字符串。
const valid = computed(() => !!current.value && !!paint(current.value));
const columns = [
  { title: '颜色', key: 'color' },
  { title: '占比', key: 'weight', width: 82 },
  { title: '', key: 'actions', width: 60 },
];

// 每次打开都重新复制，左侧卡片直接呈现当前草稿，不另设右侧预览。
function open() {
  if (props.disabled) return;
  drafts.value = copy(props.presets);
  selected.value = 0;
  if (props.modelValue) {
    const found = drafts.value.findIndex(
      (item) => JSON.stringify(item) === JSON.stringify(props.modelValue),
    );
    if (found >= 0) selected.value = found;
    else {
      drafts.value.push(copy(props.modelValue));
      selected.value = drafts.value.length - 1;
    }
  }
  if (!drafts.value.length) drafts.value.push(create());
  drafts.value.forEach(normalizeSingle);
  isOpen.value = true;
}
function confirm() {
  if (current.value && !valid.value) return;
  const value = current.value ? copy(current.value) : undefined;
  const presets = copy(drafts.value);
  if (value) emit('update:modelValue', value);
  emit('update:presets', presets);
  emit('confirm', { value, presets });
  isOpen.value = false;
}

// 列表只用本次位置选择，配置本身没有租户、归属或独立 ID。
function addPreset() {
  drafts.value.push(create());
  selected.value = drafts.value.length - 1;
}
function removePreset(index: number) {
  drafts.value.splice(index, 1);
  if (index < selected.value) selected.value--;
  selected.value = Math.min(
    selected.value,
    Math.max(0, drafts.value.length - 1),
  );
}
function changeWeight(index: number, value: number) {
  if (current.value)
    current.value.colors[index]!.weight = Math.min(
      1000,
      Math.max(1, Math.round(Number(value) || 1)),
    );
}
function moveColor(from: number, to: number) {
  if (
    !current.value ||
    to < 0 ||
    to >= current.value.colors.length ||
    from === to
  )
    return;
  const item = current.value.colors.splice(from, 1)[0];
  if (item) current.value.colors.splice(to, 0, item);
  dragged.value = undefined;
}
function colorRowProps(_record: unknown, index?: number) {
  return {
    draggable: true,
    onDragstart: (event: DragEvent) => {
      if ((event.target as HTMLElement).closest('input')) {
        event.preventDefault();
        return;
      }
      dragged.value = index;
    },
    onDragover: (event: DragEvent) => event.preventDefault(),
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      if (dragged.value !== undefined && index !== undefined)
        moveColor(dragged.value, index);
    },
  };
}
const rowKey = (record: unknown) =>
  current.value?.colors.indexOf(record as GradientColor) ?? 0;
defineExpose({ open });
</script>

<template>
  <!-- 入口复用 AntD 按钮，调用方可以添加自己的模式状态和标签。 -->
  <span
    v-bind="$attrs"
    :aria-label="label"
    class="gradient-trigger-shell"
    :class="{ 'has-prefix': !!$slots.prefix }"
  >
    <slot name="prefix" />
    <Tooltip
      :title="alphaLabel(modelValue ?? previewValue)"
      :z-index="zIndex + 2"
    >
      <Button
        size="small"
        :type="$slots.prefix ? 'text' : 'default'"
        :disabled="disabled"
        :aria-label="label"
        class="gradient-trigger"
        @click="open"
      >
        <slot>渐变</slot
        ><span
          class="trigger-swatch"
          :style="{
            backgroundImage: previewImage,
            backgroundSize: previewBackgroundSize,
          }"
        ></span>
      </Button>
    </Tooltip>
  </span>
  <Modal
    v-model:open="isOpen"
    wrap-class-name="vben-gradient-picker-wrap"
    :title="label"
    width="min(37rem,calc(var(--admin-interface-viewport-width,100vw) - 2rem))"
    :body-style="{ padding: 0 }"
    :z-index="zIndex"
    :destroy-on-close="true"
    :style="{
      top: 'calc(var(--admin-interface-viewport-height,100vh) * 0.06)',
    }"
  >
    <div class="gradient-picker">
      <!-- 左侧卡片是唯一实时预览，绿色圆形勾选与垃圾桶明确区分操作。 -->
      <aside class="gradient-list">
        <h3>{{ allowSingle ? '已有配色' : '已有渐变' }}</h3>
        <div
          v-for="(item, index) in drafts"
          :key="index"
          class="gradient-card"
          :class="{ selected: selected === index }"
        >
          <Button
            type="text"
            :aria-pressed="selected === index"
            :aria-label="`选择${item.name}`"
            class="gradient-card-select"
            :style="{ backgroundImage: paint(item) }"
            @click="selected = index"
          >
            <span class="gradient-card-alpha">{{ cardLabel(item) }}</span>
            <span class="gradient-card-label">{{
              item.name || '未命名渐变'
            }}</span>
            <span class="selected-badge" inert aria-hidden="true"
              ><Checkbox :checked="selected === index" :tabindex="-1"
            /></span>
          </Button>
          <Tooltip :z-index="zIndex + 2" title="删除渐变"
            ><Button
              type="text"
              size="small"
              class="delete-preset"
              :aria-label="`删除${item.name}`"
              @click="removePreset(index)"
              ><TrashIcon /></Button
          ></Tooltip>
        </div>
        <Button class="add-gradient" block @click="addPreset">{{
          allowSingle ? '＋ 添加配色' : '＋ 添加渐变'
        }}</Button>
      </aside>
      <section v-if="current" class="gradient-editor">
        <!-- 右侧仅保留紧凑编辑控件，不重复占用预览空间。 -->
        <label class="gradient-name"
          ><span>名称</span
          ><Input
            v-model:value="current.name"
            size="small"
            aria-label="渐变名称"
            :maxlength="48"
        /></label>
        <div class="editor-heading">
          <h3>颜色设置</h3>
          <Button
            v-if="!solid"
            type="link"
            size="small"
            @click="current.colors.forEach((item) => (item.weight = 1))"
            >恢复等分</Button
          >
        </div>
        <Table
          class="gradient-color-table"
          size="small"
          bordered
          table-layout="fixed"
          :pagination="false"
          :columns="
            solid
              ? columns.filter((column) => column.key !== 'weight')
              : columns
          "
          :data-source="current.colors"
          :row-key="rowKey"
          :custom-row="colorRowProps"
        >
          <template #bodyCell="{ column, record, index }">
            <div v-if="column.key === 'color'" class="color-cell">
              <GripIcon class="color-grip" /><ColorPicker
                v-model="record.color"
                :system-color="systemColor"
                :transparency="
                  solid ? current.transparency : record.transparency
                "
                :hide-transparency="solid"
                @update:transparency="
                  (value) => {
                    if (!solid) record.transparency = value;
                  }
                "
                :label="`第${index + 1}个颜色`"
                :z-index="zIndex + 1"
                ><span class="color-hex">{{
                  systemColor && record.color === 'SYSTEM'
                    ? '系统主题色'
                    : record.color
                }}</span></ColorPicker
              >
            </div>
            <InputNumber
              v-else-if="column.key === 'weight'"
              :value="record.weight"
              size="small"
              :min="1"
              :max="1000"
              :precision="0"
              :aria-label="`第${index + 1}个颜色占比`"
              class="weight-input"
              @change="(value) => changeWeight(index, Number(value))"
            />
            <div v-else class="row-actions">
              <Tooltip :z-index="zIndex + 2" title="上移"
                ><Button
                  type="text"
                  size="small"
                  :disabled="index === 0"
                  :aria-label="`上移第${index + 1}个颜色`"
                  @click="moveColor(index, index - 1)"
                  ><UpIcon /></Button></Tooltip
              ><Tooltip :z-index="zIndex + 2" title="删除颜色"
                ><Button
                  type="text"
                  size="small"
                  :disabled="current.colors.length <= (allowSingle ? 1 : 2)"
                  :aria-label="`删除第${index + 1}个颜色`"
                  @click="removeColor(current, index)"
                  ><TrashIcon /></Button
              ></Tooltip>
            </div>
          </template>
        </Table>
        <div>
          <Button
            size="small"
            :disabled="current.colors.length >= 32"
            @click="current.colors.push({ color: '#ffffff', weight: 1 })"
            >＋ 添加颜色</Button
          >
        </div>
        <p v-if="!solid" class="weight-hint">
          占比数值相加后自动分配，默认全部为 1。
        </p>
        <!-- 角度与透明度统一使用 AntD Slider，数值只读。 -->
        <label v-if="!solid" class="slider-row"
          ><span>角度</span
          ><Slider
            v-model:value="current.angle"
            :min="0"
            :max="360"
            :step="1"
            :tooltip-open="false"
            aria-label-for-handle="渐变角度"
          /><span
            class="direction-arrow"
            :style="{ transform: `rotate(${current.angle}deg)` }"
            >↑</span
          ><output>{{ current.angle }}°</output></label
        >
        <label class="slider-row"
          ><span>透明度</span
          ><Slider
            v-model:value="current.transparency"
            :min="0"
            :max="100"
            :step="1"
            :tooltip-open="false"
            aria-label-for-handle="渐变透明度"
          /><output>{{ current.transparency }}%</output></label
        >
      </section>
      <div v-else class="gradient-editor weight-hint">
        暂无渐变，点击“添加渐变”创建。
      </div>
    </div>
    <template #footer
      ><Button @click="isOpen = false">取消</Button
      ><Button type="primary" :disabled="!!current && !valid" @click="confirm"
        >确定</Button
      ></template
    >
  </Modal>
</template>

<style scoped>
/* 紧凑双栏布局：右侧约旧版一半宽度，长列表单独滚动。 */
.gradient-trigger-shell {
  display: inline-flex;
  align-items: center;
}
.has-prefix .gradient-trigger {
  border: 0;
  box-shadow: none;
}
.gradient-trigger {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
}
.trigger-swatch {
  width: 1.5rem;
  height: 1rem;
  border: 1px solid hsl(var(--border));
  border-radius: 0.25rem;
}
.gradient-picker {
  --gradient-selected: #16866b;
  display: grid;
  grid-template-columns: 10rem minmax(0, 1fr);
  max-height: calc(var(--admin-interface-viewport-height, 100vh) * 0.68);
  overflow: hidden;
}
.gradient-list,
.gradient-editor {
  padding: 0.875rem;
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  min-width: 0;
  max-height: calc(var(--admin-interface-viewport-height, 100vh) * 0.68);
  overflow: auto;
}
.gradient-list {
  border-right: 1px solid hsl(var(--border));
}
.gradient-editor {
  padding-left: 1rem;
}
.gradient-picker h3 {
  margin: 0;
  font-size: 0.8125rem;
  font-weight: 600;
}
.gradient-card {
  position: relative;
  flex: none;
  border: 2px solid transparent;
  border-radius: 0.5rem;
  padding: 0.125rem;
  background: repeating-conic-gradient(#e5e7eb 0% 25%, white 0% 50%) 0 / 0.75rem
    0.75rem;
}
.gradient-card.selected {
  border-color: var(--gradient-selected);
}
.gradient-card .gradient-card-select {
  position: relative;
  width: 100%;
  height: 4.25rem;
  padding: 1.875rem 0.5rem 0.375rem;
  border-radius: 0.3125rem;
  color: #172033;
  display: flex;
  align-items: flex-end;
  justify-content: flex-start;
  text-align: left;
}
.gradient-card-label,
.gradient-card-alpha {
  position: absolute;
  left: 0.375rem;
  background: rgb(255 255 255 / 88%);
  border-radius: 0.1875rem;
  padding: 0.0625rem 0.25rem;
  line-height: 1.35;
  color: #33433c;
}
.gradient-card-label {
  bottom: 0.375rem;
  max-width: calc(100% - 1.75rem);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.6875rem;
}
.gradient-card-alpha {
  top: 0.375rem;
  font-size: 0.625rem;
  white-space: nowrap;
}
.selected-badge {
  position: absolute;
  right: 0.375rem;
  bottom: 0.375rem;
  display: inline-flex;
  pointer-events: none;
}
.gradient-picker :deep(.ant-checkbox-checked .ant-checkbox-inner) {
  background-color: #16866b;
  border-color: #16866b;
}
.gradient-card .delete-preset {
  position: absolute;
  right: 0.3125rem;
  top: 0.3125rem;
  width: 1.25rem;
  min-width: 1.25rem;
  height: 1.25rem;
  padding: 0.125rem;
  background: rgb(255 255 255 / 88%);
  color: #52605a;
}
.delete-preset :deep(svg) {
  width: 0.875rem;
  height: 0.875rem;
}
.gradient-name {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  font-size: 0.8125rem;
}
.gradient-name > span {
  flex: none;
}
.gradient-name :deep(.ant-input) {
  flex: 1;
  min-width: 0;
}
.editor-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.gradient-color-table {
  min-width: 0;
}
.gradient-color-table :deep(.ant-table-cell) {
  padding: 0.375rem !important;
  background-image: none !important;
}
.color-cell {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  min-width: 0;
}
.color-grip {
  flex: none;
  width: 0.75rem;
  height: 1rem;
  opacity: 0.45;
  cursor: grab;
}
.color-hex {
  font-size: 0.6875rem;
}
.weight-input {
  width: 100%;
}
.row-actions {
  display: flex;
  justify-content: center;
}
.row-actions :deep(.ant-btn) {
  padding: 0.125rem;
  width: 1.5rem;
}
.row-actions :deep(svg) {
  width: 0.875rem;
  height: 0.875rem;
}
.weight-hint {
  margin: 0;
  font-size: 0.6875rem;
  color: hsl(var(--muted-foreground));
}
.slider-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.8125rem;
}
.slider-row > span:first-child {
  flex: none;
  width: 3rem;
}
.slider-row > :deep(.ant-slider) {
  flex: 1;
  min-width: 0;
  margin: 0.25rem;
}
.slider-row output {
  width: 2.75rem;
  text-align: right;
}
.direction-arrow {
  display: inline-flex;
  justify-content: center;
  width: 1rem;
}
@media (max-width: 640px) {
  .gradient-picker {
    grid-template-columns: 1fr;
    overflow: auto;
  }
  .gradient-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    max-height: none;
    border-right: 0;
    border-bottom: 1px solid hsl(var(--border));
  }
  .gradient-list h3,
  .add-gradient {
    grid-column: 1 / -1;
  }
  .gradient-editor {
    max-height: none;
  }
}
</style>

<style scoped>
/* 颜色编辑器不是业务表格，悬停时保持中性配色。 */
.gradient-picker
  :deep(
    .gradient-color-table
      .ant-table-tbody
      > tr.ant-table-row:not(.ant-table-row-selected):hover
      > td
  ) {
  background-image: none !important;
  background-color: hsl(var(--background)) !important;
}
</style>
