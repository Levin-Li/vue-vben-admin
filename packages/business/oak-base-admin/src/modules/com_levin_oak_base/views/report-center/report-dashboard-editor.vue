<script setup lang="ts">
import type {
  ReportDashboard,
  ReportPageDesign,
} from '../../api/report-definition-management-service';
import { computed } from 'vue';
import { dashboardError } from '../report-view/report-dashboard';
const props = defineProps<{ design: ReportPageDesign; disabled?: boolean }>();
// 展开面板仅展示默认值；首次编辑时才创建配置。
function defaults(): ReportDashboard {
  return {
    theme: 'DEFAULT',
    tabsEnabled: false,
    tabs: [],
    rotateSeconds: 0,
    refreshSeconds: 0,
    links: [],
  };
}
const board = computed(() => props.design.dashboard ?? defaults());
function setting<
  K extends 'theme' | 'refreshSeconds' | 'rotateSeconds' | 'tabsEnabled',
>(key: K) {
  return computed({
    get: () => board.value[key],
    set: (value: ReportDashboard[K]) => {
      if (props.disabled) return;
      const current = (props.design.dashboard ??= defaults());
      current[key] = value;
    },
  });
}
const theme = setting('theme');
const refresh = setting('refreshSeconds');
const rotate = setting('rotateSeconds');
const enabled = setting('tabsEnabled');
const tabsEnabled = computed({
  get: () => enabled.value ?? board.value.tabs.length > 0,
  set: (value: boolean) => {
    enabled.value = value;
  },
});
const warning = computed(
  () =>
    board.value &&
    dashboardError(
      board.value,
      new Set(
        props.design.components.filter((c) => !c.queryOnly).map((c) => c.id),
      ),
    ),
);
function append() {
  if (props.disabled || board.value.tabs.length >= 12) return;
  const current = (props.design.dashboard ??= defaults());
  if (!current.tabs.length && current.tabsEnabled === undefined)
    current.tabsEnabled = false;
  const tabs = current.tabs;
  let i = tabs.length + 1;
  while (tabs.some((t) => t.title === '页签 ' + i)) i++;
  tabs.push({ title: '页签 ' + i, componentIds: [] });
}
function remove(index: number) {
  if (!board.value || props.disabled) return;
  board.value.tabs.splice(index, 1);
  if (board.value.tabs.length < 2) board.value.rotateSeconds = 0;
}
</script>
<template>
  <details class="mb-3 rounded border p-3">
    <summary class="cursor-pointer">大屏与页签</summary>
    <fieldset :disabled="disabled" class="mt-3 space-y-3">
      <div class="flex flex-wrap items-center gap-4">
        <label
          >主题
          <select v-model="theme">
            <option value="DEFAULT">沿用报表</option>
            <option value="NIGHT">夜幕</option>
            <option value="OCEAN">海蓝</option>
          </select></label
        >
        <label
          >刷新间隔（秒）
          <input v-model.number="refresh" type="number" min="0" max="3600"
        /></label>
        <label class="inline-flex items-center gap-2">
          <input v-model="tabsEnabled" type="checkbox" />启用页签
        </label>
        <label
          >轮播间隔（秒）
          <input v-model.number="rotate" type="number" min="0" max="3600"
        /></label>
      </div>
      <p class="text-muted-foreground text-xs">
        关闭页签时，所有图表同页展示，已配置的页签保留。开启后，未分配的图表在所有页签显示。
        轮播至少需要两个页签，间隔至少 5 秒。自动刷新间隔至少 30 秒。填 0
        关闭对应功能。
      </p>
      <div
        v-for="(tab, i) in board.tabs"
        :key="i"
        class="flex flex-wrap items-center gap-3"
      >
        <input
          v-model="tab.title"
          maxlength="30"
          :aria-label="'页签名称 ' + (i + 1)"
        />
        <label
          v-for="item in design.components.filter((c) => !c.queryOnly)"
          :key="item.id"
          ><input v-model="tab.componentIds" type="checkbox" :value="item.id" />
          {{ item.title || item.id }}</label
        >
        <button type="button" class="text-primary" @click="remove(i)">
          移除页签
        </button>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <button
          type="button"
          class="text-primary"
          :disabled="board.tabs.length >= 12"
          @click="append"
        >
          添加页签
        </button>
        <button
          v-if="design.dashboard"
          type="button"
          @click="delete design.dashboard"
        >
          清除大屏设置
        </button>
      </div>
      <p v-if="warning" role="alert" class="text-destructive">
        {{ warning }}
      </p>
    </fieldset>
  </details>
</template>
<style scoped>
select,
input:not([type='checkbox']) {
  max-width: 100%;
  border: 1px solid hsl(var(--border));
  border-radius: 0.35rem;
  background: hsl(var(--background));
  padding: 0.25rem 0.4rem;
}
input[type='number'] {
  width: 6rem;
}
</style>
