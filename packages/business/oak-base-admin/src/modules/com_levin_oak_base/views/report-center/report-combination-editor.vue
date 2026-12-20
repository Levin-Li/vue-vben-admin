<script setup lang="ts">
import type {
  ReportComponent,
  ReportPageDesign,
} from '../../api/report-definition-management-service';
import type { ReportCombination } from './report-combinations';
import { computed } from 'vue';
import {
  combinationModes,
  eligibleTable,
  outputColumns,
} from './report-combinations';
const props = defineProps<{
  design: ReportPageDesign;
  component: ReportComponent;
  disabled?: boolean;
}>();
const choices = computed(() =>
  props.design.components.filter(
    (item) => item.id !== props.component.id && eligibleTable(item),
  ),
);
const spec = computed(() => props.component.combine);
const union = computed(() => spec.value?.mode.startsWith('UNION'));
const left = computed(() => outputColumns(props.design, props.component));
const right = computed(() => {
  const c = choices.value.find((item) => item.id === spec.value?.source);
  return c ? outputColumns(props.design, c) : [];
});
function reset(id: string, mode: ReportCombination['mode']) {
  if (props.disabled) return;
  const source = choices.value.find((c) => c.id === id);
  if (!source) {
    delete props.component.combine;
    return;
  }
  const width = outputColumns(props.design, source).length;
  const row = (i: number) => ({ left: i, right: i < width ? i : 0 });
  const append = mode.startsWith('UNION');
  if (mode === 'DESCENDANTS') {
    props.component.combine = {
      mode,
      source: id,
      keys: [row(0)],
      columns: [],
      tree: { parent: 1, root: '' },
    };
    return;
  }
  props.component.combine = {
    mode,
    source: id,
    keys: append ? [] : [row(0)],
    columns: append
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
    v-if="component.combine || (eligibleTable(component) && choices.length)"
    class="mt-3 rounded border p-3"
  >
    <summary>组合其他表格的数据</summary>
    <fieldset class="mt-2 grid gap-2" :disabled="disabled">
      <label
        >来源表格
        <select
          aria-label="来源表格"
          :value="spec?.source || ''"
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
      <template v-if="spec">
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
              :key="mode"
              :value="mode"
            >
              {{ label }}
            </option>
          </select>
        </label>
        <p class="text-muted-foreground text-sm">
          两张表都要在第一页显示完整结果。{{
            union
              ? '逐列指定追加内容。'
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
          v-show="section === 'columns' ? !spec.tree : !union"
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
</template>
