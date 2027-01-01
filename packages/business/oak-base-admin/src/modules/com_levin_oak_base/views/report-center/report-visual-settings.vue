<script setup lang="ts">
import type {
  ReportComponent,
  ReportDataset,
  ReportSourceCatalog,
} from '../../api/report-definition-management-service';
import type { VisualStyle } from '../report-view/visuals/options';
import { computed } from 'vue';
import { defaultDuration, kinds, roles } from '../report-view/visuals/options';
import { extendedPlots } from './report-plot-modes';
import {
  projectionOptions,
  visualProjection,
  visualValueStart,
} from './report-projection';

// 所有控件直接编辑当前样式草稿，统一由外层完成或取消。
const props = defineProps<{
  component: ReportComponent;
  catalog: ReportSourceCatalog;
  dataset?: ReportDataset;
  disabled?: boolean;
}>();
const emit = defineEmits<{ choose: [key: string]; replay: [] }>();
const chart = computed(() => props.component);
const style = computed<VisualStyle>(() => chart.value.visual ?? {});
const mode = computed(
  () => style.value.kind ?? chart.value.plotMode ?? chart.value.type,
);
const map = computed(
  () => !!style.value.kind && kinds[style.value.kind][1] === '地图',
);
const metric = computed(
  () => !!style.value.kind && kinds[style.value.kind][1] === '指标',
);
const bars = computed(() =>
  ['BAR', 'HORIZONTAL', 'STACK', 'PERCENT', 'COMBO', 'DUAL', 'RANK'].includes(
    mode.value,
  ),
);
const line = computed(() => ['AREA', 'LINE'].includes(mode.value));
const scatter = computed(() => ['SCATTER', 'BUBBLE'].includes(mode.value));

