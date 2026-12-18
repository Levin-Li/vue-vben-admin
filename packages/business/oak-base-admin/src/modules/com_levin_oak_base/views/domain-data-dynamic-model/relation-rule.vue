<script setup lang="ts">
import type { CandidateRule } from '../data-model-record/relations';
import { actorLabels, newMatch } from '../data-model-record/relations';
import { Button, Select } from 'ant-design-vue';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();
type Choice = { value: string; label: string };
const props = defineProps<{
  rule: CandidateRule;
  columns: Choice[];
  fields: Choice[];
  depth: number;
}>();
defineEmits<{ remove: [] }>();
function group(mode: 'AND' | 'OR' | 'NOT') {
  props.rule.children?.push({ mode, children: [newMatch()] });
}
</script>
<template>
  <div class="my-2 flex flex-wrap items-center gap-2">
    <template v-if="rule.mode === 'MATCH'">
      <Select
        v-bind="selectViewport.select"
        v-model:value="rule.field"
        placeholder="筛选内容"
        class="w-40"
        :options="columns"
      />
      <Select
        v-bind="selectViewport.select"
        :value="rule.source"
        class="w-36"
        :options="[
          { value: 'VALUE', label: '等于指定值' },
          { value: 'FIELD', label: '跟随表单' },
          { value: 'ACTOR', label: '当前登录人' },
        ]"
        @change="
          (v) => {
            rule.ref = undefined;
            rule.values = v === 'VALUE' ? [] : undefined;
            rule.source = v as CandidateRule['source'];
          }
        "
      />
      <Select
        v-bind="selectViewport.select"
        v-if="rule.source === 'VALUE'"
        v-model:value="rule.values"
        mode="tags"
        class="min-w-48 flex-1"
        :token-separators="[',', '，']"
        placeholder="输入后回车，多个值任选其一"
      />
      <Select
        v-bind="selectViewport.select"
        v-else
        v-model:value="rule.ref"
        class="min-w-48 flex-1"
        :options="
          rule.source === 'FIELD'
            ? fields
            : Object.entries(actorLabels).map(([value, label]) => ({
                value,
                label,
              }))
        "
        placeholder="请选择取值"
      />
    </template>
    <template v-else-if="rule.mode === 'NOT'"
      ><strong>排除以下条件</strong></template
    >
    <template v-else>
      <Select
        v-bind="selectViewport.select"
        v-model:value="rule.mode"
        class="w-32"
        :options="[
          { value: 'AND', label: '全部满足' },
          { value: 'OR', label: '满足任一' },
        ]"
      />
      <Button v-if="depth < 6" @click="rule.children?.push(newMatch())"
        >添加条件</Button
      >
      <Button v-if="depth < 5" @click="group('OR')">添加分组</Button>
      <Button v-if="depth < 5" @click="group('NOT')">添加排除条件</Button>
      <Button
        v-if="depth < 4"
        @click="
          rule.children?.push({
            mode: 'NOT',
            children: [{ mode: 'AND', children: [newMatch()] }],
          })
        "
        >排除一组</Button
      >
    </template>
    <Button type="link" danger @click="$emit('remove')">{{
      depth === 1 ? '清空筛选' : '移除'
    }}</Button>
    <div v-if="rule.children" class="w-full border-l pl-3">
      <RelationRule
        v-for="(child, i) in rule.children"
        :key="i"
        :rule="child"
        :columns="columns"
        :fields="fields"
        :depth="depth + 1"
        @remove="
          rule.mode === 'NOT' ? $emit('remove') : rule.children?.splice(i, 1)
        "
      />
    </div>
  </div>
</template>
