<script setup lang="ts">
import { ColorPicker } from '@vben/common-ui/color-picker';
import { useChartTheme } from '../report-view/visuals/theme';
import type {
  ReportComponent,
  ReportDataset,
  ReportSourceCatalog,
} from '../../api/report-definition-management-service';
import type { SingleDisplay, SingleItemStyle, VisualStyle } from '../report-view/visuals/options';
import { computed, ref } from 'vue';
import { useVisualTheme } from '../report-view/visuals/theme-context';
import { Tooltip } from 'ant-design-vue';
import { defaultDuration, kinds, roles, singleDisplays, singleStyle } from '../report-view/visuals/options';
import ReportChartGallery from './report-chart-gallery.vue';
import {
  projectionOptions,
  rowShapeError,
  syncSingleProjection,
  visualProjection,
  visualValueStart,
} from './report-projection';

// 所有控件直接编辑当前样式草稿，统一由外层完成或取消。
// 系统主色仅用于取色器预览，确认后保留动态标识。
const systemColor = useChartTheme(() => undefined);
const props = defineProps<{
  component: ReportComponent;
  catalog: ReportSourceCatalog;
  dataset?: ReportDataset;
  disabled?: boolean;
  itemIndex?: number;
  awaitingType?: boolean;
}>();
const emit = defineEmits<{ choose: [key: string, example?:string]; replay: [] }>();
const chart = computed(() => props.component);
// 位置内嵌编辑复用统一的参数、配色和动画控件，只写当前项的覆盖值。
const selectedIndex = ref(0);
const themedVisual = useVisualTheme(() => chart.value.visual);
const style = computed<VisualStyle>(() => props.itemIndex === undefined
  ? chart.value.visual ?? {}
  : singleStyle(themedVisual.value, props.itemIndex));