// 图库使用内联矢量示意，不从网络加载图片或数据。
const glyphs: Record<string, string> = {
  TABLE: 'M3 4h26v16H3z M3 9h26M3 14h26M12 9v11M21 9v11',
  METRIC: 'M3 4h26v16H3z M8 10h2v6 M15 15l4-4 3 2 4-5',
  BAR: 'M5 20V9h4v11zM14 20V4h4v16zM23 20v-7h4v7z',
  HORIZONTAL: 'M3 4h24v3H3z M3 11h14v3H3z M3 18h20v3H3z',
  STACK: 'M6 20V6h7v14z M19 20V2h7v18z M6 13h7M19 9h7',
  PERCENT: 'M6 20V3h7v17z M19 20V3h7v17z M6 13h7M19 9h7',
  COMBO: 'M4 20v-7h5v7zM14 20V9h5v11zM24 20v-5h5v5zM2 9l11-5 8 4 9-5',
  DUAL: 'M2 3v18h28V3M8 17v-5h4v5zM18 17V9h4v8zM6 8l6-4 7 2 7-4',
  LINE: 'M2 18l9-11 7 7L30 3',
  AREA: 'M2 18l9-11 7 7L30 3v17H2Z',
  PIE: 'M15 3a9 9 0 1 0 9 10h-9z M18 2v8h8a9 9 0 0 0-8-8z',
  CARD: 'M2 3h28v18H2z M6 8h9M6 15h6M17 16l4-5 3 2 3-5',
  FLIP: 'M3 3h12v18H3z M17 3h12v18H17zM3 12h26 M8 8h2v8 M22 8h2v8',
  DIAL: 'M5 18a12 12 0 1 1 22 0 M16 16l6-8 M14 16a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  RING: 'M16 2a10 10 0 1 1-9 6l4 2a6 6 0 1 0 5-4z',
  PROGRESS: 'M2 8h28v8H2zM5 11h13v2H5z',
  LIQUID: 'M16 2a10 10 0 1 0 .01 0M6 12q5-4 10 0t10 0M9 16q4-2 7 0t7 0',
  CHINA: 'M2 8l7-5 7 5 6-1 3-5 5 4-4 4-3 9-7 2-5-6-6-1zM9 3l2 12 5-7 7 11',
  GEO_HEAT: 'M3 8l8-5 9 5 8-2-4 12-7 3-7-7-6-1z M15 10a3 3 0 1 0 .1 0',
  FLIGHT: 'M3 18Q14-8 28 16 M28 16l-6-2m6 2-1-6 M7 19Q16 8 24 18',
  RIPPLE: 'M16 9a3 3 0 1 0 .1 0 M16 5a7 7 0 1 0 .1 0 M16 1a11 11 0 1 0 .1 0',
  CALENDAR: 'M4 5h24v16H4zM9 2v6M22 2v6M4 10h24M9 15h2M15 15h2M21 15h2',
  MATRIX: 'M5 3h22v18H5zM5 9h22M5 15h22M12 3v18M20 3v18M12 9l8 6',
  RANK: 'M3 4h25v3H3zM3 11h18v3H3zM3 18h10v3H3z',
  ROSE: 'M16 12V2a10 10 0 0 1 10 10zM16 12v8a8 8 0 0 1-8-8zM16 12h6a6 6 0 0 1-6 6zM16 12h-5a5 5 0 0 1 5-5z',
  SUNBURST:
    'M16 2a10 10 0 1 1-.1 0 M16 6a6 6 0 1 1-.1 0 M16 2v10l9 4 M16 12l-8 6',
  SANKEY:
    'M3 3v18M29 3v18M3 5C17 5 15 17 29 17M3 9C17 9 15 21 29 21M3 20C17 20 15 4 29 4',
  NETWORK:
    'M16 2a3 3 0 1 0 .1 0 M6 15a3 3 0 1 0 .1 0 M26 15a3 3 0 1 0 .1 0 M8 15l6-8m4 0 6 8 M9 18h14',
  STEP: 'M2 20h7v-8h9V7h6V3h6',
  BOX: 'M6 7h7v10H6zM19 4h7v10h-7zM6 12h7M19 10h7M9 3v4m0 10v4M22 1v3m0 10v4',
  SCATTER: 'M4 18h2m2-6h2m4 3h2m1-7h2m2 4h2m1-8h2',
  BUBBLE: 'M8 5a4 4 0 1 0 .1 0 M16 14a3 3 0 1 0 .1 0 M24 3a5 5 0 1 0 .1 0',
  RADAR: 'M16 2l11 8-4 11H9L5 10z M16 6l8 5-7 6-6 1-3-8z',
  FUNNEL: 'M3 3h26l-4 5H7z M9 11h14l-3 4h-8zM14 18h4l-2 3z',
  WATERFALL: 'M3 20V10h5v10zM8 10h3v-6h5v6zM16 4h3v7h5V4zM24 11h5v9h-5z',
  TREEMAP: 'M3 3h26v18H3z M15 3v18M15 12h14M22 12v9',
};
glyphs.GAUGE = glyphs.DIAL!;
glyphs.HEATMAP = glyphs.MATRIX!;
glyphs.MAP = glyphs.CHINA!;
const groups: Record<string, Record<string, string>> = {
  基础: {
    TABLE: '明细表格',
    METRIC: '指标卡片',
    BAR: '柱状图',
    LINE: '折线图',
    PIE: '饼图',
  },
  指标: {},
  地图: {},
  热力: {},
  对比: {
    HORIZONTAL: '横向条形',
    STACK: '堆叠柱',
    PERCENT: '百分比堆叠',
    COMBO: '柱线组合',
    DUAL: '柱线双轴',
  },
  趋势: { AREA: '面积图' },
  占比: {},
  关系: {},
  统计: {},
};
for (const [key, [name, group]] of Object.entries(kinds))
  groups[group]![key] = name;
for (const [key, [name]] of Object.entries(extendedPlots)) {
  const category: Record<string, string> = {
    MAP: '地图',
    GAUGE: '指标',
    HEATMAP: '热力',
    TREEMAP: '占比',
    FUNNEL: '占比',
    WATERFALL: '对比',
  };
  const group = category[key] ?? '统计';
  groups[group]![key] = name;
}

// 通用修改入口保留“未配置”的默认语义，清空数字时不提交 null。
const fields = computed(() =>
  props.dataset ? projectionOptions(props.dataset, props.catalog) : [],
);
const names = computed(() => roles(style.value));
function update(key: keyof VisualStyle, value?: string | number | boolean) {
  if (props.disabled) return;
  const next = { ...style.value };
  if (value === undefined || value === '') delete next[key];
  else Object.assign(next, { [key]: value });

  // 切换同比/环比时按角色保留原绑定，避免把环比值挪作同比。
  if (key === 'yoy' || key === 'mom') {
    const selected = chart.value.selectedFields ?? [];
    const order = roles(next).map(
      (name) => selected[names.value.indexOf(name)] ?? '',
    );
    const fallback = visualProjection(
      next,
      fields.value.filter((field) => !order.includes(field.id)),
    );
    const unused = fallback.filter(Boolean);
    chart.value.selectedFields = order.map((id) => id || unused.shift() || '');
  }
  chart.value.visual = next;
}
function assignField(index: number, value: string) {
  const selected = names.value.map(
    (_, i) => chart.value.selectedFields?.[i] ?? '',
  );
  const other = selected.indexOf(value);
  if (value && other !== -1) selected[other] = selected[index] ?? '';
  selected[index] = value;
  chart.value.selectedFields = selected;
}

