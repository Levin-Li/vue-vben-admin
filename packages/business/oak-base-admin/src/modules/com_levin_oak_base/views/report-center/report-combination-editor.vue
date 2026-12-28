<script setup lang="ts">
import ReportBusinessEditor from './report-business-editor.vue';
import type {
  ReportComponent,
  ReportPageDesign,
  ReportSourceCatalog,
} from '../../api/report-definition-management-service';
import type { ReportCombination } from './report-combinations';
import { computed } from 'vue';
import {
  combinationModes,
  eligibleTable,
  outputColumns,
} from './report-combinations';
const emit = defineEmits<{ preview: [number] }>();
const props = defineProps<{
  design: ReportPageDesign;
  component: ReportComponent;
  disabled?: boolean;
  canPreview?: boolean;
  catalogFor?: (component: ReportComponent) => ReportSourceCatalog;
}>();
const choices = computed(() =>
  props.design.components.filter(
    (item) => item.id !== props.component.id && eligibleTable(item),
  ),
);
const spec = computed(() => props.component.combine);
const local = computed(() => spec.value?.mode === 'LOCAL');
const membership = computed(() =>
  ['INTERSECT', 'EXCLUDE'].includes(spec.value?.mode ?? ''),
);
const union = computed(() => spec.value?.mode.startsWith('UNION'));
function labels(c: ReportComponent) {
  const dataset = props.design.datasets.find((d) => d.id === c.dataset);
  const catalog = props.catalogFor?.(c);
  return outputColumns(props.design, c).map((fallback, i) => {
    const f = c.selectedFields
      ? dataset?.fields.find((item) => item.fieldId === c.selectedFields?.[i])
      : dataset?.fields[i];
    if (!f || f.title) return fallback;
    const meta = catalog?.sources
      .find((s) => s.id === f.source)
      ?.fields.find((m) => m.id === f.name);
    const stat = {
      COUNT: '计数',
      UNIQUE: '去重计数',
      AVG: '平均值',
      MAX: '最大值',
      MIN: '最小值',
      SUM: '合计',
      NONE: '',
      CALC: '计算值',
    }[f.aggregation];
    return (meta?.title || fallback) + (stat ? '（' + stat + '）' : '');
  });
}
const left = computed(() => labels(props.component));
const right = computed(() => {
  const c = choices.value.find((item) => item.id === spec.value?.source);
  return c ? labels(c) : [];
});
function reset(id: string, mode: ReportCombination['mode']) {
  if (props.disabled) return;
  const steps = spec.value?.steps;
  if (mode === 'LOCAL') mode = 'LEFT';
  const source = choices.value.find((c) => c.id === id);
  if (!source) {
    if (steps)
      props.component.combine = {
        mode: 'LOCAL',
        source: props.component.id,
        steps,
        keys: [],
        columns: [],
      };
    else delete props.component.combine;
    return;
  }
  const width = outputColumns(props.design, source).length;
  const row = (i: number) => ({ left: i, right: i < width ? i : 0 });
  const append = mode.startsWith('UNION');
  if (mode === 'DESCENDANTS') {
    props.component.combine = {
      steps,
      mode,
      source: id,
      keys: [row(0)],
      columns: [],
      tree: { parent: 1, root: '' },
    };
    return;
  }
  props.component.combine = {
    steps,
    mode,
    source: id,
    keys: append ? [] : [row(0)],
    columns: ['INTERSECT', 'EXCLUDE'].includes(mode)
      ? []
      : append
        ? left.value.map((_, i) => row(i))
        : left.value.length > 1
          ? [row(1)]
          : [],
  };
}
function add(which: 'keys' | 'columns') {
  const config = spec.value;
  if (!config || props.disabled) return;
  const used = new Set(
    [...config.keys, ...config.columns].map((pair) => pair.left),
  );
  const index = left.value.findIndex((_, i) => !used.has(i));
  if (index >= 0)
    config[which].push({
      left: index,
      right: index < right.value.length ? index : 0,
    });
}
</script>
<template>
  <details
    v-if="
      (component.combine && !local) ||
      (eligibleTable(component) && choices.length)
    "
    class="mt-3 rounded border p-3"
  >
    <summary>组合其他图表的数据</summary>
    <fieldset class="mt-2 grid gap-2" :disabled="disabled">
      <label
        >来源表格
        <select
          aria-label="来源表格"
          :value="local ? '' : spec?.source || ''"
          @change="
            reset(
              ($event.target as HTMLSelectElement).value,
              spec?.mode || 'LEFT',
            )
          "
        >
          <option value="">不组合</option>
          <option v-for="item in choices" :key="item.id" :value="item.id">
            {{ item.title }}
          </option>
        </select>
      </label>
      <template v-if="spec && !local">
        <label
          >组合方式
          <select
            aria-label="组合方式"
            :value="spec.mode"
            @change="
              reset(
                spec.source,
                ($event.target as HTMLSelectElement)
                  .value as ReportCombination['mode'],
              )
            "
          >
            <option
              v-for="(label, mode) in combinationModes"
              :hidden="mode === 'LOCAL'"
              :key="mode"
              :value="mode"
            >
              {{ label }}
            </option>
          </select>
        </label>
        <p class="text-muted-foreground text-sm">
          参与的图表必须完整返回，超过一页请先分组或缩小范围。{{
            union
              ? '逐列指定追加内容。'
              : membership
                ? '按标识判断是否出现，来源重复不会增加当前行数。'
                : '多项条件必须同时匹配。填充列会替换目标列的值，未匹配时留空。'
          }}
        </p>
        <div v-if="spec.tree" class="grid gap-2">
          <label
            >根组织标识
            <input
              v-model.trim="spec.tree.root"
              maxlength="128"
              placeholder="请输入来源表内的组织标识"
          /></label>
          <label
            >来源表的上级组织标识
            <select v-model="spec.tree.parent">
              <option
                v-for="(name, index) in right"
                :key="index"
                :value="index"
              >
                {{ name }}
              </option>
            </select>
          </label>
        </div>
        <div
          v-for="section in ['keys', 'columns'] as const"
          :key="section"
          v-show="section === 'columns' ? !spec.tree && !membership : !union"
          class="grid gap-2"
        >
          <strong>{{ section === 'keys' ? '匹配条件' : '列对应' }}</strong>
          <div
            v-for="(pair, i) in spec[section]"
            :key="i"
            class="flex flex-wrap items-center gap-2"
          >
            <select v-model="pair.left" aria-label="目标列" :disabled="union">
              <option v-for="(name, index) in left" :key="index" :value="index">
                {{ name }}
              </option>
            </select>
            {{ section === 'keys' ? '等于' : '取自' }}
            <select v-model="pair.right" aria-label="来源列">
              <option
                v-for="(name, index) in right"
                :key="index"
                :value="index"
              >
                {{ name }}
              </option>
            </select>
            <select
              v-if="section === 'columns' && !union"
              v-model="pair.aggregate"
              aria-label="先汇总再关联"
            >
              <option :value="undefined">唯一匹配</option>
              <option value="SUM">合计</option>
              <option value="MIN">最小值</option>
              <option value="MAX">最大值</option>
              <option value="COUNT">非空计数</option>
            </select>
            <button
              v-if="!union && !spec.tree"
              type="button"
              class="text-destructive"
              @click="spec[section].splice(i, 1)"
            >
              移除
            </button>
          </div>
          <button
            v-if="!union && !spec.tree"
            type="button"
            class="text-primary text-left"
            :disabled="
              spec.keys.length + spec.columns.length >= left.length ||
              (section === 'keys' && spec.keys.length >= 8)
            "
            @click="add(section)"
          >
            {{ section === 'keys' ? '添加匹配条件' : '添加填充列' }}
          </button>
        </div>
      </template>
    </fieldset>
  </details>
  <ReportBusinessEditor
    @preview="emit('preview', $event)"
    v-if="eligibleTable(component)"
    :component="component"
    :columns="left"
    :can-preview="canPreview"
    :disabled="disabled"
  />
</template>
