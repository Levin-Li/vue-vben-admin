<script setup lang="ts">
import type { MenuRecordRaw } from '@vben/runtime/types';

import { computed, nextTick, ref, watch } from 'vue';

import { VbenIcon } from '@vben-core/ui/shadcn';

// 收藏仅记录路径，展示内容始终从当前授权菜单重新取得。
const props = defineProps<{
  activePath: string;
  menus: MenuRecordRaw[];
  tenantId: string;
  userId: string;
}>();
const emit = defineEmits<{ select: [path: string] }>();
const paths = ref<string[]>([]);
const error = ref('');
const draggedPath = ref('');
const customNames = ref<Record<string, string>>({});
const editingPath = ref('');
const draftName = ref('');
const editInputs = ref<HTMLInputElement[]>([]);
const storageKey = computed(() =>
  props.userId
    ? `levin:menu-favorites:v1:${encodeURIComponent(props.tenantId)}:${encodeURIComponent(props.userId)}`
    : '',
);

// 只允许展示已授权、可导航的本地菜单页面。
const available = computed(() => {
  const map = new Map<string, MenuRecordRaw>();
  const visit = (items: MenuRecordRaw[]) => {
    for (const item of items) {
      if (item.disabled || item.show === false) continue;
      if (
        item.path?.startsWith('/') &&
        !item.path.startsWith('//') &&
        (!item.children?.length || item.navigateOnClick)
      ) {
        map.set(item.path, item);
      }
      if (item.children?.length) visit(item.children);
    }
  };
  visit(props.menus);
  return map;
});
const favorites = computed(() =>
  paths.value.flatMap((path) => {
    const menu = available.value.get(path);
    return menu ? [menu] : [];
  }),
);
const current = computed(() => available.value.get(props.activePath));
const isCurrentFavorite = computed(() =>
  paths.value.includes(props.activePath),
);

watch(
  storageKey,
  (key) => {
    paths.value = [];
    customNames.value = {};
    editingPath.value = '';
    error.value = '';
    if (!key) return;
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) || '[]');
      if (Array.isArray(value))
        paths.value = [
          ...new Set(
            value.filter(
              (item): item is string =>
                typeof item === 'string' &&
                item.startsWith('/') &&
                !item.startsWith('//'),
            ),
          ),
        ];
      const names: unknown = JSON.parse(
        localStorage.getItem(`${key}:names`) || '{}',
      );
      if (names && typeof names === 'object' && !Array.isArray(names)) {
        customNames.value = Object.fromEntries(
          Object.entries(names)
            .filter(
              ([path, name]) =>
                path.startsWith('/') &&
                !path.startsWith('//') &&
                typeof name === 'string' &&
                name.trim(),
            )
            .map(([path, name]) => [path, String(name).slice(0, 40)]),
        );
      }
    } catch {
      error.value = '无法读取本地收藏';
    }
  },
  { immediate: true },
);

// 写入成功后才更新界面，避免浏览器禁止存储时误报成功。
function save(next: string[]) {
  if (!storageKey.value) return false;
  try {
    localStorage.setItem(storageKey.value, JSON.stringify(next));
    paths.value = next;
    error.value = '';
    return true;
  } catch {
    error.value = '无法保存本地收藏，请检查浏览器存储设置';
    return false;
  }
}
// 自定义名称与路径分开保存，保留旧版收藏路径数据格式。
function saveNames(next: Record<string, string>) {
  if (!storageKey.value) return false;
  try {
    localStorage.setItem(`${storageKey.value}:names`, JSON.stringify(next));
    customNames.value = next;
    error.value = '';
    return true;
  } catch {
    error.value = '无法保存本地收藏名称，请检查浏览器存储设置';
    return false;
  }
}
function displayName(item: MenuRecordRaw) {
  return customNames.value[item.path] || item.name;
}
async function beginRename(item: MenuRecordRaw) {
  editingPath.value = item.path;
  draftName.value = customNames.value[item.path] || item.name;
  await nextTick();
  editInputs.value[0]?.focus();
}
function finishRename(path: string) {
  const next = { ...customNames.value };
  const name = draftName.value.trim().slice(0, 40);
  if (!name || name === available.value.get(path)?.name) delete next[path];
  else next[path] = name;
  if (saveNames(next)) editingPath.value = '';
}
function toggleCurrent() {
  if (!current.value) return;
  if (isCurrentFavorite.value) remove(props.activePath);
  else save([...paths.value, props.activePath]);
}
function remove(path: string) {
  if (!save(paths.value.filter((item) => item !== path))) return;
  if (customNames.value[path]) {
    const next = { ...customNames.value };
    delete next[path];
    saveNames(next);
  }
  if (editingPath.value === path) editingPath.value = '';
}
function move(path: string, direction: -1 | 1) {
  const visible = favorites.value.map((item) => item.path);
  const index = visible.indexOf(path);
  const target = visible[index + direction];
  if (!target) return;
  reorder(path, target);
}
function reorder(path: string, target: string) {
  if (path === target) return;
  const next = [...paths.value];
  const from = next.indexOf(path);
  const to = next.indexOf(target);
  if (from < 0 || to < 0) return;
  next.splice(from, 1);
  next.splice(to, 0, path);
  save(next);
}
</script>