// 使用与服务端相同的数值范围，省略时由运行组件采用类型默认值。
type Control = [
  keyof VisualStyle,
  string,
  number,
  number,
  number | undefined,
  number?,
];
const controls = computed(() => {
  const list: Control[] = [];
  const key = mode.value;
  if (['DIAL', 'RING', 'PROGRESS', 'LIQUID'].includes(key))
    list.push(
      ['min', '最小值', -1e15, 1e15, 0, 0],
      ['max', '最大值', -1e15, 1e15, 100, 0],
    );
  if (key === 'FLIP') list.push(['digits', '最少位数', 1, 24, 1]);
  if (bars.value)
    list.push(['barWidth', '柱宽', 0, 200, key === 'RANK' ? 28 : undefined, 0]);
  if (bars.value && key !== 'RANK')
    list.push(['barGap', '柱间距 (%)', 0, 200, 30, 0]);
  if (bars.value || key === 'ROSE')
    list.push([
      'radius',
      '圆角',
      0,
      64,
      ['RANK', 'ROSE'].includes(key) ? 4 : 0,
      0,
    ]);
  if (key === 'RANK') list.push(['limit', '排名条数', 1, 100, 10]);
  if (key === 'CALENDAR')
    list.push(['year', '日历年份', 1900, 2200, undefined]);
  if (key === 'FLIGHT') list.push(['trail', '拖尾长度', 0, 1, 0.32, 0.01]);
  if (key === 'FLIGHT' || key === 'STEP')
    list.push(['lineWidth', '线宽', 0.1, 20, key === 'STEP' ? 3 : 2, 0.1]);
  if (key === 'FLIGHT' || key === 'RIPPLE')
    list.push(['rippleSpeed', '涟漪周期 (秒)', 0.1, 20, 3, 0.1]);
  if (
    scatter.value ||
    ['FLIGHT', 'GEO_HEAT', 'RIPPLE', 'NETWORK'].includes(key)
  )
    list.push([
      'pointSize',
      '点大小',
      0,
      64,
      (
        { FLIGHT: 6, GEO_HEAT: 25, NETWORK: 22, RIPPLE: 17 } as Record<
          string,
          number
        >
      )[key],
      0,
    ]);
  return list;
});
const timing = computed<Control[]>(() => [
  ['duration', '动画时长', 100, 60000, defaultDuration(mode.value)],
  ['delay', '动画延迟', 0, 60000, 0],
]);
function numberChange(
  [key, , min, max, fallback, step]: Control,
  input: HTMLInputElement,
) {
  const n = input.valueAsNumber;
  const value = Number.isFinite(n)
    ? Math.max(min, Math.min(max, step === undefined ? Math.round(n) : n))
    : undefined;
  update(key, value);
  input.value = String(value ?? fallback ?? '');
}
const flags = { yoy: '同比', mom: '环比', trend: '趋势线' };
const triggers = {
  onRefresh: '刷新时播放',
  onSwitch: '切换时播放',
  loop: '循环播放',
};
const textFields = { prefix: '前缀', unit: '单位', suffix: '后缀' };
const iconNames = {
  money: '金额',
  orders: '订单',
  users: '用户',
  trend: '趋势',
  target: '目标',
};
function textChange(key: keyof VisualStyle, input: HTMLInputElement) {
  input.value = input.value.replace(/[<>]/g, '').slice(0, 48);
  update(key, input.value);
}
</script>

