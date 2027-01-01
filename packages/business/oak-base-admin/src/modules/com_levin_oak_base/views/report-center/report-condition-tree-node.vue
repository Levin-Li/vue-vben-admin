<script setup lang="ts">
import ActivationButton from './report-activation-button.vue';
import type {ExpressionVariable} from './report-query-expression';
import { Tooltip } from 'ant-design-vue';
import type { ConditionNode, ConditionRow } from './report-condition-tree';
import ReportComparison from './report-comparison.vue';
import { computed, ref } from 'vue';
import { Dropdown, Menu, MenuItem } from 'ant-design-vue';
import { queryMenuPopupContainer } from './report-query-validation';
defineOptions({ name: 'ReportConditionTreeNode' });
const props = defineProps<{
  node: ConditionNode;
  root?: boolean;
  disabled?: boolean;
  activation?: ExpressionVariable[];
  summary: (row: ConditionRow) => string;
  comparison?: (
    row: ConditionRow,
  ) => { left: string; operator: string; right: string } | undefined;
}>();
const emit = defineEmits<{
  change: [];
  add: [string, boolean];
  remove: [string, boolean];
  edit: [ConditionRow];
}>();
const parts = computed(() =>
  props.node.kind === 'condition'
    ? props.comparison?.(props.node.row)
    : undefined,
);
const collapsed = ref(false);
const adding = ref(false);
const removing = ref(false);
function toggleLogic() {
  if (!props.disabled && props.node.kind === 'group') {
    props.node.logic = props.node.logic === 'AND' ? 'OR' : 'AND';
    emit('change');
  }
}
function addCondition(group: boolean) {
  adding.value = false;
  collapsed.value = false;
  emit('add', props.node.id, group);
}
function removeGroup(keepChildren: boolean) {
  removing.value = false;
  emit('remove', props.node.id, keepChildren);
}
function negate() {
  if (!props.disabled) {
    props.node.not = !props.node.not;
    emit('change');
  }
}
</script>

