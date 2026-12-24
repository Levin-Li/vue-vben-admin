<script setup lang="ts">
import type { MenuRecordRaw } from '@vben/runtime/types';

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';

import { useEffectiveRootFontSize } from '@vben-core/foundation/composables';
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
const customNames = ref<Record<string, string>>({});
const editingPath = ref('');
const draftName = ref('');
const editInputs = ref<HTMLInputElement[]>([]);
const favoritesSection = ref<HTMLElement>();
const rootFontSize = useEffectiveRootFontSize();
const menuItemHeightRem = ref(2.625);
let menuResizeObserver: ResizeObserver | undefined;
let menuMutationObserver: MutationObserver | undefined;
let observedMenuItem: Element | undefined;

// 直接跟随当前侧栏实际菜单项高度，配置变化时同步收藏项。
function observeMenuItemHeight() {
  const sidebar = favoritesSection.value?.closest('aside');
  if (!sidebar) return;
  const candidates = sidebar.querySelectorAll<HTMLElement>(
    '.vben-menu-item, .vben-sub-menu-content',
  );
  const item = [...candidates].find((element) => {
    return element.offsetHeight > 0 && !element.closest('.local-favorites');
  });
  if (!item) {
    menuItemHeightRem.value = 2.625;
    return;
  }
  // 按当前根字号换算布局高度，避免把全局缩放重复计入收藏行。
  menuItemHeightRem.value = item.offsetHeight / rootFontSize.value;
  if (item !== observedMenuItem) {
    if (observedMenuItem) menuResizeObserver?.unobserve(observedMenuItem);
    observedMenuItem = item;
    menuResizeObserver?.observe(item);
  }
}

watch(rootFontSize, observeMenuItemHeight, { flush: 'post' });
watch(
  favoritesSection,
  (section) => {
    menuResizeObserver?.disconnect();
    menuMutationObserver?.disconnect();
    observedMenuItem = undefined;
    const sidebar = section?.closest('aside');
    if (!sidebar) return;
    menuResizeObserver = new ResizeObserver(observeMenuItemHeight);
    menuMutationObserver = new MutationObserver(observeMenuItemHeight);
    menuMutationObserver.observe(sidebar, { childList: true, subtree: true });
    observeMenuItemHeight();
  },
  { flush: 'post' },
);
onBeforeUnmount(() => {
  menuResizeObserver?.disconnect();
  menuMutationObserver?.disconnect();
});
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
  <section
    v-if="userId"
    ref="favoritesSection"
    class="local-favorites"
    aria-label="我的收藏"
    :style="{ '--favorite-menu-height': `${menuItemHeightRem}rem` }"
  >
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
      >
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
            :aria-label="`取消收藏${displayName(item)}`"
            title="取消收藏"
            @click="remove(item.path)"
          >
            ×
          </button>
          <button
            type="button"
            :aria-label="`编辑${displayName(item)}收藏名称`"
            title="编辑名称"
            @click="beginRename(item)"
          >
            ✎
          </button>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
/* 本地收藏采用独立卡片，操作可通过键盘聚焦。 */
.local-favorites {
  --favorite-row-height: var(--favorite-menu-height, 2.625rem);
  --favorite-unit: calc(var(--font-size-sidebar-menu, 0.875rem) / 0.875);
  padding: 0.25rem 0.5rem 0.3125rem;
  color: hsl(var(--foreground));
  font-size: var(--font-size-sidebar-menu);
}
.local-favorites__heading {
  display: flex;
  min-height: calc(3.25 * var(--favorite-unit));
  align-items: center;
  justify-content: space-between;
  padding: calc(0.5 * var(--favorite-unit));
  font-weight: 600;
  border: 0.0625rem solid hsl(var(--foreground) / 13%);
  border-radius: 0.625rem;
  background: hsl(var(--foreground) / 6%);
}
.local-favorites__title {
  display: flex;
  align-items: center;
  gap: calc(0.625 * var(--favorite-unit));
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  font-size: calc(var(--font-size-sidebar-menu) * 1.1);
  font-weight: 600;
  white-space: nowrap;
}
.local-favorites__title-icon {
  display: grid;
  width: calc(2 * var(--favorite-unit));
  height: calc(2 * var(--favorite-unit));
  flex-shrink: 0;
  place-items: center;
  border-radius: 0.5rem;
  background: hsl(var(--foreground) / 12%);
  font-size: calc(1.1875 * var(--favorite-unit));
  font-weight: 400;
}
.local-favorites__heading button,
.local-favorites__actions button {
  cursor: pointer;
  border-radius: 0.25rem;
  padding: 0.125rem 0.3125rem;
}
.local-favorites__heading button:hover,
.local-favorites__actions button:hover:not(:disabled) {
  background: hsl(var(--accent));
}
.local-favorites__empty,
.local-favorites__error {
  padding: 0.25rem 0.5rem;
  opacity: 0.7;
  font-size: 0.75rem;
}
/* 空收藏提示与收藏项保持相同高度，并在两个方向居中。 */
.local-favorites__empty {
  display: flex;
  min-height: var(--favorite-row-height);
  align-items: center;
  justify-content: center;
  margin: 0.4375rem 0 0.125rem;
  text-align: center;
}
.local-favorites__item {
  display: flex;
  align-items: center;
  min-height: var(--favorite-row-height);
  margin: 0.4375rem 0 0.125rem 0.875rem;
  border-radius: 0.5rem;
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
.local-favorites__editor {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 0.125rem;
  padding-right: 0.25rem;
}
.local-favorites__editor input {
  flex: 1;
  min-width: 0;
  padding: 0.25rem 0.375rem;
  color: hsl(var(--foreground));
  background: hsl(var(--background));
  border: 0.0625rem solid hsl(var(--primary));
  border-radius: 0.25rem;
}
.local-favorites__editor button {
  padding: 0.125rem 0.3125rem;
  cursor: pointer;
}
.local-favorites__link {
  flex: 1;
  display: flex;
  align-items: center;
  gap: calc(0.5 * var(--favorite-unit));
  min-width: 0;
  text-align: left;
  cursor: pointer;
  padding-left: 0.5rem;
}
.local-favorites__link span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.local-favorites__icon {
  flex-shrink: 0;
  width: var(--favorite-unit);
  height: var(--favorite-unit);
}
.local-favorites__actions {
  display: grid;
  grid-auto-flow: column;
  grid-template-rows: repeat(2, 1.375rem);
  grid-auto-columns: 1.375rem;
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
