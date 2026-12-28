<script setup lang="ts">
import type { ReportPageDesign } from '../../api/report-definition-management-service';
import { computed } from 'vue';
import { useAccessStore } from '@vben/runtime/stores';
import {
  dashboardMenus,
  dashboardError,
} from '../report-view/report-dashboard';
const props = defineProps<{ design: ReportPageDesign; disabled?: boolean }>();
const board = computed(() => props.design.dashboard);
const menus = computed(() => dashboardMenus(useAccessStore().accessMenus));
const links = computed({
  get: () => board.value?.links ?? [],
  set: (paths: string[]) => {
    if (board.value && !props.disabled) board.value.links = paths.slice(0, 8);
  },
});
const warning = computed(
  () =>
    board.value &&
    dashboardError(
      board.value,
      new Set(props.design.components.filter(c=>!c.queryOnly).map((c) => c.id)),
    ),
);
function enable() {
  if (props.disabled) return;
  props.design.dashboard = {
    theme: 'DEFAULT',
    tabs: [],
    rotateSeconds: 0,
    refreshSeconds: 0,
    links: [],
  };
}
function append() {
  const tabs = board.value?.tabs;
  if (!tabs || tabs.length >= 12 || props.disabled) return;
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
      <button v-if="!board" type="button" class="text-primary" @click="enable">
        开启大屏设置
      </button>
      <template v-else>
        <div class="flex flex-wrap items-center gap-4">
          <label
            >主题
            <select v-model="board.theme">
              <option value="DEFAULT">沿用报表</option>
              <option value="NIGHT">夜幕</option>
              <option value="OCEAN">海蓝</option>
            </select></label
          >
          <label
            >刷新间隔（秒）
            <input
              v-model.number="board.refreshSeconds"
              type="number"
              min="0"
              max="3600"
          /></label>
          <label
            >轮播间隔（秒）
            <input
              v-model.number="board.rotateSeconds"
              type="number"
              min="0"
              max="3600"
          /></label>
        </div>
        <p class="text-muted-foreground text-xs">
          填 0 关闭。自动刷新至少间隔 30 秒，轮播至少间隔 5
          秒。未分配的组件在所有页签显示。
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
          <label v-for="item in design.components.filter(c=>!c.queryOnly)" :key="item.id"
            ><input
              v-model="tab.componentIds"
              type="checkbox"
              :value="item.id"
            />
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
          <button type="button" @click="delete design.dashboard">
            清除大屏设置
          </button>
        </div>
        <label class="flex flex-wrap items-start gap-2"
          >关联报表和业务页面（最多 8 个）
          <select multiple v-model="links">
            <option
              v-for="[path, title] in menus"
              :key="path"
              :value="path"
              :disabled="links.length >= 8 && !links.includes(path)"
            >
              {{ title }}
            </option>
          </select>
        </label>
        <p v-if="warning" role="alert" class="text-destructive">
          {{ warning }}
        </p>
      </template>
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
