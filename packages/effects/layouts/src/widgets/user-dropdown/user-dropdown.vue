<script setup lang="ts">
import type { Component } from 'vue';

import type { AnyFunction } from '@vben/runtime/types';

import { computed, useTemplateRef, watch } from 'vue';

import { useHoverToggle } from '@vben/runtime/hooks';
import { LockKeyhole, LogOut } from '@vben/runtime/icons';
import { $t } from '@vben/runtime/locales';
import { preferences, usePreferences } from '@vben-core/foundation/preferences';
import { useAccessStore } from '@vben/runtime/stores';
import { isWindowsOs } from '@vben/runtime/utils';

import { useVbenModal } from '@vben-core/ui/popup';
import {
  Badge,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
  VbenAvatar,
  VbenIconButton,
  VbenTooltip,
  VbenIcon,
} from '@vben-core/ui/shadcn';

import { useMagicKeys, whenever } from '@vueuse/core';

import { LockScreenModal } from '../lock-screen';

interface UserDropdownMenu {
  disabled?: boolean;
  handler: AnyFunction;
  icon?: Component | Function | string;
  id?: string;
  text: string;
}

interface Props {
  /**
   * 头像
   */
  avatar?: string;
  /**
   * @zh_CN 描述
   */
  description?: string;
  /**
   * 是否启用快捷键
   */
  enableShortcutKey?: boolean;
  /**
   * 菜单数组
   */
  menus?: UserDropdownMenu[];

  /**
   * 独立的个人中心固定菜单
   */
  profileMenu?: UserDropdownMenu;

  /**
   * 公共模块固定菜单
   */
  systemMenus?: UserDropdownMenu[];

  /**
   * 标签文本
   */
  tagText?: string;
  /**
   * 文本
   */
  text?: string;
  /** 触发方式 */
  trigger?: 'both' | 'click' | 'hover';
  /** hover触发时，延迟响应的时间 */
  hoverDelay?: number;
}

defineOptions({
  name: 'UserDropdown',
});

const props = withDefaults(defineProps<Props>(), {
  avatar: '',
  description: '',
  enableShortcutKey: true,
  menus: () => [],
  profileMenu: undefined,
  showShortcutKey: true,
  systemMenus: () => [],
  tagText: '',
  text: '',
  trigger: 'click',
  hoverDelay: 500,
});

const emit = defineEmits<{ logout: [] }>();

const { globalLockScreenShortcutKey, globalLogoutShortcutKey } =
  usePreferences();
const accessStore = useAccessStore();
const [LockModal, lockModalApi] = useVbenModal({
  connectedComponent: LockScreenModal,
});
const [LogoutModal, logoutModalApi] = useVbenModal({
  onConfirm() {
    handleSubmitLogout();
  },
});

const refTrigger = useTemplateRef('refTrigger');
const refContent = useTemplateRef('refContent');
const [openPopover, hoverWatcher] = useHoverToggle(
  [refTrigger, refContent],
  // 点击模式不保留初始的悬停关闭定时器。
  () => (props.trigger === 'click' ? 0 : props.hoverDelay),
);

watch(
  () => props.trigger === 'hover' || props.trigger === 'both',
  (val) => {
    if (val) {
      hoverWatcher.enable();
    } else {
      hoverWatcher.disable();
    }
  },
  {
    immediate: true,
  },
);

const altView = computed(() => (isWindowsOs() ? 'Alt' : '⌥'));

const enableLogoutShortcutKey = computed(() => {
  return props.enableShortcutKey && globalLogoutShortcutKey.value;
});

const enableLockScreenShortcutKey = computed(() => {
  return props.enableShortcutKey && globalLockScreenShortcutKey.value;
});

const enableShortcutKey = computed(() => {
  return props.enableShortcutKey && preferences.shortcutKeys.enable;
});

function handleOpenLock() {
  lockModalApi.open();
}

function handleSubmitLock(lockScreenPassword: string) {
  lockModalApi.close();
  accessStore.lockScreen(lockScreenPassword);
}

function handleLogout() {
  // emit
  logoutModalApi.open();
  openPopover.value = false;
}

function handleMenuClick(handler: AnyFunction, disabled?: boolean) {
  if (disabled) {
    return;
  }
  handler();
  openPopover.value = false;
}

function handleSubmitLogout() {
  emit('logout');
  logoutModalApi.close();
}

if (enableShortcutKey.value) {
  const keys = useMagicKeys();
  whenever(keys['Alt+KeyQ']!, () => {
    if (enableLogoutShortcutKey.value) {
      handleLogout();
    }
  });

  whenever(keys['Alt+KeyL']!, () => {
    if (enableLockScreenShortcutKey.value) {
      handleOpenLock();
    }
  });
}
</script>

