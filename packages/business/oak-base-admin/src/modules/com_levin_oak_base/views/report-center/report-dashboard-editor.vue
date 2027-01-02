<script setup lang="ts">
import type {
  ReportDashboard,
  ReportPageDesign,
} from '../../api/report-definition-management-service';
import { computed } from 'vue';
import { dashboardError } from '../report-view/report-dashboard';
const props = defineProps<{ design: ReportPageDesign; disabled?: boolean }>();
// 读取默认值不写入报表，勾选时才创建配置。
function defaults(): ReportDashboard {
  return {
    theme: 'DEFAULT',
    tabsEnabled: false,
    tabs: [],
    rotateSeconds: 10,
    refreshSeconds: 30,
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
  const tabs = current.tabs;
  let i = tabs.length + 1;
  while (tabs.some((t) => t.title === '轮播页 ' + i)) i++;
  tabs.push({ title: '轮播页 ' + i, componentIds: [] });
}
function remove(index: number) {
  if (!board.value || props.disabled) return;
  board.value.tabs.splice(index, 1);
}
</script>
<template>
  <section class="bg-card rounded-lg border p-3">
    <label class="inline-flex items-center gap-2" :class="{ 'cursor-pointer': !disabled }">
      <input v-model="tabsEnabled" type="checkbox" :disabled="disabled" />
      <strong :class="{ 'text-muted-foreground': !tabsEnabled }">大屏幕轮播</strong>
    </label>
    <fieldset v-if="tabsEnabled" :disabled="disabled" class="mt-3 min-w-0 space-y-3">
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
        <label
          >轮播间隔（秒）
          <input v-model.number="rotate" type="number" min="0" max="3600"
        /></label>
      </div>
      <p class="text-muted-foreground text-xs">
        <template v-if="!board.tabs.length">默认每张图表占一页。想把多张图表放在一起，可添加轮播页。</template>
        <template v-else>勾选每页要显示的图表。未勾选到任何一页的图表会在每页显示。</template>
        <br />至少两页才会自动切换。轮播间隔最短 5 秒，填 0 改为手动切换。数据刷新独立生效，最短 30 秒，填 0 关闭。
      </p>
      <div
        v-for="(tab, i) in board.tabs"
        :key="i"
        class="flex flex-wrap items-center gap-3"
      >
        <input
          v-model="tab.title"
          maxlength="30"
          :aria-label="'轮播页名称 ' + (i + 1)"
        />
        <label
          v-for="item in design.components.filter((c) => !c.queryOnly)"
          :key="item.id"
          ><input v-model="tab.componentIds" type="checkbox" :value="item.id" />
          {{ item.title || item.id }}</label
        >
        <button type="button" class="text-primary" @click="remove(i)">
          移除此页
        </button>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <button
          type="button"
          class="text-primary"
          :disabled="board.tabs.length >= 12"
          @click="append"
        >
          添加轮播页
        </button>
        <button
          v-if="design.dashboard"
          type="button"
          @click="delete design.dashboard"
        >
          清除大屏设置
        </button>
      </div>
    </fieldset>
    <p v-if="warning" role="alert" class="text-destructive">
      <template v-if="!tabsEnabled">请勾选“大屏幕轮播”修改设置。</template>{{ warning }}
    </p>
  </section>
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