<template>
  <fieldset class="visual" :disabled="disabled">
    <!-- 按用途浏览缩略图，图表类型下拉仍支持键盘搜索。 -->
    <div class="gallery" aria-label="图表库">
      <section v-for="(items, group) in groups" :key="group">
        <strong>{{ group }}</strong>
        <div>
          <button
            v-for="(title, key) in items"
            :key="key"
            type="button"
            :aria-pressed="mode === key"
            :data-visual-kind="key"
            @click="emit('choose', key)"
          >
            <svg viewBox="0 0 32 24" aria-hidden="true">
              <path :d="glyphs[key]" />
            </svg>
            {{ title }}
          </button>
        </div>
      </section>
    </div>

    <!-- 角色顺序与后端授权投影一致；同一字段改选时交换位置。 -->
    <template v-if="style.kind">
      <div v-if="dataset" class="line">
        <strong>展示字段</strong>
        <label v-for="(name, i) in names" :key="name"
          >{{ name }}
          <select
            :aria-label="name"
            :value="chart.selectedFields?.[i] ?? ''"
            @change="assignField(i, ($event.target as HTMLSelectElement).value)"
          >
            <option value="">
              {{
                i >= visualValueStart(style) ? '请选择数值字段' : '请选择字段'
              }}
            </option>
            <option
              v-for="field in fields.filter(
                (f) => i < visualValueStart(style) || f.numeric,
              )"
              :key="field.id"
              :value="field.id"
            >
              {{ field.label }}
            </option>
          </select>
        </label>
      </div>
      <small v-else>关联数据集后可选择{{ names.join('、') }}。</small>
      <small v-if="mode === 'RANK'"
        >按数据集返回顺序展示，请先按数值降序排列。</small
      >
      <small v-if="mode === 'CALENDAR'">日期请使用年-月-日格式。</small>
    </template>

    <!-- 指标口径由数据集提供，趋势线按返回顺序绘制。 -->
    <div v-if="metric || mode === 'METRIC'" class="line">
      <label
        >图标<select
          aria-label="图标"
          :value="style.icon ?? ''"
          @change="update('icon', ($event.target as HTMLSelectElement).value)"
        >
          <option value="">无</option>
          <option v-for="(label, key) in iconNames" :key="key" :value="key">
            {{ label }}
          </option>
        </select></label
      >
      <label v-for="(label, key) in textFields" :key="key"
        >{{ label
        }}<input
          type="text"
          :aria-label="label"
          :value="style[key]"
          maxlength="48"
          @input="textChange(key, $event.target as HTMLInputElement)"
      /></label>
      <label v-if="mode === 'FLIP'"
        >翻牌方向<select
          aria-label="翻牌方向"
          :value="style.flipDirection ?? 'UP'"
          @change="
            update('flipDirection', ($event.target as HTMLSelectElement).value)
          "
        >
          <option value="UP">向上</option>
          <option value="DOWN">向下</option>
        </select></label
      >
      <template v-if="metric">
        <label v-for="(label, key) in flags" :key="key"
          ><input
            type="checkbox"
            :checked="style[key]"
            :aria-label="label"
            @change="update(key, ($event.target as HTMLInputElement).checked)"
          />{{ label }}</label
        >
        <small v-if="style.trend">按返回顺序绘制，显示最后一行指标。</small>
      </template>
    </div>

    <!-- 专属参数和配色。 -->
    <template v-if="mode !== 'TABLE' && mode !== 'DECORATION'">
      <div class="line">
        <template v-if="mode === 'FLIGHT'">
          <label
            >中心地区<input
              type="text"
              :value="style.center"
              aria-label="中心地区"
              maxlength="48"
              placeholder="北京"
              @input="textChange('center', $event.target as HTMLInputElement)"
          /></label>
          <label
            >飞线方向<select
              aria-label="飞线方向"
              :value="style.direction ?? 'IN'"
              @change="
                update('direction', ($event.target as HTMLSelectElement).value)
              "
            >
              <option value="IN">汇入</option>
              <option value="OUT">发出</option>
            </select></label
          >
        </template>
        <label v-for="c in controls" :key="c[0]"
          >{{ c[1]
          }}<input
            type="number"
            :aria-label="c[1]"
            :min="c[2]"
            :max="c[3]"
            :step="c[5] === 0 ? 'any' : (c[5] ?? 1)"
            :value="style[c[0]] ?? c[4]"
            placeholder="自动"
            @change="numberChange(c, $event.target as HTMLInputElement)"
        /></label>
        <label v-if="mode !== 'WATERFALL'"
          >主色<input
            type="color"
            aria-label="图表主色"
            :value="
              style.color ||
              (map ? '#4156c9' : style.kind ? '#5164d6' : '#6d5df5')
            "
            @input="update('color', ($event.target as HTMLInputElement).value)"
        /></label>
        <label v-if="(bars && mode !== 'RANK') || line || scatter"
          ><input
            type="checkbox"
            aria-label="渐变色"
            :checked="style.gradient"
            @change="
              update('gradient', ($event.target as HTMLInputElement).checked)
            "
          />渐变色</label
        >
        <label
          v-if="
            (style.gradient && (bars || line || scatter)) ||
            style.kind ||
            mode === 'METRIC'
          "
          >辅助色<input
            type="color"
            aria-label="图表辅助色"
            :value="
              style.endColor ||
              (map ? '#14b8a6' : style.kind && !metric ? '#33c6ac' : '#21bca6')
            "
            @input="
              update('endColor', ($event.target as HTMLInputElement).value)
            "
        /></label>
      </div>
      <!-- 动画使用毫秒，关闭后保留已设参数。 -->
      <div class="line motion">
        <label
          ><input
            type="checkbox"
            aria-label="开启动画"
            :checked="style.enabled !== false"
            @change="
              update('enabled', ($event.target as HTMLInputElement).checked)
            "
          />开启动画</label
        >
        <template v-if="style.enabled !== false">
          <label v-for="(label, key) in triggers" :key="key"
            ><input
              type="checkbox"
              :aria-label="label"
              :checked="
                style[key] ??
                (key !== 'loop' || ['FLIGHT', 'RIPPLE'].includes(mode))
              "
              @change="update(key, ($event.target as HTMLInputElement).checked)"
            />{{ label }}</label
          >
          <button type="button" class="replay" @click="emit('replay')">
            重播动画
          </button>
        </template>
      </div>
      <div v-if="style.enabled !== false" class="line">
        <label v-for="c in timing" :key="c[0]"
          >{{ c[1] }} (毫秒)<input
            type="number"
            :aria-label="c[1]"
            :min="c[2]"
            :max="c[3]"
            :value="style[c[0]] ?? c[4]"
            @change="numberChange(c, $event.target as HTMLInputElement)"
        /></label>
        <label
          >动画效果<select
            aria-label="动画效果"
            :value="style.effect ?? 'AUTO'"
            @change="
              update('effect', ($event.target as HTMLSelectElement).value)
            "
          >
            <option value="AUTO">类型默认</option>
            <option value="FADE">淡入</option>
            <option value="GROW">增长</option>
          </select></label
        >
        <label
          >缓动<select
            aria-label="缓动"
            :value="style.easing ?? 'cubicOut'"
            @change="
              update('easing', ($event.target as HTMLSelectElement).value)
            "
          >
            <option value="cubicOut">平滑减速</option>
            <option value="linear">匀速</option>
            <option value="cubicInOut">缓入缓出</option>
            <option value="bounceOut">回弹</option>
          </select></label
        >
      </div>
    </template>
  </fieldset>