<template>
  <VbenTooltip v-if="preferences.widget.lockScreen" :delay-duration="100">
    <template #trigger>
      <VbenIconButton class="header-theme-control vben-tool-feedback rounded-md" :aria-label="$t('ui.widgets.lockScreen.title')" @click="handleOpenLock">
        <LockKeyhole class="size-4" aria-hidden="true"/>
      </VbenIconButton>
    </template>
    {{ $t('ui.widgets.lockScreen.title') }}
  </VbenTooltip>
  <LockModal
    v-if="preferences.widget.lockScreen"
    :avatar="avatar"
    :text="text"
    @submit="handleSubmitLock"
  />

  <LogoutModal
    :cancel-text="$t('common.cancel')"
    :confirm-text="$t('common.confirm')"
    :fullscreen-button="false"
    :title="$t('common.prompt')"
    centered
    content-class="px-8 min-h-10"
    footer-class="border-none mb-3 mr-3"
    header-class="border-none"
  >
    {{ $t('ui.widgets.logoutTip') }}
  </LogoutModal>

  <DropdownMenu v-model:open="openPopover">
    <DropdownMenuTrigger ref="refTrigger" :disabled="props.trigger === 'hover'">
      <div
        class="header-user-dropdown ml-1 mr-2 cursor-pointer rounded-full px-1.5 py-1"
      >
        <div class="flex items-center gap-2">
          <VbenAvatar :alt="text" :src="avatar" class="size-8" dot />
          <span
            v-if="text"
            class="user-dropdown-trigger__name min-w-[3em] max-w-[8em] truncate text-sm font-medium"
          >
            {{ text }}
          </span>
        </div>
      </div>
    </DropdownMenuTrigger>
    <DropdownMenuContent
      class="mr-2 min-w-[15rem] p-0 pb-1"
      :class="{ 'overflow-visible': $slots.afterProfile }"
      :style="{
        backgroundColor: 'hsl(var(--header-menu-background, var(--popover)))',
      }"
    >
      <div ref="refContent">
        <DropdownMenuLabel class="flex items-center p-3">
          <VbenAvatar
            :alt="text"
            :src="avatar"
            class="size-12"
            dot
            dot-class="bottom-0 right-1 border-2 size-4 bg-green-500"
          />
          <div class="ml-2 w-full">
            <div
              v-if="tagText || text || $slots.tagText"
              class="text-foreground mb-1 flex items-center text-sm font-medium"
            >
              {{ text }}
              <slot name="tagText">
                <Badge v-if="tagText" class="ml-2 text-green-400">
                  {{ tagText }}
                </Badge>
              </slot>
            </div>
            <div class="text-muted-foreground text-xs font-normal">
              {{ description }}
            </div>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator
          v-if="profileMenu || systemMenus?.length || menus?.length"
        />
        <DropdownMenuItem
          v-if="profileMenu"
          :key="profileMenu.id || profileMenu.text"
          class="mx-1 flex cursor-pointer items-center rounded-sm py-1 leading-8"
          :disabled="profileMenu.disabled"
          @select="handleMenuClick(profileMenu.handler, profileMenu.disabled)"
        >
          <VbenIcon :icon="profileMenu.icon" class="mr-2 size-4" />
          {{ profileMenu.text }}
        </DropdownMenuItem>
        <DropdownMenuSeparator
          v-if="profileMenu && (systemMenus?.length || menus?.length)"
        />
        <template v-if="$slots.afterProfile">
          <slot name="afterProfile" />
          <DropdownMenuSeparator />
        </template>
        <DropdownMenuItem
          v-for="menu in systemMenus"
          :key="menu.id || menu.text"
          class="mx-1 flex cursor-pointer items-center rounded-sm py-1 leading-8"
          :disabled="menu.disabled"
          @select="handleMenuClick(menu.handler, menu.disabled)"
        >
          <VbenIcon :icon="menu.icon" class="mr-2 size-4" />
          {{ menu.text }}
        </DropdownMenuItem>
        <DropdownMenuSeparator v-if="systemMenus?.length && menus?.length" />
        <DropdownMenuItem
          v-for="menu in menus"
          :key="menu.id || menu.text"
          class="mx-1 flex cursor-pointer items-center rounded-sm py-1 leading-8"
          :disabled="menu.disabled"
          @select="handleMenuClick(menu.handler, menu.disabled)"
        >
          <VbenIcon :icon="menu.icon" class="mr-2 size-4" />
          {{ menu.text }}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          v-if="preferences.widget.lockScreen"
          class="mx-1 flex cursor-pointer items-center rounded-sm py-1 leading-8"
          @select="handleOpenLock"
        >
          <LockKeyhole class="mr-2 size-4" />
          {{ $t('ui.widgets.lockScreen.title') }}
          <DropdownMenuShortcut v-if="enableLockScreenShortcutKey">
            {{ altView }} L
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuSeparator v-if="preferences.widget.lockScreen" />
        <DropdownMenuItem
          class="mx-1 flex cursor-pointer items-center rounded-sm py-1 leading-8"
          @select="handleLogout"
        >
          <LogOut class="mr-2 size-4" />
          {{ $t('common.logout') }}
          <DropdownMenuShortcut v-if="enableLogoutShortcutKey">
            {{ altView }} Q
          </DropdownMenuShortcut>
        </DropdownMenuItem>
      </div>
    </DropdownMenuContent>
  </DropdownMenu>
</template>

<style lang="scss" scoped>
.header-user-dropdown {
  background-color: var(--header-control-background, transparent);
  color: var(--header-control-foreground, inherit);

  &__name {
    color: inherit;
  }

  &:hover {
    background-color: var(
      --header-control-background-hover,
      hsl(var(--accent))
    );
    color: var(--header-control-foreground, hsl(var(--accent-foreground)));
  }
}

:deep([data-state='open']) .header-user-dropdown {
  background-color: var(--header-control-background-hover, hsl(var(--accent)));
  color: var(--header-control-foreground, hsl(var(--accent-foreground)));
}
</style>
