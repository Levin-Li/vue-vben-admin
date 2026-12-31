<script setup lang="ts">
import { Tooltip } from 'ant-design-vue';
import type { ReportSource } from '../../api/report-definition-management-service';
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useUserStore } from '@vben/runtime/stores';
import { oakBusinessGroup } from '../../business-groups';
import { userPersonalSettingService as settings } from '../../api/user-personal-setting-service';
import { filterCatalogOption } from './report-projection';

const props = defineProps<{ sources: ReportSource[]; value: string; disabled?: boolean }>();
const emit = defineEmits<{ change: [id: string] }>();
const user = useUserStore();
const categoryName = '报表中心·常用业务对象';
const prefix = 'report.object.';
const open = ref(!props.value);
const mine = ref(false);
const search = ref('');
const favorites = ref(new Map<string, string>());
const busy = ref(false);
const error = ref('');
const scope = computed(() => ({ ownerId: String(user.userInfo?.id ?? ''), tenantId: String(user.userInfo?.tenantId ?? '') }));
const available = computed(() => props.sources.filter(s => s.fields.length));
const current = computed(() => available.value.find(s => s.id === props.value));
const groups = computed(() => {
  const result = new Map<string, ReportSource[]>();
  for (const s of available.value) {
    if (mine.value && !favorites.value.has(s.id)) continue;
    const group = oakBusinessGroup(s.entityName);
    if (search.value.trim() && !filterCatalogOption(search.value, { label: s.title, value: s.entityName ?? s.id })
      && !filterCatalogOption(search.value, { label: group, value: s.id })) continue;
    if (!result.has(group)) result.set(group, []);
    result.get(group)!.push(s);
  }
  return result;
});
let epoch = 0;
onBeforeUnmount(() => { epoch++; });
async function load() {
  const revision = ++epoch;
  favorites.value.clear();
  busy.value = false;
  error.value = '';
  const actor = scope.value;
  if (!actor.ownerId) return;
  busy.value = true;
  try {
    const saved = new Map<string, string>();
    for (let pageIndex = 1; ; pageIndex++) {
      const page = await settings.list({ ...actor, personalOnly: true, categoryName, pageIndex, pageSize: 50 }) as { items: { id: string; code: string }[]; totals: number };
      if (revision !== epoch) return;
      if (!Array.isArray(page.items) || !Number.isSafeInteger(page.totals)) throw new Error();
      for (const item of page.items) {
        if (item.id && item.code?.startsWith(prefix)) saved.set(item.code.slice(prefix.length), item.id);
      }
      if (!page.items.length || pageIndex * 50 >= page.totals) break;
    }
    favorites.value = saved;
  } catch {
    if (revision === epoch) error.value = '读取常用失败，仍可从全部选择';
  } finally {
    if (revision === epoch) busy.value = false;
  }
}
watch(scope, load, { immediate: true, flush: 'sync' });
async function toggle(id: string) {
  if (busy.value || props.disabled || !scope.value.ownerId || !available.value.some(s => s.id === id)) return;
  const revision = epoch;
  busy.value = true;
  try {
    const saved = favorites.value.get(id);
    if (saved) {
      await settings.delete({ ...scope.value, id: saved });
      if (revision === epoch) favorites.value.delete(id);
    } else {
      const key = await settings.create({ ...scope.value, categoryName, code: prefix + id, valueType: 'Text', valueContent: id });
      if (typeof key !== 'string' || !key) throw new Error();
      if (revision === epoch) favorites.value.set(id, key);
    }
  } catch {
    if (revision === epoch) error.value = '常用变更未确认，请重新读取';
  } finally {
    if (revision === epoch) busy.value = false;
  }
}
</script>
<template>
  <section class="grid gap-2 rounded border p-2 sm:col-span-2">
    <div class="flex items-center gap-2">
      <strong>看什么数据</strong>
      <button v-if="current" type="button" class="text-primary" :disabled="disabled" @click="open = !open">
        {{ current.title }} · {{ open ? '收起' : '更换' }}
      </button>
    </div>
    <template v-if="open || !current">
      <div class="flex flex-wrap items-center gap-3">
        <button type="button" data-all :aria-pressed="!mine" :class="{ 'text-primary font-bold': !mine }" @click="mine = false">全部</button>
        <button type="button" data-favorites :aria-pressed="mine" :class="{ 'text-primary font-bold': mine }" @click="mine = true">我的常用</button>
        <input v-model="search" type="search" aria-label="搜索业务对象" placeholder="搜索名称、拼音或实体名" class="bg-background flex-1 rounded border px-2 py-1" />
      </div>
      <div v-if="error" role="alert">{{ error }} <button type="button" class="text-primary" @click="load">重试</button></div>
      <div class="max-h-60 overflow-y-auto">
        <section v-for="[name, items] in groups" :key="name" class="mb-2">
          <h4 class="text-muted-foreground text-xs">{{ name }}</h4>
          <div class="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
            <div v-for="s in items" :key="s.id" class="hover:bg-muted flex items-center rounded">
              <Tooltip :title="(favorites.has(s.id) ? '移出常用' : '加入常用') + s.title" :trigger="['hover','focus']"><button type="button" data-star class="p-2" :aria-label="(favorites.has(s.id) ? '移出常用' : '加入常用') + s.title"
                :aria-pressed="favorites.has(s.id)" :disabled="disabled || busy || !!error || !scope.ownerId" @click="toggle(s.id)">{{ favorites.has(s.id) ? '★' : '☆' }}</button></Tooltip>
              <Tooltip :title="s.description || s.entityName || s.title" :trigger="['hover','focus']"><button type="button" class="flex-1 py-2 text-left" :aria-label="s.description || s.entityName || s.title"
                :data-object="s.id" :disabled="disabled" @click="open = false; if (value !== s.id) emit('change', s.id)">{{ s.title }}</button></Tooltip>
            </div>
          </div>
        </section>
        <p v-if="!groups.size">{{ mine && busy ? '正在读取常用…' : mine && !search ? '还没有常用对象，在全部里点击 ☆ 添加' : '没有匹配的业务对象' }}</p>
      </div>
    </template>
  </section>
</template>
