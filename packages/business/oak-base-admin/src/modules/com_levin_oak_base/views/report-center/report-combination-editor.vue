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
  sameReportSource,
  pruneQueryInputs,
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
    (item) =>
      item.id !== props.component.id &&
      eligibleTable(item) &&
      (!item.queryOnly || item.id === props.component.combine?.source) &&
      sameReportSource(props.design, props.component.dataset, item.dataset),
  ),
);
const datasets = computed(() =>
  props.design.datasets.filter(
    (d) =>
      d.fields.length > 0 &&
      sameReportSource(props.design, props.component.dataset, d.id),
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
// 纯查询来源只引用数据集和共享筛选绑定，不创建可请求明细的图表。
function chooseSource(value: string) {
  if (props.disabled) return;
  let id = value;
  if (value.startsWith('dataset:')) {
    const d = datasets.value.find((item) => item.id === value.slice(8));
    if (!d || props.design.components.length >= 100) return;
    let n = 1;
    while (props.design.components.some((c) => c.id === 'query' + n)) n++;
    id = 'query' + n;
    // 旧版本的共享绑定保存在图表，禁止继承任一图表的私有条件。
    const bindings = { ...d.parameterBindings };
    if (!d.parameterBindings) {
      const charts = props.design.components.filter(
        (c) => c.dataset === d.id && !c.queryOnly,
      );
      for (const [key, value] of Object.entries(charts[0]?.bindings ?? {})) {
        if (
          charts.every((c) => c.bindings[key] === value) &&
          props.design.parameters.some((p) => p.key === value && !p.owner)
        )
          bindings[key] = value;
      }
    }
    props.design.components.push({
      id,
      queryOnly: true,
      dataset: d.id,
      type: 'TABLE',
      bindings,
      title: (d.title || d.id).slice(0, 128),
      position: { x: 0, y: 0, width: 1, height: 1 },
    });
  }
  const mode = spec.value?.mode;
  reset(
    id,
    !mode || mode === 'LOCAL'
      ? left.value.length < 2
        ? 'INTERSECT'
        : 'LEFT'
      : mode,
  );
  pruneQueryInputs(props.design);
}
function reset(id: string, mode: ReportCombination['mode']) {
  if (props.disabled) return;
  const steps = spec.value?.steps;
  if (mode === 'LOCAL') mode = 'LEFT';
  const source = props.design.components.find(
    (c) =>
      c.id === id &&
      c.id !== props.component.id &&
      eligibleTable(c) &&
      sameReportSource(props.design, props.component.dataset, c.dataset),
  );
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
      (eligibleTable(component) && (choices.length || datasets.length))
    "
    class="mt-3 rounded border p-3"
  >
    <summary>组合报表数据或其他图表</summary>
    <fieldset class="mt-2 grid gap-2" :disabled="disabled">
      <label
        >选择来源
        <select
          aria-label="组合数据来源"
          :value="local ? '' : spec?.source || ''"
          @change="chooseSource(($event.target as HTMLSelectElement).value)"
        >
          <option value="">不组合</option>
          <optgroup label="报表数据（无需单独展示）">
            <option
              v-for="d in datasets"
              :key="d.id"
              :value="'dataset:' + d.id"
              :disabled="design.components.length >= 100"
            >
              {{ d.title || d.id }}
            </option>
          </optgroup>
          <option v-for="item in choices" :key="item.id" :value="item.id">
            {{ item.queryOnly ? '报表数据' : '图表' }} · {{ item.title }}
          </option>
        </select>
      </label>
      <small class="text-muted-foreground"
        >选择报表数据时，只使用其查询条件和统计结果，不在页面添加图表。只列出同一数据源的选项。</small
      >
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
          在同一数据源内组合全部结果。配置的前几名仍按原统计范围生效。{{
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
