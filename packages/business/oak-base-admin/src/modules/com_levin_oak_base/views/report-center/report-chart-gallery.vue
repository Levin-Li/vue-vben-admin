<script setup lang="ts">
import { computed, ref } from 'vue';
import { examples, extensions, families, glyphs } from './chart-catalog';
import catalog from './chart-examples/catalog.json';
import { extendedPlots, type ExtendedPlot } from './report-plot-modes';

const props = defineProps<{ mode: string; disabled?: boolean }>();
const emit = defineEmits<{ choose: [key: string, example?: string] }>();
const thumbs = import.meta.glob<string>('./chart-examples/*.webp', {
  query: '?url&no-inline',
  eager: true,
  import: 'default',
});
const query = ref('');
const expanded = ref(false);
const more = ref(false);
const items = [...families, ...extensions];
const family = ref<(typeof items)[number]>();
const displayed = computed(() => {
  const index = items.findIndex((item) => item.key === props.mode);
  if (index < 12 || expanded.value || search.value) return items;
  // 次要类型选中后放在末格，收起图库依然可以看见当前类型。
  const ordered = items.slice();
  ordered.splice(11, 0, ...ordered.splice(index, 1));
  return ordered;
});
const search = computed(() => query.value.trim().toLowerCase());
const matches = (item: { zh: string; en: string }) =>
  (item.zh + ' ' + item.en).toLowerCase().includes(search.value);
const visible = (item: (typeof items)[number], index: number) =>
  search.value
    ? matches(item)
    : expanded.value || index < 12 || item.key === props.mode;
const suggestions = computed(() =>
  catalog.filter((item) =>
    family.value
      ? item.groups.includes(family.value.group)
      : search.value && matches(item),
  ),
);
const preferred = ['pie-roseType', 'line-smooth', 'bar-simple'];
const usable = computed(() =>
  suggestions.value
    .filter((item) => Object.hasOwn(examples, item.id))
    .sort(
      (a, b) =>
        Number(preferred.includes(b.id)) - Number(preferred.includes(a.id)),
    ),
);
const references = computed(() =>
  suggestions.value.filter((item) => !Object.hasOwn(examples, item.id)),
);
const thumbnail = (id: string) => thumbs['./chart-examples/' + id + '.webp'];
function browse(item: (typeof items)[number]) {
  if (props.disabled) return;
  more.value = false;
  if (!item.group) {
    emit('choose', item.key);
    family.value = undefined;
    return;
  }
  family.value = family.value?.key === item.key ? undefined : item;
}
function apply(id: string) {
  if (props.disabled || !Object.hasOwn(examples, id)) return;
  emit('choose', examples[id]!, id);
  family.value = undefined;
  query.value = '';
}
function hint(id: string) {
  const key = examples[id]!;
  if (id.includes('stack') || key === 'COMBO') return '适合多项指标';
  if (key === 'RANK') return '需按数值降序排列';
  if (key === 'PIE') return '一个分组和一个指标';
  if (key === 'STEP') return '一个分类和一个数值';
  if (key === 'NETWORK' || key === 'SANKEY') return '来源、去向和数值';
  return extendedPlots[key as ExtendedPlot]?.[1];
}
</script>
<template>
  <section aria-label="图表库" class="chart-gallery">
    <div class="gallery-header">
      <strong>{{ mode ? '图表类型' : '请选择图表类型' }}</strong>
      <input
        v-model="query"
        type="search"
        aria-label="搜索图表中文或英文名"
        placeholder="搜索图表中文或英文名"
        @input="
          family = undefined;
          more = false;
        "
      />
      <button
        type="button"
        v-if="!search"
        @click="expanded = !expanded"
        :aria-expanded="expanded"
      >
        {{ expanded ? '收起图表' : '更多图表' }}
      </button>
    </div>
    <div class="kind-grid" :class="{ expanded }">
      <button
        v-for="(item, i) in displayed"
        :key="item.key"
        v-show="visible(item, i)"
        type="button"
        :data-visual-kind="item.key"
        :aria-expanded="item.group ? family?.key === item.key : undefined"
        :aria-pressed="mode === item.key"
        @click="browse(item)"
      >
        <img v-if="item.icon" :src="item.icon" alt="" />
        <svg v-else viewBox="0 0 32 24" aria-hidden="true">
          <path :d="glyphs[item.key]" />
        </svg>
        <span>{{ item.zh }}</span
        ><small>{{ item.en }}</small>
      </button>
    </div>
    <div v-if="family || suggestions.length" class="variants">
      <div class="gallery-header">
        <strong>{{ family ? family.zh + ' · 请选择样式' : '匹配的示例' }}</strong>
        <button
          type="button"
          @click="
            family = undefined;
            query = '';
          "
        >
          收起
        </button>
      </div>
      <div class="examples" v-if="usable.length">
        <button
          v-for="item in usable"
          :key="item.id"
          type="button"
          :data-example="item.id"
          @click="apply(item.id)"
        >
          <img loading="lazy" :src="thumbnail(item.id)" alt="" />
          <b
            >{{ item.id === 'pie-simple' ? '基础饼图' : item.zh
            }}<span v-if="preferred.includes(item.id)" class="hint">
              · 推荐</span
            ></b
          >
          <small>{{ item.id === 'pie-simple' ? 'Basic Pie' : item.en }}</small>
          <small v-if="hint(item.id)" class="hint">{{ hint(item.id) }}</small>
        </button>
      </div>
      <button
        v-if="references.length"
        type="button"
        class="reference-toggle"
        :aria-expanded="more"
        @click="more = !more"
      >
        {{ more ? '收起' : '查看更多' }}官方示例（{{ references.length }}）·
        仅供参考
      </button>
      <div v-if="more" class="examples">
        <a
          v-for="item in references"
          :key="item.id"
          :href="
            'https://echarts.apache.org/examples/zh/editor.html?c=' +
            encodeURIComponent(item.id)
          "
          target="_blank"
          rel="noopener noreferrer"
        >
          <img loading="lazy" :src="thumbnail(item.id)" alt="" /><b>{{
            item.zh
          }}</b
          ><small>{{ item.en }}</small
          ><small class="hint">仅供参考 · 官网 ↗</small>
        </a>
      </div>
    </div>
    <p v-else-if="search && !items.some(matches)" role="status">
      没有匹配的图表
    </p>
  </section>
