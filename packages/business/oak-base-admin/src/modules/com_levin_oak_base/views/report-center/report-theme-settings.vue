<script setup lang="ts">
import type {
  ReportComponent,
  ReportPageDesign,
} from '../../api/report-definition-management-service';
import ReportThemeSamples from './report-theme-samples.vue';
import { computed, ref } from 'vue';
import { ColorPicker } from '@vben/common-ui/color-picker';
import { message, Tooltip } from 'ant-design-vue';
import {
  defaultTheme,
  officialThemes,
  presetKeys,
  themeColors,
  themeBackground,
  chartInk,
  shapeControls,
  validChartTheme,
  type ChartTheme,
  type Preset,
  type SeriesKind,
} from '../report-view/visuals/official-themes';

import { exportTheme, importTheme } from './report-theme-file';

const props = defineProps<{
  component?: ReportComponent;
  design: ReportPageDesign;
  disabled?: boolean;
}>();

const single = computed(() => !!props.component);
const opened = ref(false);
const showSettings = computed(() => !single.value || opened.value);
const sample = ref<SeriesKind>('line');
const sampleNames: Record<SeriesKind, string> = {
  line: '折线图',
  bar: '柱状图',
  pie: '饼图',
  scatter: '散点图',
  radar: '雷达图',
  funnel: '漏斗图',
  treemap: '矩形树图',
  sunburst: '旭日图',
  graph: '关系图',
  boxplot: '箱线图',
  gauge: '仪表盘',
  sankey: '桑基图',
};
const defaults = computed(() => props.design.styleDefaults);
const selected = computed(() =>
  props.component
    ? props.component.visual?.chartTheme
    : defaults.value?.chartTheme,
);
const inherited = computed(() => defaults.value?.chartTheme ?? defaultTheme);
const active = computed(() => selected.value ?? inherited.value);
const custom = computed(() => Object.keys(active.value).length > 1);
const expanded = ref(!props.component);
const advanced = ref(false);
const index = ref(0);
const original = ref<ChartTheme>();
const legacy = ref<string>();
const file = ref<HTMLInputElement>();
const colors = computed<readonly string[]>(() => themeColors(active.value));
const background = computed(() => themeBackground(active.value));
const featured: Preset[] = [
  'default',
  'v5',
  'macarons',
  'vintage',
  'wonderland',
  'chalk',
];
const visiblePresets = computed(() =>
  expanded.value
    ? [...featured, ...presetKeys.filter((p) => !featured.includes(p))]
    : featured.includes(active.value.preset)
      ? featured
      : [...featured.slice(0, 5), active.value.preset],
);
const kind = computed<SeriesKind | undefined>(() => {
  if (!props.component) return sample.value;
  const key =
    props.component.visual?.kind ??
    props.component.plotMode ??
    props.component.type;
  const aliases: Record<string, SeriesKind> = {
    AREA: 'line',
    STEP: 'line',
    STACK: 'bar',
    HORIZONTAL: 'bar',
    PERCENT: 'bar',
    RANK: 'bar',
    BUBBLE: 'scatter',
    NETWORK: 'graph',
    BOX: 'boxplot',
  };
  return (
    aliases[key] ??
    (Object.hasOwn(shapeControls, key.toLowerCase())
      ? (key.toLowerCase() as SeriesKind)
      : undefined)
  );
});
const control = computed(() => kind.value && shapeControls[kind.value]);
const current = computed(() =>
  kind.value ? active.value.settings?.[kind.value] : undefined,
);
const size = computed(
  () =>
    current.value?.size ??
    (kind.value === 'pie'
      ? props.component?.pieStyle?.type === 'PIE'
        ? 0
        : props.component?.pieStyle?.holePercent
      : undefined) ??
    control.value?.[3],
);
const sizeDescription = computed(() =>
  !control.value || size.value == null
    ? ''
    : control.value[4] === '%'
      ? size.value + '%'
      : Number((size.value / 16).toFixed(4)) + 'rem',
);
const chartOverride = computed(
  () => props.component?.background || defaults.value?.chartBackground,
);

