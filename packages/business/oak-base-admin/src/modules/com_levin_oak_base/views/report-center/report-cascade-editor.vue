<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import type { ReportPageDesign } from '../../api/report-definition-management-service';
import {
  boundPageParameter,
  type DatasetParameterChoice,
} from './report-filter-bindings';
import { cascadeIssue } from './report-cascade';
const props = defineProps<{
  design: ReportPageDesign;
  choices: DatasetParameterChoice[];
  disabled?: boolean;
}>();
const parent = ref(''),
  child = ref(''),
  when = ref(''),
  allow = ref<string[]>([]);
const options = computed(() =>
  props.design.parameters.filter((p) => p.type === 'ENUM' && !p.owner),
);
const label = (key: string) =>
  options.value.find((p) => p.key === key)?.title || key;
// 复用与参数绑定完全相同的枚举目录，遇到已失效绑定不猜测候选。
function candidates(key: string) {
  const item = props.choices.find(
    (c) => c.type === 'ENUM' && boundPageParameter(props.design, c) === key,
  );
  if (!item?.enumKey) return [];
  return (JSON.parse(item.enumKey) as string[]).map(
    (v) => JSON.parse(v) as [string, string],
  );
}
watch([parent, child], () => {
  when.value = '';
  allow.value = [];
});
function add() {
  if (props.disabled) return;
  const filterLayout = props.design.filterLayout ?? {
    label: 'TITLE' as const,
    direction: 'VERTICAL' as const,
  };
  const cascades = [
    ...(filterLayout.cascades ?? []),
    {
      parent: parent.value,
      child: child.value,
      when: when.value,
      allow: [...allow.value],
    },
  ];
  const issue = cascadeIssue(
    { ...props.design, filterLayout: { ...filterLayout, cascades } },
    new Map(
      options.value.map((p) => [p.key, candidates(p.key).map((c) => c[0])]),
    ),
  );
  if (issue) return message.warning(issue);
  props.design.filterLayout = { ...filterLayout, cascades };
  when.value = '';
  allow.value = [];
}
</script>
<template>
  <details v-if="options.length >= 2 || design.filterLayout?.cascades?.length">
    <summary>级联筛选</summary>
    <fieldset class="grid gap-2" :disabled="disabled">
      <small
        >先绑定两个公共选项条件。选择父值后，仅可使用对应子值。未配置的父值不提供子选项。</small
      >
      <div v-for="(rule, i) in design.filterLayout?.cascades" :key="i">
        {{ label(rule.parent) }} = {{ rule.when }} → {{ label(rule.child) }}
        {{ rule.allow.join('、') }}
        <button
          type="button"
          @click="design.filterLayout?.cascades?.splice(i, 1)"
        >
          移除对应
        </button>
      </div>
      <label
        >父条件<select v-model="parent" aria-label="父条件">
          <option value="">请选择</option>
          <option v-for="p in options" :key="p.key" :value="p.key">
            {{ label(p.key) }}
          </option>
        </select></label
      >
      <label
        >子条件<select v-model="child" aria-label="子条件">
          <option value="">请选择</option>
          <option
            v-for="p in options.filter((x) => x.key !== parent)"
            :key="p.key"
            :value="p.key"
          >
            {{ label(p.key) }}
          </option>
        </select></label
      >
      <label
        >当父值为<select v-model="when" aria-label="当父值为">
          <option value="">请选择</option>
          <option v-for="[v, t] in candidates(parent)" :key="v" :value="v">
            {{ t }}
          </option>
        </select></label
      >
      <label
        >可选子值<select multiple v-model="allow" aria-label="可选子值">
          <option v-for="[v, t] in candidates(child)" :key="v" :value="v">
            {{ t }}
          </option>
        </select></label
      >
      <button type="button" :disabled="!when || !allow.length" @click="add">
        添加对应
      </button>
    </fieldset>
  </details>
</template>
<style scoped>
select {
  margin-inline-start: 0.5rem;
  background: hsl(var(--background));
  border: 1px solid hsl(var(--border));
  border-radius: 0.25rem;
  max-width: 100%;
  padding: 0.25rem;
}
button {
  color: hsl(var(--primary));
}
</style>