</template>
<style scoped>
.chart-gallery {
  min-width: 0;
}
.gallery-header {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}
.gallery-header strong {
  margin-right: auto;
}
.gallery-header input {
  width: 14rem;
  max-width: 100%;
  background: hsl(var(--background));
  border: 1px solid hsl(var(--border));
  padding: 0.35rem 0.65rem;
  border-radius: 0.375rem;
}
.gallery-header button,
.reference-toggle,
.hint {
  color: hsl(var(--primary));
  font-size: 0.8125rem;
}
.gallery-header button,
.reference-toggle {
  padding: 0.35rem;
}
.kind-grid,
.examples {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0.375rem;
  max-height: 17rem;
  overflow: auto;
}
.kind-grid button,
.examples :is(button, a) {
  display: flex;
  align-items: center;
  flex-direction: column;
  min-width: 0;
  position: relative;
  border: 1px solid transparent;
  border-radius: 0.5rem;
  padding: 0.5rem 0.25rem;
  font-size: 0.8125rem;
  line-height: 1.45;
}
.kind-grid img,
.kind-grid svg {
  width: 2.625rem;
  height: 2.625rem;
  object-fit: contain;
  margin-bottom: 0.35rem;
}
.dark .kind-grid img {
  background: hsl(0 0% 100%);
  border-radius: 0.375rem;
  padding: 0.25rem;
}
.kind-grid svg {
  fill: hsl(var(--primary) / 13%);
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
  color: hsl(var(--primary));
}
.chart-gallery small {
  font-size: 0.75rem;
  color: hsl(var(--muted-foreground));
  overflow-wrap: anywhere;
}
.chart-gallery .hint {
  color: hsl(var(--primary));
  margin-top: 0.2rem;
}
.chart-gallery :is(button, a):hover,
.kind-grid button[aria-expanded='true'] {
  background: hsl(var(--primary) / 6%);
  color: hsl(var(--primary));
}
.kind-grid button[aria-pressed='true'] {
  border-color: hsl(var(--primary));
  background: hsl(var(--primary) / 8%);
  color: hsl(var(--primary));
}
.kind-grid button[aria-pressed='true']::after {
  content: '✓';
  position: absolute;
  right: 0.25rem;
  top: 0.25rem;
  border-radius: 50%;
  background: hsl(var(--primary));
  color: hsl(var(--primary-foreground));
  width: 1rem;
  font-size: 0.75rem;
  line-height: 1rem;
}
.variants {
  margin-top: 0.5rem;
  border-top: 1px solid hsl(var(--border));
  padding-top: 0.625rem;
}
.examples {
  grid-template-columns: repeat(auto-fill, minmax(min(9rem, 100%), 1fr));
  max-height: 26rem;
}
@container (min-width:65rem) {
  .examples {
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }
}
.kind-grid.expanded {
  max-height: 21rem;
}
.examples :is(button, a) {
  border-color: hsl(var(--border));
  padding: 0.5rem;
  align-items: stretch;
  text-align: left;
  overflow-wrap: anywhere;
}
.examples img {
  width: 100%;
  max-height: 7.5rem;
  aspect-ratio: 4/3;
  object-fit: contain;
  background: hsl(0 0% 100%);
  margin-bottom: 0.375rem;
}
@container (max-width:40rem) {
  .kind-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
@container (max-width:24rem) {
  .kind-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@container (max-width:40rem) {
  .kind-grid:not(.expanded){max-height:13.125rem}
}
</style>