function choose(theme?: ChartTheme) {
  if (props.disabled) return;
  if (theme && !validChartTheme(theme)) {
    message.warning('请检查主题名称、颜色和图形参数');
    return;
  }
  if (props.component) {
    if (theme) (props.component.visual ??= {}).chartTheme = theme;
    else if (props.component.visual) {
      delete props.component.visual.chartTheme;
      if (!Object.keys(props.component.visual).length)
        delete props.component.visual;
    }
  } else {
    const settings = (props.design.styleDefaults ??= {});
    delete settings.chartColor;
    if (theme) settings.chartTheme = theme;
    else delete settings.chartTheme;
  }
  index.value = 0;
}
function update(patch: Partial<ChartTheme>) {
  const i = index.value;
  const theme = { ...active.value, ...patch };
  if (!theme.name) theme.name = '我的主题';
  choose(theme);
  index.value = Math.min(i, colors.value.length - 1);
}
function setShape(patch: { labels?: boolean; size?: number }) {
  if (kind.value)
    update({
      settings: {
        ...active.value.settings,
        [kind.value]: { ...current.value, ...patch },
      },
    });
}
function edit() {
  original.value = selected.value;
  legacy.value = defaults.value?.chartColor;
  advanced.value = true;
  index.value = 0;
}
function restore() {
  choose(original.value);
  if (!single.value && legacy.value)
    (props.design.styleDefaults ??= {}).chartColor = legacy.value;
}
function reorder(delta: number) {
  const next = [...colors.value],
    i = index.value,
    j = i + delta;
  if (j < 0 || j >= next.length) return;
  const [value] = next.splice(i, 1);
  next.splice(j, 0, value!);
  update({ colors: next });
  index.value = j;
}
function add() {
  if (colors.value.length >= 20) return;
  const c =
    officialThemes.default.colors.find(
      (value) => !colors.value.includes(value),
    ) ?? '#5070dd';
  update({ colors: [...colors.value, c] });
  index.value = colors.value.length - 1;
}
function replace(value: string) {
  const next = [...colors.value];
  next[index.value] = value;
  update({ colors: next });
}
function changeLegend(event: Event) {
  const legend = (event.target as HTMLSelectElement).value;
  const next = { ...active.value };
  if (legend === 'top' || legend === 'bottom' || legend === 'none')
    next.legend = legend;
  else delete next.legend;
  choose(next);
}
function changeName(e: Event) {
  const input = e.target as HTMLInputElement;
  const name = input.value.trim();
  if (!name || !validChartTheme({ ...active.value, name })) {
    input.value = active.value.name ?? '我的主题';
    message.warning('请输入 1 到 24 个字符的主题名称');
    return;
  }
  update({ name });
}
async function readFile() {
  const input = file.value,
    selectedFile = input?.files?.[0];
  if (!input || !selectedFile || props.disabled) return;
  input.value = '';
  const target = props.component;
  try {
    if (selectedFile.size > 65536) throw Error();
    const theme = importTheme(await selectedFile.text());
    if (target === props.component && advanced.value && file.value === input)
      choose(theme);
  } catch {
    message.warning('请选择不超过 64 KB 的有效主题 JSON 文件');
  }
}
</script>
<template>
  <section class="theme-editor" aria-label="图表主题">
    <div v-if="single" class="toolbar overview">
      <strong>图表外观</strong>
      <span
        >主题 ·
        {{
          selected
            ? active.name || officialThemes[active.preset].name
            : '跟随报表'
        }}</span
      >
      <span
        >背景 ·
        {{
          component?.background ||
          (component?.tone && !['NEUTRAL', 'INHERIT'].includes(component.tone))
            ? '单独设置'
            : '跟随报表'
        }}</span
      >
      <button
        type="button"
        class="edit"
        :aria-expanded="opened"
        @click="
          opened = !opened;
          advanced = false;
        "
      >
        {{ opened ? '收起设置' : '单独设置' }}
      </button>
    </div>
    <div v-if="single && opened" class="override-background">
      <slot name="background" />
    </div>
    <div v-if="showSettings" class="toolbar">
      <strong>{{
        single ? '当前图表主题' : advanced ? '高级自定义' : '选择主题'
      }}</strong>
      <button v-if="!advanced" class="edit" type="button" @click="edit">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 6h3m5 0h10M3 12h10m5 0h3M3 18h6m5 0h7" />
          <circle cx="8.5" cy="6" r="2.3" />
          <circle cx="15.5" cy="12" r="2.3" />
          <circle cx="11.5" cy="18" r="2.3" />
        </svg>
        高级自定义
      </button>
      <button v-else class="edit" type="button" @click="advanced = false">
        完成自定义
      </button>
    </div>
    <div class="theme-body" :class="{ collapsed: !showSettings }">
      <template v-if="showSettings">
        <div class="palette-list" :class="{full:!single}" v-if="!advanced">
          <button
            v-if="single"
            class="choice"
            type="button"
            :aria-pressed="!selected"
            @click="choose()"
          >
            跟随报表<span class="chips"
              ><i
                v-for="(c, i) in themeColors(inherited).slice(0, 7)"
                :key="i"
                :style="{ background: c }"
            /></span>
          </button>
          <div v-if="!single && defaults?.chartColor" class="legacy">
            原主题色 ·
            {{
              defaults.chartColor === 'SYSTEM'
                ? '跟随系统'
                : defaults.chartColor
            }}
          </div>
          <div v-if="custom && selected" class="legacy">
            {{ selected.name || '自定义主题'
            }}<span class="chips"
              ><i
                v-for="(c, i) in colors.slice(0, 7)"
                :key="i"
                :style="{ background: c }"
            /></span>
          </div>
          <button
            v-for="key in visiblePresets"
            :key="key"
            class="choice"
            type="button"
            :data-chart-theme="key"
            :aria-pressed="
              !custom &&
              (single ? !!selected : !defaults?.chartColor) &&
              active.preset === key
            "
            @click="choose({ preset: key })"
          >
            <span>{{ officialThemes[key].name }}</span>
            <span class="chips"
              ><i
                v-for="(c, i) in officialThemes[key].colors.slice(0, 7)"
                :key="i"
                :style="{ background: c }"
            /></span>
          </button>
          <button
            type="button"
            class="more"
            :aria-expanded="expanded"
            @click="expanded = !expanded"
          >
            {{ expanded ? '收起方案' : '查看全部 14 套方案' }}
          </button>
        </div>
        <div class="advanced" v-else>
          <label
            >主题名称<input
              maxlength="24"
              aria-label="主题名称"
              :value="active.name || '我的主题'"
              @change="changeName"
          /></label>
          <div class="toolbar">
            系列配色 <small>{{ colors.length }} 色</small>
          </div>
          <div class="swatches">
            <Tooltip
              v-for="(c, i) in colors"
              :key="i"
              :title="'第 ' + (i + 1) + ' 色 ' + c"
            >
              <button
                type="button"
                :aria-pressed="i === index"
                :aria-label="'第 ' + (i + 1) + ' 色 ' + c"
                :style="{ background: c }"
                @click="index = i"
              />
            </Tooltip>
            <Tooltip v-if="colors.length < 20" title="添加颜色"
              ><button type="button" @click="add" aria-label="添加颜色">
                ＋
              </button></Tooltip
            >
          </div>
          <div class="toolbar">
            <ColorPicker
              label="修改所选颜色"
              :model-value="colors[index]"
              :disabled="disabled"
              hide-transparency
              :z-index="12000"
              @confirm="replace"
              >{{ colors[index] }}</ColorPicker
            >
            <Tooltip title="左移颜色"
              ><button
                type="button"
                aria-label="左移颜色"
                :disabled="!index"
                @click="reorder(-1)"
              >
                ←
              </button></Tooltip
            >
            <Tooltip title="右移颜色"
              ><button
                type="button"
                aria-label="右移颜色"
                :disabled="index === colors.length - 1"
                @click="reorder(1)"
              >
                →
              </button></Tooltip
            >
            <button
              type="button"
              :disabled="colors.length <= 2"
              @click="update({ colors: colors.filter((_, i) => index !== i) })"
            >
              删除
            </button>
          </div>
          <div class="toolbar">
            <ColorPicker
              label="主题背景"
              :model-value="
                background === '#00000000'
                  ? '#ffffff'
                  : background?.slice(0, 7) || '#ffffff'
              "
              :disabled="disabled"
              hide-transparency
              :z-index="12000"
              @confirm="(c) => update({ background: c })"
              >主题背景</ColorPicker
            >
            <button
              type="button"
              :aria-pressed="background === '#00000000'"
              @click="update({ background: 'transparent' })"
            >
              透明
            </button>
          </div>
          <div>
            <ColorPicker
              label="文字颜色"
              :model-value="chartInk(active) || '#333844'"
              :disabled="disabled"
              hide-transparency
              :z-index="12000"
              @confirm="(c) => update({ text: c })"
              >文字颜色</ColorPicker
            >
          </div>
          <label
            >图例位置<select
              :value="active.legend ?? ''"
              @change="changeLegend"
            >
              <option value="">跟随图形</option>
              <option value="top">顶部</option>
              <option value="bottom">底部</option>
              <option value="none">不显示</option>
            </select></label
          >
          <div class="toolbar">
            <button type="button" @click="restore">恢复原值</button>
            <button type="button" @click="file?.click()">导入配置</button>
            <input
              ref="file"
              type="file"
              accept=".json"
              hidden
              @change="readFile"
            />
            <button type="button" @click="exportTheme(active)">导出配置</button>
          </div>
        </div>
      </template>
      <div class="sample">
        <slot v-if="single" />
        <template v-else>
          <div class="toolbar sample-title">
            <strong>实时预览</strong><small>示例数据</small>
            <select
              v-if="advanced"
              v-model="sample"
              aria-label="自定义图表类型"
            >
              <option
                v-for="(name, key) in sampleNames"
                :key="key"
                :value="key"
              >
                {{ name }}
              </option>
            </select>
          </div>
          <ReportThemeSamples
            :design="design"
            :selected="advanced ? sample : undefined"
          />
        </template>
        <small v-if="chartOverride && showSettings"
          >图表背景已单独设置，优先于主题背景。</small
        >
        <small v-if="component?.visual?.color"
          >当前图表的自选主色优先于主题色。</small
        >
        <div v-if="advanced && control" class="shape">
          <label
            >{{ control[0]
            }}<input
              type="range"
              :aria-label="control[0]"
              :min="control[1]"
              :max="control[2]"
              :value="size"
              @input="
                (e) =>
                  setShape({
                    size: (e.target as HTMLInputElement).valueAsNumber,
                  })
              "
            />{{ sizeDescription }}</label
          >
          <label
            >显示数据标签<input
              type="checkbox"
              :checked="
                current?.labels ??
                [
                  'pie',
                  'treemap',
                  'funnel',
                  'sunburst',
                  'graph',
                  'sankey',
                ].includes(kind || '')
              "
              @change="
                (e) =>
                  setShape({ labels: (e.target as HTMLInputElement).checked })
              "
          /></label>
        </div>
      </div>
    </div>
  </section>
