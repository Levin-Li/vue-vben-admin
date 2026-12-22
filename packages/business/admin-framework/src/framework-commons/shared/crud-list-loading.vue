<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { VbenLoading } from '@vben-core/ui/shadcn';
import { interfaceZoom } from './design-scale';

defineProps<{ initial: boolean }>();
const layer = ref<HTMLElement>();
const tracks = ref<string[]>([]);
const rows = ref(0);
let observer: ResizeObserver | undefined;

// 表头、分页和固定列都由 Ant 渲染，遮罩独立于横向滚动容器。
function measure() {
  const el = layer.value;
  const frame = el?.parentElement;
  if (!el || !frame) return;
  const header = frame.querySelector('.ant-table-header, .ant-table-thead');
  const pager = frame.querySelector('.ant-pagination');
  const rect = frame.getBoundingClientRect();
  const zoom = interfaceZoom();
  const top = Math.max(header?.getBoundingClientRect().bottom ?? rect.top, 0);
  const bottom = Math.min(
    rect.bottom,
    window.innerHeight,
    pager?.getBoundingClientRect().top ?? Infinity,
  );
  const height = Math.max(0, (bottom - top) / zoom);
  el.style.top = (top - rect.top) / zoom + 'px';
  el.style.height = height + 'px';
  const cells = header?.querySelectorAll(
    'tr:last-child th:not(.ant-table-cell-scrollbar)',
  );
  tracks.value = Array.from(
    cells ?? [],
    (cell) => cell.getBoundingClientRect().width / zoom + 'px',
  );
  rows.value = Math.ceil(
    height /
      (3 * parseFloat(getComputedStyle(document.documentElement).fontSize)),
  );
}

onMounted(() => {
  measure();
  const frame = layer.value?.parentElement;
  if (frame && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measure);
    observer.observe(frame);
    frame
      .querySelectorAll('.ant-table-header, .ant-table-thead, .ant-pagination')
      .forEach((el) => observer?.observe(el));
  }
  window.addEventListener('resize', measure);
  window.addEventListener('scroll', measure, true);
});
onUnmounted(() => {
  observer?.disconnect();
  window.removeEventListener('resize', measure);
  window.removeEventListener('scroll', measure, true);
});
</script>

<template>
  <div ref="layer" class="crud-list-loading" aria-hidden="true">
    <div v-if="initial" class="crud-skeleton" aria-hidden="true">
      <div
        v-for="row in rows"
        :key="row"
        :style="{ gridTemplateColumns: tracks.join(' ') }"
      >
        <i v-for="col in tracks.length" :key="col"></i>
      </div>
    </div>
    <VbenLoading
      spinning
      :min-loading-time="0"
      text="正在加载数据…"
      class="crud-list-spinner"
    />
  </div>
</template>

<style scoped>
.crud-list-loading {
  position: absolute;
  inset-inline: 0;
  z-index: 5;
  overflow: hidden;
  background: hsl(var(--card) / 25%);
  pointer-events: none;
}
.crud-list-loading .crud-list-spinner {
  background: radial-gradient(
    ellipse 7rem 5rem,
    hsl(var(--card)) 52%,
    transparent
  );
}
.crud-skeleton {
  background: hsl(var(--card));
}
.crud-skeleton > div {
  display: grid;
  height: 3rem;
  align-items: center;
  border-bottom: 1px solid hsl(var(--border));
}
.crud-skeleton i {
  margin-inline-start: 10%;
  width: 68%;
  height: 0.75rem;
  border-radius: var(--radius);
  background: hsl(var(--muted-foreground) / 16%);
}
.crud-skeleton > div:nth-child(even) i {
  width: 52%;
}
</style>
