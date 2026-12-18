<script setup lang="ts">
import type {
  DataModelContextVariable,
  DataModelQueryInput,
} from '../../api/data-model-service';
import type { EditableConditionNode } from './condition-tree';

import { computed } from 'vue';

import { filterCrudLocalSelectOption } from '@levin/admin-framework/framework-commons/shared/crud-local-search';
import { Button, Select } from 'ant-design-vue';

import { queryOperatorLabels } from '../domain-data-dynamic-model/field-usage';
import { canAddCondition, newCondition } from './condition-tree';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

const props = defineProps<{
  depth: number;
  inputs: DataModelQueryInput[];
  node: EditableConditionNode;
  root: EditableConditionNode;
}>();
const emit = defineEmits<{
  remove: [];
  update: [node: EditableConditionNode];
}>();
const inputOptions = computed(() =>
  props.inputs
    .filter(
      (input) =>
        props.node.type !== 'VARIABLE' ||
        (input.type === 'STRING' && input.operator === 'EQ'),
    )
    .map((input) => ({
      value: input.key,
      label: `${input.title} · ${queryOperatorLabels[input.operator]}`,
    })),
);
const variableOptions = [
  { label: '当前用户', value: 'currentUserId' },
  { label: '当前租户', value: 'currentTenantId' },
  { label: '当前组织', value: 'currentOrgId' },
  { label: '当前用户可访问的组织', value: 'authorizedOrgIds' },
];
function add(type: EditableConditionNode['type']) {
  if (props.node.type !== 'AND' && props.node.type !== 'OR') return;
  if (!canAddCondition(props.root, props.depth, type)) return;
  emit('update', {
    ...props.node,
    children: [...props.node.children, newCondition(type)],
  });
}
function setGroupType(type: unknown) {
  if (
    (type === 'AND' || type === 'OR') &&
    (props.node.type === 'AND' || props.node.type === 'OR')
  )
    emit('update', { ...props.node, type });
}
function replaceChild(index: number, child?: EditableConditionNode) {
  if (props.node.type !== 'AND' && props.node.type !== 'OR') return;
  const children = [...props.node.children];
  if (child) children[index] = child;
  else children.splice(index, 1);
  emit('update', { ...props.node, children });
}
function replaceNotChild(child: EditableConditionNode) {
  if (props.node.type === 'NOT') emit('update', { type: 'NOT', child });
}
function setKey(key: unknown) {
  if (typeof key !== 'string') return;
  if (props.node.type === 'PARAM') emit('update', { type: 'PARAM', key });
  if (props.node.type === 'VARIABLE') emit('update', { ...props.node, key });
}
function setSource(type: unknown) {
  const current = props.node;
  if (current.type !== 'PARAM' && current.type !== 'VARIABLE') return;
  if (type === 'PARAM') emit('update', { type: 'PARAM', key: current.key });
  if (type === 'VARIABLE') {
    const input = props.inputs.find((item) => item.key === current.key);
    emit('update', {
      type: 'VARIABLE',
      key:
        input?.type === 'STRING' && input.operator === 'EQ' ? current.key : '',
      variable: 'currentUserId',
    });
  }
}
function setVariable(variable: unknown) {
  if (
    props.node.type !== 'VARIABLE' ||
    !variableOptions.some((item) => item.value === variable)
  )
    return;
  emit('update', {
    ...props.node,
    variable: variable as DataModelContextVariable,
  });
}
</script>

<template>
  <div class="condition-node rounded border border-gray-200 p-2">
    <!-- 逻辑组只保存接口定义中的参数关系。 -->
    <template v-if="node.type === 'AND' || node.type === 'OR'">
      <div class="mb-2 flex flex-wrap items-center gap-2">
        <Select
          v-bind="selectViewport.select"
          aria-label="组内条件"
          :value="node.type"
          class="w-28"
          :options="[
            { label: '全部满足', value: 'AND' },
            { label: '满足任一', value: 'OR' },
          ]"
          @update:value="setGroupType"
        />
        <Button
          size="small"
          :disabled="!canAddCondition(root, depth)"
          @click="add('PARAM')"
        >
          添加条件
        </Button>
        <Button
          size="small"
          :disabled="depth >= 5 || !canAddCondition(root, depth)"
          @click="add('AND')"
        >
          添加分组（全部满足）
        </Button>
        <Button
          size="small"
          :disabled="depth >= 5 || !canAddCondition(root, depth)"
          @click="add('OR')"
        >
          添加分组（满足任一）
        </Button>
        <Button
          size="small"
          :disabled="depth >= 5 || !canAddCondition(root, depth)"
          @click="add('NOT')"
        >
          添加排除条件
        </Button>
        <Button v-if="depth > 1" size="small" danger @click="emit('remove')">
          删除组
        </Button>
      </div>
      <div class="flex flex-col gap-2 border-l-2 border-gray-200 pl-3">
        <ConditionNodeEditor
          v-for="(child, index) in node.children"
          :key="index"
          :node="child"
          :root="root"
          :depth="depth + 1"
          :inputs="inputs"
          @remove="replaceChild(index)"
          @update="replaceChild(index, $event)"
        />
      </div>
    </template>
    <!-- 非节点只能包裹一项，服务端仍独立约束可信范围。 -->
    <template v-else-if="node.type === 'NOT'">
      <div class="mb-2 flex flex-wrap items-center gap-2">
        <strong>排除以下情况</strong>
        <Button
          v-if="
            (node.child.type === 'PARAM' || node.child.type === 'VARIABLE') &&
            depth < 5
          "
          size="small"
          @click="replaceNotChild({ type: 'AND', children: [node.child] })"
        >
          改为全部满足
        </Button>
        <Button
          v-if="
            (node.child.type === 'PARAM' || node.child.type === 'VARIABLE') &&
            depth < 5
          "
          size="small"
          @click="replaceNotChild({ type: 'OR', children: [node.child] })"
        >
          改为满足任一
        </Button>
        <Button size="small" danger @click="emit('remove')"
          >移除排除条件</Button
        >
      </div>
      <ConditionNodeEditor
        :node="node.child"
        :root="root"
        :depth="depth + 1"
        :inputs="inputs"
        @remove="replaceNotChild(newCondition('PARAM'))"
        @update="replaceNotChild"
      />
    </template>
    <!-- 查询参数由使用者填写；用户变量由服务端按当前身份取得。 -->
    <template v-else-if="node.type === 'PARAM' || node.type === 'VARIABLE'">
      <div class="flex flex-wrap items-center gap-2">
        <Select
          v-bind="selectViewport.select"
          class="min-w-52 flex-1"
          :value="node.key || undefined"
          :options="inputOptions"
          placeholder="选择查询条件"
          show-search
          :filter-option="filterCrudLocalSelectOption"
          @update:value="setKey"
        />
        <Select
          v-bind="selectViewport.select"
          :value="node.type"
          class="w-36"
          aria-label="条件值来源"
          :options="[
            { label: '查询时填写', value: 'PARAM' },
            { label: '按登录信息填写', value: 'VARIABLE' },
          ]"
          @update:value="setSource"
        />
        <Select
          v-bind="selectViewport.select"
          v-if="node.type === 'VARIABLE'"
          :value="node.variable"
          class="min-w-44"
          aria-label="按登录信息填写"
          :options="variableOptions"
          @update:value="setVariable"
        />
        <Button size="small" danger @click="emit('remove')">删除</Button>
      </div>
    </template>
  </div>
</template>