const mode = computed(
  () => props.itemIndex === undefined ? style.value.kind ?? chart.value.plotMode ?? chart.value.type
    : chart.value.visual?.displays?.[props.itemIndex] ?? 'CARD',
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

// 通用修改入口保留“未配置”的默认语义，清空数字时不提交 null。
const fields = computed(() =>
  props.dataset ? projectionOptions(props.dataset, props.catalog) : [],
);
const names = computed(() => roles(style.value));

// 组合图只允许按位置设置样式，字段名称和顺序始终取自数据集。
const slots = computed(() => style.value.byRow
  ? (style.value.displays ?? []).map((display, i) => ({ label: '第' + (i + 1) + '条记录', display }))
  : (chart.value.selectedFields ?? []).map((id, index) => ({
  label: fields.value.find(field => field.id === id)?.label ?? '字段不可用',
  display: style.value.displays?.[index] ?? 'CARD',
})));
// 两种模式临时记住各自的样式，切换回按记录时不按字段个数裁剪。
let rowDisplays: SingleDisplay[] | undefined;
let fieldDisplays: SingleDisplay[] | undefined;
let rowStyles: SingleItemStyle[] | undefined;
let fieldStyles: SingleItemStyle[] | undefined;
function changeMode(byRow: boolean) {
  if (props.disabled || !!style.value.byRow === byRow) return;
  if (byRow) {
    fieldDisplays = style.value.displays;
    fieldStyles = style.value.itemStyles;
  } else {
    rowDisplays = style.value.displays;
    rowStyles = style.value.itemStyles;
  }
  selectedIndex.value = 0;
  chart.value.visual = {
    ...style.value, byRow,
    displays: byRow ? rowDisplays ?? ['CARD','CARD','CARD'] : fieldDisplays ?? [],
  };
  const saved = byRow ? rowStyles : fieldStyles;
  if (saved) chart.value.visual.itemStyles = saved;
  else delete chart.value.visual.itemStyles;
  if (props.dataset) syncSingleProjection(chart.value, props.dataset, props.catalog);
}
function resizeRows(count: number) {
  if (props.disabled || !style.value.byRow || !Number.isInteger(count) || count < 1 || count > 100) return;
  const displays = Array.from({length:count}, (_, i) => style.value.displays?.[i] ?? 'CARD');
  chart.value.visual = { ...style.value, displays };
  selectedIndex.value = Math.min(selectedIndex.value, count - 1);
  if (chart.value.visual.itemStyles) chart.value.visual.itemStyles = chart.value.visual.itemStyles.slice(0,count);
}
const visibleCount = computed(() => slots.value.filter(item => item.display !== 'HIDDEN').length);
const hasFlip = computed(() => mode.value === 'FLIP');

// 切换类型只清理该项失效的专属参数，颜色和动画等通用设置仍可复用。
function compatibleStyle(previous: SingleItemStyle, display: SingleDisplay) {
  if (display === 'HIDDEN') return {};
  const next = { ...previous };
  if (display !== 'FLIP') {
    delete next.digits;
    delete next.flipDirection;
  }
  if (!['DIAL','RING','PROGRESS','LIQUID'].includes(display)) {
    delete next.min;
    delete next.max;
  }
  if (display === 'NUMBER') delete next.icon;
  if (display === 'GAUGE') delete next.unit;
  return next;
}
function setDisplay(index: number, value: string) {
  if (props.disabled || !Object.hasOwn(singleDisplays, value)) return;
  selectedIndex.value = index;
  const displays = slots.value.map(slot => slot.display);
  displays[index] = value as SingleDisplay;
  if (displays.every(item => item === 'HIDDEN')) return;
  const next = { ...style.value, displays };
  if (next.itemStyles?.[index]) {
    next.itemStyles = [...next.itemStyles];
    next.itemStyles[index] = compatibleStyle(next.itemStyles[index]!, displays[index]!);
  }
  chart.value.visual = next;
}

// 组合图运行样式可能已解析为实际颜色；编辑时优先回显原始选择。
function selectedColor(key: 'color' | 'endColor') {
  const raw = chart.value.visual;
  const override = props.itemIndex === undefined ? undefined : raw?.itemStyles?.[props.itemIndex]?.[key];
  return override ?? raw?.[key] ?? style.value[key];
}

function update(key: keyof VisualStyle, value?: string | number | boolean) {
  if (props.disabled) return;
  if (props.itemIndex !== undefined) {
    const group = chart.value.visual;
    const index = props.itemIndex;
    if (!group?.displays?.[index]) return;
    const itemStyles = [...(group.itemStyles ?? [])];
    while (itemStyles.length <= index) itemStyles.push({});
    const entry = { ...itemStyles[index] };
    if (value === undefined || value === '') delete entry[key as keyof SingleItemStyle];
    else Object.assign(entry, { [key]: value });
    itemStyles[index] = entry;
    chart.value.visual = { ...group, itemStyles };
    return;
  }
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
  if (hasFlip.value) list.push(['digits', '最少位数', 1, 24, 1]);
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
    list.push(['lineWidth', '线宽', 0.1, 20, key === 'STEP' ? 3 : 1.5, 0.1]);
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
        { FLIGHT: 4, GEO_HEAT: 14, NETWORK: 22, RIPPLE: 9 } as Record<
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
const textFields = computed(() => mode.value === 'GAUGE'
  ? { prefix: '前缀', suffix: '后缀' }
  : { prefix: '前缀', unit: '单位', suffix: '后缀' });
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
    <template v-if="itemIndex === undefined">
      <ReportChartGallery :mode="awaitingType ? '' : mode" :disabled="disabled" @choose="(key,example) => emit('choose', key,example)" />
      <slot v-if="!awaitingType" />
    </template>

    <!-- 组合图复用同一次查询，展示方式跟随位置，隐藏不删除字段。 -->
    <section v-if="mode === 'SINGLE'" class="single-settings">
      <div class="line">
        <strong>按位置设置展示方式</strong>
        <button type="button" :aria-pressed="!style.byRow" @click="changeMode(false)">按字段</button>
        <button type="button" :aria-pressed="!!style.byRow" @click="changeMode(true)">按记录</button>
        <label v-if="!style.byRow">
          <input type="checkbox" aria-label="趋势线" :checked="style.trend"
            @change="update('trend', ($event.target as HTMLInputElement).checked)" />趋势线
        </label>
        <small v-if="!style.byRow && style.trend">按返回顺序绘制，显示最后一行指标。</small>
      </div>
      <template v-if="style.byRow">
        <div class="line">
          <label>展示方式数量
            <input type="number" min="1" max="100" aria-label="展示方式数量" :value="slots.length"
              @change="resizeRows(($event.target as HTMLInputElement).valueAsNumber)"
              @blur="($event.target as HTMLInputElement).value = String(slots.length)" />
          </label>
          <button type="button" :disabled="slots.length <= 1" @click="resizeRows(slots.length - 1)">减少一项</button>
          <button type="button" :disabled="slots.length >= 100" @click="resizeRows(slots.length + 1)">增加一项</button>
        </div>
        <small v-if="dataset && rowShapeError(fields)" class="text-destructive" role="alert">{{ rowShapeError(fields) }}</small>
        <small v-else-if="dataset">按返回顺序展示，标题取自{{ fields[0]?.label }}，数值取自{{ fields[1]?.label }}。未设置的记录使用指标卡。</small>
      </template>
      <small v-if="!dataset">请先关联数据集。</small>
      <small v-else-if="!slots.length">请在数据集中添加可用的数值指标。</small>
      <template v-else>
        <small v-if="!style.byRow">在数据集中调整指标顺序，展示方式保留在原位置。至少显示一项。</small>
        <div class="single-slots">
          <template v-for="(item, i) in slots" :key="i">
          <label class="single-slot" :class="{ selected: selectedIndex === i }"
            @click="selectedIndex = i" @focusin="selectedIndex = i">
            <small>第{{ i + 1 }}项</small>
            <Tooltip :title="item.label"><span>{{ item.label }}</span></Tooltip>
            <select
              :aria-label="'第' + (i + 1) + '项展示方式'"
              :value="item.display"
              @change="setDisplay(i, ($event.target as HTMLSelectElement).value)"
            >
              <option v-for="(title, key) in singleDisplays" :key="key" :value="key"
                :disabled="key === 'HIDDEN' && item.display !== 'HIDDEN' && visibleCount === 1">
                {{ title }}
              </option>
            </select>
          </label>
          <!-- 只展开当前项，使用同一组样式控件直接编辑，不再打开新窗口。 -->
          <section v-if="selectedIndex === i && item.display !== 'HIDDEN'" class="slot-appearance"
            :aria-label="'第' + (i + 1) + '项样式'">
            <strong>第{{ i + 1 }}项 · {{ singleDisplays[item.display] }}</strong>
            <ReportVisualSettings :component="component" :catalog="catalog" :item-index="i"
              :disabled="disabled" @replay="emit('replay')" />
          </section>
          </template>
        </div>
        <small v-if="!visibleCount" role="alert">请选择至少一个可见指标。</small>
      </template>
    </section>

    <!-- 角色顺序与后端授权投影一致；同一字段改选时交换位置。 -->
    <template v-else-if="itemIndex === undefined && style.kind">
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
    <div v-if="mode !== 'SINGLE' && (itemIndex !== undefined || metric || mode === 'METRIC')" class="line">
      <label v-if="mode !== 'NUMBER'"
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
      <label v-if="hasFlip"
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
      <template v-if="itemIndex === undefined && metric">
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
    <template v-if="mode !== 'TABLE' && mode !== 'DECORATION' && mode !== 'SINGLE'">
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
        <ColorPicker v-if="mode !== 'WATERFALL' && (itemIndex!==undefined || style.color || style.gradient)" label="图表主色"
          :model-value="selectedColor('color') || themedVisual.themeColor"
          :system-color="systemColor" hide-transparency :z-index="12000"
          :disabled="disabled" @confirm="value => update('color', value)">主色</ColorPicker>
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
        <ColorPicker
          v-if="(style.gradient && (bars || line || scatter)) || itemIndex !== undefined || style.endColor"
          label="图表辅助色" :system-color="systemColor" hide-transparency :z-index="12000"
          :model-value="selectedColor('endColor') || (map ? '#14b8a6' : style.kind && !metric ? '#33c6ac' : '#21bca6')"
          :disabled="disabled" @confirm="value => update('endColor', value)">辅助色</ColorPicker>
      </div>
      <button v-if="itemIndex===undefined && (style.color||style.endColor)" type="button" @click="update('color');update('endColor')">清除单色覆盖</button>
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
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 0.65rem;
}
/* 指标按序横排，标签在空间不足时可查看完整名称。 */
.single-settings button {
  border: 1px solid hsl(var(--border));
  border-radius: .4rem;
  padding: .3rem .65rem;
}
.single-settings button[aria-pressed='true'] {
  color: hsl(var(--primary));
  border-color: currentColor;
  background: hsl(var(--primary) / .08);
}
.single-settings button:disabled { opacity: .45; }
.single-settings, .single-slots, .single-slot {
  display: grid;
  min-width: 0;
  gap: .45rem;
}
.single-slots {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 10.5rem), 1fr));
  grid-auto-flow: row dense;
}
.single-slot {
  padding: .65rem;
  border: 1px solid hsl(var(--border));
  border-radius: .5rem;
  cursor: pointer;
}
.single-slot.selected {
  border-color: hsl(var(--primary));
  background: hsl(var(--primary) / .05);
}
.slot-appearance {
  display: grid;
  grid-column: 1 / -1;
  min-width: 0;
  gap: .6rem;
  padding: .75rem;
  border-radius: .5rem;
  background: hsl(var(--muted) / .45);
}
.single-slot span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.single-slot select {
  width: 100%;
  max-width: none;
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
