<script setup lang="ts">
import { viewportToLayout } from '@levin/admin-framework/framework-commons/shared/design-scale';

import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { Image, ImagePreviewGroup, message } from 'ant-design-vue';

import { ticketImageToPng } from './image-convert';

const props = defineProps<{ modelValue: string[]; active: boolean }>();
const emit = defineEmits<{
  'update:modelValue': [string[]];
  'busy-change': [boolean];
}>();
const input = ref<HTMLInputElement>();
const previewIndex = ref<number>();
const pasteTarget = ref<number | 'add' | null>(null);
const hint = ref<{ x: number; y: number }>();
const busy = ref(false);
let generation = 0;
watch(
  () => props.active,
  (active) => {
    generation += 1;
    if (!active) {
      leave();
      previewIndex.value = undefined;
    }
  },
);

// 图片增删或替换后关闭旧预览，避免继续展示已移除的私有截图。
watch(
  () => [...props.modelValue],
  () => {
    previewIndex.value = undefined;
  },
);

// 由标准图片预览组控制遮罩层关闭，保留缩略图原有键盘操作。
function previewVisibleChanged(visible: boolean) {
  if (!visible) previewIndex.value = undefined;
}

function enter(target: number | 'add', event: MouseEvent) {
  pasteTarget.value = target;
  move(event);
}
function move(event: MouseEvent) {
  hint.value = {
    x: Math.max(
      0,
      Math.min(
        viewportToLayout(event.clientX) + 12,
        viewportToLayout(window.innerWidth) - 230,
      ),
    ),
    y: Math.max(
      0,
      Math.min(
        viewportToLayout(event.clientY) + 16,
        viewportToLayout(window.innerHeight) - 35,
      ),
    ),
  };
}
function leave() {
  pasteTarget.value = null;
  hint.value = undefined;
}
async function acceptFiles(files: File[], target: number | 'add') {
  if (busy.value || !files.length) return;
  if (target === 'add' && props.modelValue.length + files.length > 5) {
    message.error('最多添加 5 张图片');
    return;
  }
  busy.value = true;
  emit('busy-change', true);
  const version = generation;
  const original = target === 'add' ? undefined : props.modelValue[target];
  try {
    const values: string[] = [];
    for (const file of target === 'add' ? files : files.slice(0, 1))
      values.push(await ticketImageToPng(file));
    if (!props.active || version !== generation) return;
    const next = [...props.modelValue];
    if (target === 'add') {
      if (next.length + values.length > 5) {
        message.error('最多添加 5 张图片');
        return;
      }
      next.push(...values);
    } else if (original && next[target] === original && values[0])
      next[target] = values[0];
    else return;
    emit('update:modelValue', next);
  } catch (error) {
    message.error(error instanceof Error ? error.message : '图片读取失败');
  } finally {
    busy.value = false;
    emit('busy-change', false);
  }
}
function changed(event: Event) {
  const target = event.target as HTMLInputElement;
  void acceptFiles(Array.from(target.files || []), 'add');
  target.value = '';
}
function paste(event: ClipboardEvent) {
  if (!props.active || pasteTarget.value === null) return;
  const element = event.target;
  if (
    element instanceof HTMLElement &&
    (element.isContentEditable ||
      element.closest(
        'input:not([type="file"]),textarea,[contenteditable="true"]',
      ))
  )
    return;
  const files = Array.from(event.clipboardData?.items || [])
    .filter((item) => item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter((file): file is File => Boolean(file));
  if (!files.length) return;
  event.preventDefault();
  void acceptFiles(files, pasteTarget.value);
}
function remove(index: number) {
  emit(
    'update:modelValue',
    props.modelValue.filter((_, i) => i !== index),
  );
}
onMounted(() => document.addEventListener('paste', paste));
onBeforeUnmount(() => {
  generation += 1;
  document.removeEventListener('paste', paste);
});
</script>

<template>
  <div class="ticket-image-picker">
    <div
      v-for="(image, index) in modelValue"
      :key="`${index}-${image.slice(0, 32)}`"
      class="ticket-image-picker__card"
      @mouseenter="enter(index, $event)"
      @mousemove="move"
      @mouseleave="leave"
    >
      <button
        type="button"
        class="ticket-image-picker__preview"
        :aria-label="`查看图片 ${index + 1}`"
        @focus="pasteTarget = index"
        @blur="pasteTarget = null"
        @click="previewIndex = index"
      >
        <img
          :src="`data:image/png;base64,${image}`"
          :alt="`图片 ${index + 1}`"
        />
      </button>
      <button
        type="button"
        class="ticket-image-picker__remove"
        :aria-label="`移除图片 ${index + 1}`"
        @click="remove(index)"
      >
        ×
      </button>
    </div>
    <button
      v-if="modelValue.length < 5"
      type="button"
      class="ticket-image-picker__add"
      aria-label="添加图片"
      :disabled="busy"
      @mouseenter="enter('add', $event)"
      @mousemove="move"
      @mouseleave="leave"
      @focus="pasteTarget = 'add'"
      @blur="pasteTarget = null"
      @click="input?.click()"
    >
      ＋
    </button>
    <input
      ref="input"
      type="file"
      accept="image/png,image/jpeg,image/webp"
      multiple
      class="ticket-image-picker__input"
      tabindex="-1"
      aria-hidden="true"
      @change="changed"
    />
    <span
      v-if="hint && active"
      class="ticket-image-picker__hint"
      :style="{ left: `${hint.x}px`, top: `${hint.y}px` }"
      aria-hidden="true"
      >按 [Ctrl/⌘ + V] 粘贴截图到这里</span
    >
  </div>
  <!-- 使用标准 CRUD 的图片预览组，支持多图大图切换。 -->
  <ImagePreviewGroup
    v-if="active && modelValue.length > 0"
    :preview="{
      visible: previewIndex !== undefined,
      current: previewIndex ?? 0,
      onVisibleChange: previewVisibleChanged,
    }"
  >
    <div class="ticket-image-picker__preview-sources" aria-hidden="true">
      <Image
        v-for="(image, index) in modelValue"
        :key="`${index}-${image.slice(0, 32)}`"
        :src="`data:image/png;base64,${image}`"
        :alt="`图片 ${index + 1}`"
      />
    </div>
  </ImagePreviewGroup>
