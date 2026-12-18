<script setup lang="ts">
import { computed, ref } from 'vue';
import { Popover } from 'ant-design-vue';
import { orgScopeSummary } from './scope-display';

const props = defineProps<{
  names: Record<string, string>;
  record: Record<string, unknown>;
}>();
const scope = computed(() => orgScopeSummary(props.record, props.names));
const clipped = ref(false);
const open = ref(false);
const content = ref<HTMLElement>();

function checkWidth(event: Event) {
  const el = event.currentTarget as HTMLElement;
  clipped.value = el.scrollWidth > el.clientWidth;
}

function selectAll() {
  if (!content.value) return;
  const selection = window.getSelection();
  selection?.selectAllChildren(content.value);
}
</script>

<template>
  <Popover
    :trigger="['hover', 'focus']"
    placement="topLeft"
    :open="open && (scope.complex || clipped)"
    @update:open="open = $event"
    :overlay-style="{
      maxWidth: 'min(100rem, 95vw)',
      maxHeight: 'min(200rem, 95vh)',
    }"
  >
    <template v-if="scope.complex || clipped" #content>
      <div class="scope-panel">
        <div class="flex items-center justify-between gap-3">
          <strong>组织范围</strong>
          <button type="button" class="text-primary" @click="selectAll">
            全选
          </button>
        </div>
        <div ref="content" class="scope-rules">
          <template v-for="kind in ['allowed', 'denied'] as const" :key="kind">
            <template v-if="scope[kind].length">
              <strong>{{
                kind === 'allowed' ? '允许' : '禁止（优先）'
              }}</strong>
              <div v-for="(rule, i) in scope[kind]" :key="i">{{ rule }}</div>
            </template>
          </template>
        </div>
      </div>
    </template>
    <span
      class="block truncate"
      :class="{ 'text-primary cursor-help': scope.complex }"
      :tabindex="scope.allowed.length || scope.denied.length ? 0 : undefined"
      @mouseenter="checkWidth"
      @focus="checkWidth"
      >{{ scope.summary }}</span
    >
  </Popover>
</template>

<style scoped>
.scope-panel {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: min(16rem, 65vw);
  max-width: min(96rem, 80vw);
  max-height: min(196rem, max(5rem, calc(48vh - 4rem)));
}
.scope-rules {
  overflow: auto;
  overflow-wrap: anywhere;
  user-select: text;
}
</style>