</template>
<style scoped>
.theme-editor {
  border-top: 1px solid hsl(var(--border));
  padding-top: 0.875rem;
  min-width: 0;
  font-size: 0.8125rem;
}
.toolbar,
.swatches,
.advanced label,
.shape label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.toolbar strong {
  font-size: 0.9375rem;
}

.theme-editor button {
  padding: 0.375rem 0.625rem;
  border-radius: 0.375rem;
  border: 1px solid hsl(var(--border));
  color: hsl(var(--foreground));
}

.theme-editor button:hover,
.theme-editor button[aria-pressed='true'],
.theme-editor button.edit,
.legacy {
  border-color: hsl(var(--primary) / 65%);
  color: hsl(var(--primary));
}

button.edit {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 0.35rem;
}
.edit svg {
  width: 1rem;
  height: 1rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
}
.theme-body {
  display: grid;
  grid-template-columns: minmax(16rem, 37%) minmax(0, 1fr);
  gap: 1rem;
  align-items: start;
  margin-top: 0.8rem;
}
.palette-list,
.advanced,
.shape {
  display: grid;
  gap: 0.375rem;
  min-width: 0;
}
.palette-list {
  max-height: 21rem;
  overflow: auto;
  padding-inline-end: 0.1875rem;
}
.choice,
.legacy {
  display: grid;
  align-items: center;
  gap: 0.5rem;
  grid-template-columns: 6rem 1fr 0.875rem;
  min-height: 2.45rem;
  text-align: left;
  overflow-wrap: anywhere;
}
.choice[aria-pressed='true'],
.legacy {
  background: hsl(var(--primary) / 7%);
}
.choice[aria-pressed='true']::after,
.legacy::after {
  content: '✓';
  font-weight: 700;
}
.legacy {
  padding: 0.5rem;
  border: 1px solid;
  border-radius: 0.375rem;
}
.chips {
  display: flex;
  gap: 0.1875rem;
}
.chips i {
  height: 0.9375rem;
  flex: 1;
  border-radius: 0.1875rem;
}
.theme-editor .more {
  color: hsl(var(--muted-foreground));
  border: none;
}
.theme-editor small {
  font-size: 0.75rem;
  color: hsl(var(--muted-foreground));
  display: block;
}
.advanced {
  gap: 0.75rem;
}
.advanced label,
.shape label {
  justify-content: space-between;
}
.advanced input:not([type='file']),
.advanced select {
  min-width: 0;
  max-width: 100%;
  width: 10.5rem;
  height: var(--chart-control-height, 2.25rem);
  padding: 0.375rem 0.5rem;
  background: hsl(var(--background));
  border-radius: 0.375rem;
  border: 1px solid hsl(var(--border));
}
.theme-editor .swatches button {
  width: 1.625rem;
  height: 1.625rem;
  padding: 0;
  border: 2px solid hsl(var(--background));
  box-shadow: 0 0 0 1px hsl(var(--border));
}
.swatches button[aria-pressed='true'] {
  outline: 2px solid hsl(var(--primary));
}
.theme-editor button:disabled {
  opacity: 0.5;
  cursor: default;
}
.sample {
  min-width: 0;
}
.shape {
  margin-top: 0.7rem;
  gap: 0.75rem;
}
.shape input[type='range'] {
  min-width: 5rem;
  width: 55%;
  accent-color: hsl(var(--primary));
}
@container (max-width:38rem) {
  .theme-body {
    grid-template-columns: minmax(0, 1fr);
  }
  .palette-list {
    grid-template-columns: repeat(auto-fit, minmax(min(10rem, 100%), 1fr));
  }
  .choice,
  .legacy {
    grid-template-columns: 1fr 1rem;
  }
  .chips {
    grid-column: 1/-1;
    grid-row: 2;
  }
  .more {
    grid-column: 1/-1;
  }
}
.theme-body.collapsed {
  grid-template-columns: minmax(0, 1fr);
}
.overview span {
  color: hsl(var(--muted-foreground));
}
.override-background {
  margin: 0.8rem 0;
  padding: 0.7rem;
  background: hsl(var(--muted) / 35%);
  border-radius: 0.5rem;
}
.sample-title {
  margin-bottom: 0.625rem;
  min-height: 2.25rem;
}
.sample-title select {
  margin-left: auto;
  padding: 0 0.5rem;
  border: 1px solid hsl(var(--border));
  border-radius: 0.375rem;
  height: 2.25rem;
  width: 10.5rem;
  background: hsl(var(--background));
}
@container (min-width: 56rem) {
  .palette-list.full {max-height: none}
}
@container (max-width: 30rem) {
  .palette-list {max-height: 15.5rem}
  .choice {height: 3.55rem}
}
</style>