</template>

<style scoped>
.ticket-image-picker {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.ticket-image-picker__input {
  display: none !important;
}
.ticket-image-picker__card,
.ticket-image-picker__add {
  position: relative;
  width: 4.5rem;
  height: 4.5rem;
  border: 1px solid hsl(var(--border));
  border-radius: 0.5rem;
  background: hsl(var(--muted) / 0.3);
}
.ticket-image-picker__preview {
  width: 100%;
  height: 100%;
  padding: 0.1875rem;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.ticket-image-picker__preview img {
  width: 100%;
  height: 100%;
  border-radius: 0.3125rem;
  object-fit: cover;
}
.ticket-image-picker__remove {
  position: absolute;
  top: -0.4375rem;
  right: -0.4375rem;
  width: 1.25rem;
  height: 1.25rem;
  border: 0;
  border-radius: 50%;
  color: #fff;
  background: #4b5563;
  cursor: pointer;
  line-height: 1.25rem;
}
.ticket-image-picker__add {
  color: hsl(var(--muted-foreground));
  font-size: 1.625rem;
  cursor: pointer;
}
.ticket-image-picker__hint {
  position: fixed;
  z-index: 1200;
  padding: 0.3125rem 0.5rem;
  border-radius: 0.25rem;
  color: #fff;
  background: #333;
  font-size: 0.75rem;
  pointer-events: none;
}
.ticket-image-picker__preview-sources {
  display: none;
}
</style>
