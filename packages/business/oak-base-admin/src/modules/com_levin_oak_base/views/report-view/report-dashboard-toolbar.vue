<script setup lang="ts">
import type { ReportDashboard } from '../../api/report-definition-management-service';
import { computed, onActivated, onDeactivated, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAccessStore } from '@vben/runtime/stores';
import { dashboardMenus } from './report-dashboard';
const props = defineProps<{
  board: ReportDashboard;
  busy: boolean;
  index: number;
  allowLinks: boolean;
}>();
const emit = defineEmits<{ tab: [number]; refresh: [] }>();
const paused = ref(false);
const active = ref(true);
onActivated(() => (active.value = true));
onDeactivated(() => (active.value = false));
const router = useRouter();
const links = computed(() => {
  if (!props.allowLinks || !props.board.links?.length) return [];
  const allowed = dashboardMenus(useAccessStore().accessMenus);
  return props.board.links
    .filter((path) => allowed.has(path))
    .map((path) => ({ path, title: allowed.get(path) }));
});
function open(path: string) {
  if (
    !links.value.some((item) => item.path === path) ||
    !router.resolve(path).matched.length
  )
    return;
  void router.push(path);
}
watch(
  () =>
    [
      props.board.refreshSeconds,
      props.board.rotateSeconds,
      paused.value,
      active.value,
    ] as const,
  ([refresh, rotate, pause, enabled], _, cleanup) => {
    if (pause || !enabled) return;
    const timers: ReturnType<typeof setInterval>[] = [];
    function schedule(seconds: number, minimum: number, run: () => void) {
      if (!Number.isInteger(seconds) || seconds < minimum || seconds > 3600)
        return;
      timers.push(
        setInterval(() => {
          if (active.value && !paused.value && !document.hidden && !props.busy)
            run();
        }, seconds * 1000),
      );
    }
    schedule(rotate, 5, () => {
      if (props.board.tabs.length > 1)
        emit('tab', (props.index + 1) % props.board.tabs.length);
    });
    schedule(refresh, 30, () => emit('refresh'));
    cleanup(() => timers.forEach((id) => clearInterval(id)));
  },
  { immediate: true },
);
</script>
<template>
  <nav
    class="mb-3 flex flex-wrap items-center gap-2"
    aria-label="报表页签与关联页面"
  >
    <button
      v-for="(tab, i) in board.tabs"
      :key="tab.title"
      type="button"
      :aria-pressed="index === i"
      @click="emit('tab', i)"
    >
      {{ tab.title }}
    </button>
    <button
      v-if="board.rotateSeconds || board.refreshSeconds"
      class="ml-auto"
      type="button"
      @click="paused = !paused"
    >
      {{ paused ? '恢复自动展示' : '暂停自动展示' }}
    </button>
    <button
      v-for="link in links"
      :key="link.path"
      type="button"
      @click="open(link.path)"
    >
      {{ link.title }} ↗
    </button>
  </nav>
</template>
<style scoped>
button {
  padding: 0.3rem 0.7rem;
  border-radius: 1rem;
  border: 1px solid currentColor;
}
button[aria-pressed='true'] {
  background: hsl(var(--primary));
  color: hsl(var(--primary-foreground));
  border-color: transparent;
}
</style>