<template>
  <section v-if="userId" class="local-favorites" aria-label="我的收藏">
    <div class="local-favorites__heading">
      <span class="local-favorites__title"
        ><span class="local-favorites__title-icon" aria-hidden="true">☆</span
        >我的收藏</span
      >
      <button
        v-if="current"
        type="button"
        :aria-label="isCurrentFavorite ? '取消收藏当前页' : '收藏当前页'"
        :title="isCurrentFavorite ? '取消收藏当前页' : '收藏当前页'"
        @click="toggleCurrent"
      >
        {{ isCurrentFavorite ? '★' : '＋' }}
      </button>
    </div>
    <p v-if="error" role="status" class="local-favorites__error">{{ error }}</p>
    <p v-else-if="favorites.length === 0" class="local-favorites__empty">
      打开页面后点击 ＋ 收藏
    </p>
    <ul v-else>
      <li
        v-for="(item, index) in favorites"
        :key="item.path"
        class="local-favorites__item"
        :class="{ 'is-active': item.path === activePath }"
        draggable="true"
        @dragstart="draggedPath = item.path"
        @dragend="draggedPath = ''"
        @dragover.prevent
        @drop.prevent="reorder(draggedPath, item.path)"
      >
        <span class="local-favorites__grip" aria-hidden="true">⠿</span>
        <div v-if="editingPath === item.path" class="local-favorites__editor">
          <input
            ref="editInputs"
            v-model="draftName"
            maxlength="40"
            :aria-label="`编辑${item.name}收藏名称`"
            @keydown.enter.prevent="finishRename(item.path)"
            @keydown.esc.prevent="editingPath = ''"
          />
          <button
            type="button"
            aria-label="保存收藏名称"
            title="保存"
            @click="finishRename(item.path)"
          >
            ✓
          </button>
          <button
            type="button"
            aria-label="取消编辑收藏名称"
            title="取消编辑"
            @click="editingPath = ''"
          >
            ×
          </button>
        </div>
        <button
          v-else
          type="button"
          class="local-favorites__link"
          :title="displayName(item)"
          @click="emit('select', item.path)"
        >
          <VbenIcon
            v-if="item.icon"
            :icon="item.icon"
            class="local-favorites__icon"
          /><span>{{ displayName(item) }}</span>
        </button>
        <div v-if="editingPath !== item.path" class="local-favorites__actions">
          <button
            type="button"
            :disabled="index === 0"
            :aria-label="`上移${item.name}`"
            @click="move(item.path, -1)"
          >
            ↑
          </button>
          <button
            type="button"
            :disabled="index === favorites.length - 1"
            :aria-label="`下移${item.name}`"
            @click="move(item.path, 1)"
          >
            ↓
          </button>
          <button
            type="button"
            :aria-label="`编辑${displayName(item)}收藏名称`"
            title="编辑名称"
            @click="beginRename(item)"
          >
            ✎
          </button>
          <button
            type="button"
            :aria-label="`取消收藏${displayName(item)}`"
            title="取消收藏"
            @click="remove(item.path)"
          >
            ×
          </button>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
/* 本地收藏采用独立卡片，操作可通过键盘聚焦。 */
.local-favorites {
  padding: 4px 8px 10px;
  color: hsl(var(--foreground));
  font-size: var(--font-size-sidebar-menu);
}
.local-favorites__heading {
  display: flex;
  min-height: 52px;
  align-items: center;
  justify-content: space-between;
  padding: 8px;
  font-weight: 600;
  border: 1px solid hsl(var(--foreground) / 13%);
  border-radius: 10px;
  background: hsl(var(--foreground) / 6%);
}
.local-favorites__title {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  font-size: calc(var(--font-size-sidebar-menu) * 1.15);
  font-weight: 600;
  white-space: nowrap;
}
.local-favorites__title-icon {
  display: grid;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  place-items: center;
  border-radius: 8px;
  background: hsl(var(--foreground) / 12%);
  font-size: 19px;
}
.local-favorites__heading button,
.local-favorites__actions button {
  cursor: pointer;
  border-radius: 4px;
  padding: 2px 5px;
}
.local-favorites__heading button:hover,
.local-favorites__actions button:hover {
  background: hsl(var(--accent));
}
.local-favorites__empty,
.local-favorites__error {
  padding: 4px 8px;
  opacity: 0.7;
  font-size: 12px;
}
.local-favorites__item {
  display: flex;
  align-items: center;
  min-height: 40px;
  margin: 2px 0 2px 14px;
  border-radius: 8px;
  background: transparent;
}
.local-favorites__item:hover,
.local-favorites__item:focus-within {
  background: hsl(var(--foreground) / 8%);
}
.local-favorites__item.is-active {
  color: var(--sidebar-menu-active-color, hsl(var(--primary)));
  background: var(
    --sidebar-menu-active-background-color,
    hsl(var(--primary) / 15%)
  );
}
.local-favorites__grip {
  padding: 0 7px;
  cursor: grab;
  opacity: 0.65;
}
.local-favorites__editor {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 2px;
  padding-right: 4px;
}
.local-favorites__editor input {
  flex: 1;
  min-width: 0;
  padding: 4px 6px;
  color: hsl(var(--foreground));
  background: hsl(var(--background));
  border: 1px solid hsl(var(--primary));
  border-radius: 4px;
}
.local-favorites__editor button {
  padding: 2px 5px;
  cursor: pointer;
}
.local-favorites__link {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  text-align: left;
  cursor: pointer;
}
.local-favorites__link span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.local-favorites__icon {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
}
.local-favorites__actions {
  display: flex;
  opacity: 0;
}
.local-favorites__item:hover .local-favorites__actions,
.local-favorites__item:focus-within .local-favorites__actions {
  opacity: 1;
}
.local-favorites__actions button:disabled {
  opacity: 0.3;
  cursor: default;
}
</style>