<template>
  <section
    v-if="node.kind === 'group'"
    class="condition-node"
    :class="node.logic === 'OR' ? 'or-group' : 'and-group'"
  >
    <div class="condition-group-header">
      <Tooltip title="展开或收起条件组" :trigger="['hover', 'focus']"
        ><button
          type="button"
          class="collapse-button"
          :aria-expanded="!collapsed"
          aria-label="展开或收起条件组"
          @click="collapsed = !collapsed"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
          条件组 <span class="group-count">{{ node.children.length }}</span></button
      ></Tooltip>
      <button
        type="button"
        class="negate-button"
        :class="{ selected: node.not }"
        :disabled="disabled"
        :aria-pressed="node.not"
        aria-label="条件组取反"
        @click="negate"
      >
        取反
      </button>
      <button
        type="button"
        class="logic-toggle"
        :disabled="disabled"
        aria-label="切换条件组逻辑"
        @click="toggleLogic"
      >
        {{ node.logic === 'AND' ? '全部满足' : '任一满足'
        }}<svg
          v-if="!disabled"
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M5 8h14l-3-3m3 11H5l3 3" />
        </svg>
      </button>
      <Dropdown
        v-if="!disabled"
        v-model:open="adding"
        :trigger="['hover']"
        :get-popup-container="queryMenuPopupContainer"
        destroy-popup-on-hide
      >
        <button
          type="button"
          class="node-action"
          @click="adding = true"
          :aria-expanded="adding"
          aria-haspopup="menu"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M12 5v14M5 12h14" /></svg
          >添加
        </button>
        <template #overlay
          ><Menu :selectable="false"
            ><MenuItem key="condition" @click="addCondition(false)"
              >添加单个条件</MenuItem
            ><MenuItem key="group" @click="addCondition(true)"
              >添加条件组</MenuItem
            ></Menu
          ></template
        >
      </Dropdown>
      <Dropdown
        v-if="!root && !disabled"
        v-model:open="removing"
        :trigger="['hover']"
        :get-popup-container="queryMenuPopupContainer"
        destroy-popup-on-hide
      >
        <button
          type="button"
          class="node-action delete-menu"
          @click="removing = true"
          :aria-expanded="removing"
          aria-haspopup="menu"
          aria-label="删除条件组"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" /></svg
          >删除组
        </button>
        <template #overlay
          ><Menu :selectable="false"
            ><MenuItem key="all" @click="removeGroup(false)">删除整组</MenuItem
            ><MenuItem key="self" @click="removeGroup(true)"
              >仅删除此组<small class="menu-caption"
                >子项向上挂载</small
              ></MenuItem
            ></Menu
          ></template
        >
      </Dropdown>
      <ActivationButton v-if="activation" :variables="activation" :node="node" :disabled="disabled" label="条件组" @change="emit('change')"/>
    </div>
    <ul v-if="!collapsed" class="condition-children">
      <li v-for="child in node.children" :key="child.id">
        <ReportConditionTreeNode
          :node="child"
          :activation="activation"
          :disabled="disabled"
          :summary="summary"
          :comparison="comparison"
          @change="emit('change')"
          @add="(id, group) => emit('add', id, group)"
          @remove="(id, keep) => emit('remove', id, keep)"
          @edit="(row) => emit('edit', row)"
        />
      </li>
      <li v-if="!node.children.length">
        <span class="empty-node">尚无条件</span>
      </li>
    </ul>
  </section>
  <div v-else class="condition-leaf">
    <button
      type="button"
      class="negate-button"
      :class="{ selected: node.not }"
      :disabled="disabled"
      :aria-pressed="node.not"
      aria-label="单条条件取反"
      @click="negate"
    >
      取反
    </button>
    <button
      type="button"
      class="condition-sentence"
      :disabled="disabled"
      @click="emit('edit', node.row)"
    >
      <ReportComparison v-if="parts" v-bind="parts" /><template v-else>{{
        summary(node.row)
      }}</template>
    </button>
    <ActivationButton v-if="activation" :variables="activation" :node="node" :disabled="disabled" :label="summary(node.row)" @change="emit('change')"/>
    <Tooltip v-if="!disabled" title="编辑条件" :trigger="['hover', 'focus']"
      ><button
        type="button"
        class="leaf-edit"
        aria-label="编辑条件"
        @click="emit('edit', node.row)"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="m15 5 4 4M4 20l4-1L21 6l-3-3L5 16z" />
        </svg></button
    ></Tooltip>
    <Tooltip v-if="!disabled" title="删除单条条件" :trigger="['hover', 'focus']"
      ><button
        type="button"
        class="leaf-remove"
        aria-label="删除单条条件"
        @click="emit('remove', node.id, false)"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
        </svg></button
    ></Tooltip>
  </div>
</template>

<style scoped>
.condition-node {
  --branch: hsl(var(--muted-foreground) / 0.26);
  --logic: var(--primary);
  min-width: 0;
  container-type: inline-size;
}
.or-group {
  --logic: var(--success, var(--primary));
}
.condition-group-header,
.condition-leaf {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.875rem;
  padding: 0.375rem 0.625rem;
  border: 1px solid hsl(var(--border) / 0.78);
  border-radius: 0.625rem;
  flex-wrap: wrap;
}
.condition-group-header {
  background: hsl(var(--logic) / 0.055);
  border-color: hsl(var(--logic) / 0.16);
}
.condition-leaf {
  background: hsl(var(--background));
}
.condition-leaf:is(:hover, :focus-within) {
  border-color: hsl(var(--primary) / 0.48);
}
button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  border: 0;
  border-radius: 0.375rem;
  background: transparent;
  min-height: 1.875rem;
  padding: 0 0.375rem;
  font-size: 0.8125rem;
  cursor: pointer;
  white-space: nowrap;
}
button:focus-visible {
  outline: 2px solid hsl(var(--primary));
  outline-offset: 0.125rem;
}
button:disabled {
  cursor: default;
}
button:not(:disabled):hover {
  background: hsl(var(--primary) / 0.08);
  color: hsl(var(--primary));
}
button svg {
  width: 1rem;
  height: 1rem;
  flex: none;
}
.negate-button {
  width: 4.125rem;
  justify-content: flex-start;
  padding-inline: 0.25rem;
  font-size: 0.75rem;
  color: hsl(var(--muted-foreground));
}

