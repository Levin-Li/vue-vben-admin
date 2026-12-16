<script setup lang="ts">
import { computed, useSlots, watch } from 'vue';

import { addDraggableFloatingPanel } from '../../shared/draggable-floating-panel-service';

const props = defineProps<{
  expanded: boolean;
  scopeKey?: string;
  userId?: string;
}>();
const slots = useSlots();

// 聊天状态留在父组件，仅按登录范围和收展状态切换定位容器。
const positionKey = computed(() =>
  JSON.stringify([
    'ai-assistant-position',
    props.userId,
    props.scopeKey,
    props.expanded ? 'panel' : 'launcher',
  ]),
);
watch(
  positionKey,
  (key, _, cleanup) => {
    cleanup(
      addDraggableFloatingPanel({
        id: key,
        scope: 'assistant',
        name: props.expanded ? 'AI助手窗口' : 'AI助手按钮',
        panelProps: {
          storageKey: key,
          persist: Boolean(props.userId),
          defaultPlacement: props.expanded ? 'bottom-right' : 'bottom-left',
          placementAnchor: props.expanded ? undefined : '#__vben_main_content',
          placementGap: 0,
          edgePadding: 18,
          collapsible: false,
          resizeMinimum: props.expanded ? { width: 20, height: 23 } : undefined,
          panelClass: 'agent-floating-window',
          zIndex: 1100,
        },
        render: () => slots.default?.(),
      }),
    );
  },
  { immediate: true },
);
</script>

<template><span hidden aria-hidden="true"></span></template>

<style>
.vben-draggable-floating-panel.agent-floating-window {
  background: transparent;
  border: none !important;
  box-shadow: none !important;
}
</style>
