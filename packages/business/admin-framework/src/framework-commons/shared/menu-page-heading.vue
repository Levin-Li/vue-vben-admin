<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue';
import { useUserStore } from '@vben/runtime/stores';
import { isSuperAdminUser } from './user-identity';
import { useRoute } from 'vue-router';
import { Button, Modal, Input, message, Tooltip } from 'ant-design-vue';
import { IconifyIcon } from '@vben/runtime/icons';
import { usePermission } from '../permission';
import {
  menuCopyChanges,
  rememberMenuCopy,
  resolveMenuCopy,
  type MenuCopy,
  type MenuCopyEditor,
} from './menu-copy';

const route = useRoute();
const user = useUserStore();
const editor = inject<MenuCopyEditor | null>('levin:menu-copy', null);
const { hasPermission } = usePermission();
const id = computed(() => String(route.meta.pageMenuId || ''));
const current = computed(
  () =>
    menuCopyChanges.get(id.value) ??
    (route.meta.pageCopy as MenuCopy | undefined) ??
    {},
);
const resolved = computed(() =>
  resolveMenuCopy(current.value, String(route.meta.title || '')),
);
const name = computed(() => resolved.value.name);
const title = computed(() => resolved.value.title);
const description = computed(() => resolved.value.description);
const editable = computed(
  () =>
    !!(
      editor &&
      isSuperAdminUser(user.userInfo) &&
      id.value &&
      editor.permissions.length &&
      editor.permissions.every((code) => hasPermission(code))
    ),
);
const open = ref(false),
  busy = ref(false),
  heading = ref<string | null>(null),
  copy = ref<string | null>(null),
  fallbackDescription = ref('');
let version: number | undefined;
watch(id, () => {
  open.value = false;
});
async function edit() {
  if (!editor || busy.value || !editable.value) return;
  const key = id.value;
  busy.value = true;
  try {
    const item = await editor.read(key);
    if (item.id !== key || id.value !== key || !editable.value) return;
    if (item.editable === false && !isSuperAdminUser(user.userInfo)) {
      message.warning('当前菜单不可修改');
      return;
    }
    heading.value = item.pageTitle ?? null;
    fallbackDescription.value = item.remark ?? '';
    copy.value = item.pageDescription ?? null;
    version = item.optimisticLock;
    open.value = true;
  } catch {
    message.error('未能读取菜单，请检查访问权限');
  } finally {
    busy.value = false;
  }
}
async function save() {
  if (!editor || busy.value || !editable.value || !open.value) return;
  const key = id.value;
  const value = {
    pageTitle: heading.value?.trim() ?? null,
    pageDescription: copy.value?.trim() ?? null,
  };
  busy.value = true;
  try {
    await editor.write(key, value, version);
    if (id.value !== key || !editable.value) return;
    const fresh = await editor.read(key);
    if (fresh.id !== key || id.value !== key || !editable.value) return;
    if (
      (fresh.pageTitle ?? null) !== value.pageTitle ||
      (fresh.pageDescription ?? null) !== value.pageDescription
    )
      throw new Error('菜单数据已变化');
    rememberMenuCopy(key, fresh);
    open.value = false;
    message.success('页面文案已保存');
  } catch {
    message.error('未能确认保存结果，请重新打开核对');
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <div class="menu-page-heading">
    <div class="heading-line">
      <h1 v-if="title || editable">
        {{ title
        }}<Tooltip
          v-if="editable"
          title="编辑页面标题和描述"
          :mouse-enter-delay="0.1"
        >
          <Button
            type="text"
            size="small"
            aria-label="编辑页面标题和描述"
            :loading="busy"
            @click="edit"
            ><IconifyIcon icon="lucide:pencil" class="size-4"
          /></Button>
        </Tooltip>
      </h1>
      <slot />
    </div>
    <p v-if="description">{{ description }}</p>
    <Modal
      v-model:open="open"
      centered
      title="编辑页面文案"
      :width="'min(28rem, 100vw)'"
      :mask-closable="!busy"
    >
      <div class="flex flex-col gap-3">
        <strong>菜单名称　{{ name }}</strong>
        <label
          >页面标题<Button
            type="link"
            size="small"
            :disabled="heading == null"
            @click.prevent="heading = null"
            >恢复默认</Button
          >
          <Input
            :value="heading ?? name"
            @update:value="heading = $event"
            :maxlength="128"
            placeholder="已隐藏标题"
          />
        </label>
        <label
          >页面描述<Button
            type="link"
            size="small"
            :disabled="copy == null"
            @click.prevent="copy = null"
            >恢复默认</Button
          >
          <Input.TextArea
            :value="copy ?? fallbackDescription"
            @update:value="copy = $event"
            :maxlength="500"
            :rows="4"
            show-count
            placeholder="已隐藏描述"
          />
        </label>
        <span class="text-muted-foreground text-xs"
          >默认使用菜单标签和备注。清空后保存可隐藏对应内容。</span
        >
      </div>
      <template #footer
        ><div class="flex justify-end gap-2">
          <Button :disabled="busy" @click="open = false">取消</Button
          ><Button type="primary" :loading="busy" @click="save">保存</Button>
        </div></template
      >
    </Modal>
  </div>
</template>
<style scoped>
.menu-page-heading {
  margin-bottom: 1rem;
  overflow-wrap: anywhere;
}
.heading-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.625rem;
}
h1 {
  font-size: var(--font-size-page-heading, 1.5rem);
  line-height: 1.5;
  font-weight: 650;
  margin: 0;
  color: hsl(var(--foreground));
}
h1 button {
  opacity: 0.45;
  margin-left: 0.35rem;
  vertical-align: middle;
}
h1:hover button,
h1 button:focus-visible {
  opacity: 1;
}
p {
  margin: 0.625rem 0 0;
  white-space: pre-line;
  line-height: 1.65;
  font-size: 0.875rem;
  color: hsl(var(--muted-foreground));
}
</style>