.negate-button::before {
  content: '';
  width: 1.75rem;
  height: 1rem;
  flex: none;
  border-radius: 1rem;
  background: radial-gradient(
      circle at 0.5rem center,
      hsl(var(--background)) 0.34rem,
      transparent 0.38rem
    )
    hsl(var(--muted-foreground) / 0.45);
}
.negate-button.selected,
.negate-button.selected:not(:disabled):hover {
  color: color-mix(
    in srgb,
    hsl(var(--destructive)) 80%,
    hsl(var(--foreground))
  );
  background: hsl(var(--destructive) / 0.09);
  font-weight: 600;
}
.negate-button.selected::before {
  background: radial-gradient(
      circle at 1.25rem center,
      hsl(var(--destructive-foreground)) 0.34rem,
      transparent 0.38rem
    )
    hsl(var(--destructive));
}
.logic-toggle {
  background: hsl(var(--logic) / 0.11);
  color: color-mix(in srgb, hsl(var(--logic)) 64%, hsl(var(--foreground)));
  font-weight: 600;
  padding-inline: 0.625rem;
}
.collapse-button {
  padding: 0 .375rem 0 .125rem;
  color: hsl(var(--foreground));
  font-weight: 600;
}
.group-count {
  font-size: .75rem;
  line-height: 1.25rem;
  min-width: 1.25rem;
  border-radius: .375rem;
  font-weight: 500;
  background: hsl(var(--logic) / .1);
  color: color-mix(in srgb, hsl(var(--logic)) 60%, hsl(var(--foreground)));
}
.collapse-button[aria-expanded='false'] svg {
  transform: rotate(-90deg);
}
.node-action {
  color: hsl(var(--primary));
}
.delete-menu,
.leaf-remove,
.leaf-edit {
  color: hsl(var(--muted-foreground));
}
.delete-menu {
  margin-left: auto;
}
:is(.delete-menu, .leaf-remove):not(:disabled):hover {
  color: hsl(var(--destructive));
  background: hsl(var(--destructive) / 0.08);
}
.menu-caption {
  display: block;
  margin-top: 0.125rem;
  font-size: 0.6875rem;
  color: hsl(var(--muted-foreground));
}
.condition-children {
  --indent: 1.375rem;
  list-style: none;
  margin: 0 0 0 1.25rem;
  padding: 0;
}
.condition-children > li {
  position: relative;
  padding: 0.5rem 0 0 var(--indent);
}
.condition-children > li::before,
.condition-children > li:not(:last-child)::after {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  border-left: 1px solid var(--branch);
}
.condition-children > li::before {
  height: 1.9375rem;
  width: var(--indent);
  border-bottom: 1px solid var(--branch);
  border-bottom-left-radius: 0.5rem;
}
.condition-children > li:not(:last-child)::after {
  top: 1.4375rem;
  bottom: 0;
}
.condition-sentence {
  display: block;
  flex: 1 1 8rem;
  min-width: 0;
  font-size: 0.875rem;
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.7;
  padding-inline: 0.5rem;
}
.empty-node {
  min-height: 2.875rem;
  display: flex;
  align-items: center;
  color: hsl(var(--muted-foreground));
  font-size: 0.8125rem;
}
@container (max-width: 32rem) {
  .condition-children {
    --indent: 0.625rem;
    margin-left: 0.5rem;
  }
  .condition-group-header,
  .condition-leaf {
    gap: 0.25rem;
    padding-inline: 0.375rem;
  }
}
@container (max-width: 22rem) {
  .condition-sentence {
    flex-basis: 100%;
    order: 1;
  }
  .leaf-edit {
    margin-left: auto;
  }
}
</style>