</template>

<style scoped>
/* 图库限高，选中状态与焦点沿用主题色。 */
.visual {
  display: grid;
  min-width: 0;
  gap: 0.65rem;
}
.gallery {
  overflow: auto;
  max-height: 14rem;
  border: 1px solid hsl(var(--border));
  border-radius: 0.5rem;
  padding: 0.4rem;
}
.gallery section {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.2rem;
}
.gallery strong {
  flex: none;
  padding: 0.5rem;
  color: hsl(var(--muted-foreground));
}
.gallery section div {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}
.gallery button {
  width: 6.15rem;
  display: grid;
  justify-items: center;
  padding: 0.35rem 0;
  gap: 0.25rem;
  font-size: 0.78rem;
  border-radius: 0.4rem;
  border: 1px solid transparent;
}
.gallery svg {
  width: 2.2rem;
  height: 1.65rem;
  stroke: currentColor;
  color: hsl(var(--primary));
  fill: hsl(var(--primary) / 0.13);
  stroke-width: 1.6;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.gallery button:hover,
.gallery button[aria-pressed='true'] {
  background: hsl(var(--primary) / 0.08);
  color: hsl(var(--primary));
}
.gallery button[aria-pressed='true'] {
  border-color: currentColor;
}

/* 窄窗口换行保留所有设置。 */
.line,
label {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}
.line {
  flex-wrap: wrap;
  gap: 0.6rem 1rem;
}
input,
select,
.replay {
  background: hsl(var(--background));
  border: 1px solid hsl(var(--border));
  border-radius: 0.35rem;
  padding: 0.3rem;
  height: 2rem;
  max-width: 12rem;
}
input {
  width: 6rem;
}
input[type='checkbox'] {
  accent-color: hsl(var(--primary));
  width: 1rem;
  height: 1rem;
}
input[type='color'] {
  width: 2.5rem;
  padding: 0.12rem;
}
.motion {
  border-top: 1px solid hsl(var(--border));
  padding-top: 0.5rem;
}
.replay {
  color: hsl(var(--primary));
  padding-inline: 0.75rem;
  border-color: currentColor;
}
small {
  color: hsl(var(--muted-foreground));
}
</style>
