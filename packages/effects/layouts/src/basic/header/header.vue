<script lang="ts" setup>
import type { PropType, VNodeChild } from 'vue';

import { computed, defineComponent, inject, ref, useSlots, watch } from 'vue';

import { useRefresh } from '@vben/runtime/hooks';
import type { TabMode } from '../page-mode';
import { IconifyIcon, RotateCw } from '@vben/runtime/icons';
import { $t } from '@vben/runtime/locales';
import { useAccessStore, useUserStore } from '@vben/runtime/stores';

import { preferences, usePreferences } from '@vben-core/foundation/preferences';
import {
  VbenFullScreen,
  VbenIconButton,
  VbenTooltip,
} from '@vben-core/ui/shadcn';

import { useElementSize, useEventListener } from '@vueuse/core';

import {
  GlobalSearch,
  LanguageToggle,
  PreferencesButton,
  ThemeToggle,
  TimezoneButton,
} from '../../widgets';
import { getLayoutHeaderExtensionAreaItems } from './header-extension-area';

interface Props {
  /**
   * Logo 主题
   */
  theme?: string;
}

defineOptions({
  name: 'LayoutHeader',
});

withDefaults(defineProps<Props>(), {
  theme: 'light',
});

const REFERENCE_VALUE = 50;
const tabMode=inject<TabMode | null>('levin:tab-mode',null);

const accessStore = useAccessStore();
const userStore = useUserStore();
const { globalSearchShortcutKey, preferencesButtonPosition } = usePreferences();
const slots = useSlots();
const { refresh } = useRefresh();
const headerTopCenterItems = getLayoutHeaderExtensionAreaItems('center');
const headerTopRightItems = getLayoutHeaderExtensionAreaItems('right');
const showHeaderTopCenter = computed(() => {
  return Boolean(
    slots['header-top-center'] || headerTopCenterItems.value.length > 0,
  );
});
const showHeaderTopRight = computed(() => {
  return Boolean(
    slots['header-top-right'] || headerTopRightItems.value.length > 0,
  );
});
// 同一组控件始终只挂载一次，收纳时保留扩展的状态。
// ResizeObserver 返回布局像素，不再乘除根元素的 zoom。
const centerArea = ref<HTMLElement>();
const centerItems = ref<HTMLElement>();
const rightItems = ref<HTMLElement>();
const tools = ref<HTMLElement>();
const quickActions = ref<HTMLElement[]>([]);
const centerTrigger = ref<HTMLButtonElement>();
const { width: available } = useElementSize(centerArea);
const { width: centerWidth } = useElementSize(centerItems);
const { width: rightWidth } = useElementSize(rightItems);
const { width: toolsWidth } = useElementSize(tools);
const { width: triggerWidth } = useElementSize(centerTrigger);
const { width: quickWidth } = useElementSize(
  computed(() => quickActions.value[0]),
);
// 菜单中快捷按钮横排，恢复到顶栏时只占一个与更多按钮等宽的图标位。
const fixedWidth = computed(() => {
  const expanded = triggerWidth.value
    ? Math.max(0, quickWidth.value - triggerWidth.value)
    : 0;
  return rightWidth.value + toolsWidth.value - expanded;
});
const required = computed(() => centerWidth.value + fixedWidth.value);
const compactCenter = computed(() => required.value > available.value + 0.5);
const compactRight = computed(
  () =>
    compactCenter.value &&
    fixedWidth.value + triggerWidth.value > available.value + 0.5,
);
const centerOpen = ref(false);
watch([compactCenter, compactRight], () => {
  centerOpen.value = false;
});
useEventListener(
  'pointerdown',
  (event) => {
    if (
      centerOpen.value &&
      centerArea.value &&
      !event.composedPath().includes(centerArea.value)
    ) {
      centerOpen.value = false;
    }
  },
  { capture: true },
);

function closeCenter() {
  if (!centerOpen.value) return;
  centerOpen.value = false;
  centerTrigger.value?.focus();
}

const HeaderExtensionAreaRender = defineComponent({
  name: 'HeaderExtensionAreaRender',
  props: {
    render: {
      required: true,
      type: Function as PropType<() => VNodeChild>,
    },
  },
  setup(props) {
    return () => props.render();
  },
});

const quickActionSlots = computed(() => {
  const list: string[] = [];
  if (
    preferencesButtonPosition.value.header &&
    userStore.userInfo?.superAdmin === true
  ) {
    list.push('preferences');
  }
  if (preferences.widget.themeToggle) {
    list.push('theme-toggle');
  }
  if (preferences.widget.languageToggle) {
    list.push('language-toggle');
  }
  if (preferences.widget.timezone) {
    list.push('timezone');
  }
  if (preferences.widget.fullscreen) {
    list.push('fullscreen');
  }
  return list;
});

// 未接入业务身份的独立布局沿用原有组件偏好。
const showGlobalSearch = inject('vben:showGlobalSearch', computed(() => true));
const ACCOUNT_INDEX = REFERENCE_VALUE + 100;
const rightSlots = computed(() => {
  const list = [{ index: ACCOUNT_INDEX, name: 'user-dropdown' }];
  if (showGlobalSearch.value && preferences.widget.globalSearch) {
    list.push({
      index: REFERENCE_VALUE,
      name: 'global-search',
    });
  }

  if (tabMode) list.push({index:REFERENCE_VALUE+5,name:'tabbar-switch'});
  if (quickActionSlots.value.length > 0) {
    list.push({
      index: REFERENCE_VALUE + 10,
      name: 'quick-actions',
    });
  }
  if (preferences.widget.notification) {
    list.push({
      index: REFERENCE_VALUE + 60,
      name: 'notification',
    });
  }

  Object.keys(slots).forEach((key) => {
    const name = key.split('-');
    if (key.startsWith('header-right')) {
      list.push({ index: Number(name[2]), name: key });
    }
  });
  return list.toSorted((a, b) => a.index - b.index);
});

// 账号及排在它之后的自定义插槽始终留在顶栏。
const actionSlots = computed(() =>
  rightSlots.value.filter((slot) => slot.index < ACCOUNT_INDEX),
);
const accountSlots = computed(() =>
  rightSlots.value.filter((slot) => slot.index >= ACCOUNT_INDEX),
);

const leftSlots = computed(() => {
  const list: Array<{ index: number; name: string }> = [];

  if (preferences.widget.refresh) {
    list.push({
      index: 0,
      name: 'refresh',
    });
  }

  Object.keys(slots).forEach((key) => {
    const name = key.split('-');
    if (key.startsWith('header-left')) {
      list.push({ index: Number(name[2]), name: key });
    }
  });
  return list.toSorted((a, b) => a.index - b.index);
});
</script>

<template>
  <div
    class="layout-header-font-scale relative flex h-full min-w-0 flex-1 items-center"
  >
    <template
      v-for="slot in leftSlots.filter((item) => item.index < REFERENCE_VALUE)"
      :key="slot.name"
    >
      <slot :name="slot.name">
        <template v-if="slot.name === 'refresh'">
          <VbenIconButton
            class="header-theme-control my-0 mr-1 rounded-md"
            @click="refresh"
          >
            <RotateCw class="size-4" />
          </VbenIconButton>
        </template>
      </slot>
    </template>
    <!-- 从当前页面开始显示，长路径可向前滚动，不压缩每一段文字。 -->
    <div
      dir="rtl"
      class="hidden min-w-0 overflow-x-auto lg:block"
      data-testid="header-breadcrumb"
    >
      <div dir="ltr" class="w-max"><slot name="breadcrumb"></slot></div>
    </div>
    <template
      v-for="slot in leftSlots.filter((item) => item.index > REFERENCE_VALUE)"
      :key="slot.name"
    >
      <slot :name="slot.name"></slot>
    </template>
    <div
      :class="`menu-align-${preferences.header.menuAlign}`"
      class="flex h-full min-w-0 flex-1 items-center"
    >
      <slot name="menu"></slot>
    </div>
    <div
      v-if="showHeaderTopCenter || showHeaderTopRight || actionSlots.length > 0"
      ref="centerArea"
      class="header-center ml-1 flex h-full min-w-8 items-center justify-end"
      :class="{ relative: !compactRight }"
      :style="{ flexBasis: `${required}px` }"
      data-testid="header-top-center-extensions"
      @keydown.esc="closeCenter"
    >
      <button
        v-if="compactCenter"
        ref="centerTrigger"
        type="button"
        class="hover:bg-accent size-8 shrink-0 rounded-md"
        aria-label="更多顶栏操作"
        :aria-expanded="centerOpen"
        @click="centerOpen = !centerOpen"
      >
        ⋯
      </button>
      <div
        :class="compactRight ? 'header-overflow right-0' : 'contents'"
        :inert="compactRight && !centerOpen"
        :aria-hidden="compactRight && !centerOpen"
      >
        <div
          v-if="showHeaderTopCenter"
          class="max-w-full overflow-x-auto"
          data-testid="header-center-content"
          :class="{
            'header-overflow left-0': compactCenter && !compactRight,
            'h-full': !compactCenter,
          }"
          :inert="compactCenter && !centerOpen"
          :aria-hidden="compactCenter && !centerOpen"
        >
          <div ref="centerItems" class="flex h-full w-max items-center gap-2">
            <slot name="header-top-center"></slot>
            <template v-for="item in headerTopCenterItems" :key="item.id">
              <div class="flex h-full min-w-0 items-center" :class="item.class">
                <component
                  :is="item.component"
                  v-if="item.component"
                  v-bind="item.props"
                />
                <HeaderExtensionAreaRender
                  v-else-if="item.render"
                  :render="item.render"
                />
              </div>
            </template>
          </div>
        </div>
        <div
          v-if="showHeaderTopRight"
          ref="rightItems"
          class="flex w-max shrink-0 items-center gap-2"
          :class="compactRight ? 'max-w-full flex-wrap' : 'h-full'"
        >
          <slot name="header-top-right"></slot>
          <template v-for="item in headerTopRightItems" :key="item.id">
            <div class="flex h-full min-w-0 items-center" :class="item.class">
              <component
                :is="item.component"
                v-if="item.component"
                v-bind="item.props"
              />
              <HeaderExtensionAreaRender
                v-else-if="item.render"
                :render="item.render"
              />
            </div>
          </template>
        </div>
        <div
          ref="tools"
          class="flex w-max shrink-0 items-center"
          :class="{ 'h-full': !compactRight }"
        >
          <template v-for="slot in actionSlots" :key="slot.name">
            <slot :name="slot.name">
              <template v-if="slot.name === 'global-search'">
                <GlobalSearch
                  :enable-shortcut-key="globalSearchShortcutKey"
                  :menus="accessStore.accessMenus"
                  class="mr-1 hidden 2xl:block"
                />
              </template>

              <VbenTooltip v-else-if="slot.name === 'tabbar-switch' && tabMode" :delay-duration="600">
                <template #trigger>
                  <VbenIconButton class="header-theme-control tabbar-toggle rounded-md" aria-label="标签栏"
                    :aria-pressed="tabMode.visible.value"
                    @click="tabMode.change(!tabMode.visible.value)">
                    <IconifyIcon class="size-4" icon="lucide:panel-top" />
                  </VbenIconButton>
                </template>
                {{ tabMode.visible.value ? '隐藏标签栏' : '显示标签栏' }}
              </VbenTooltip>
              <template v-else-if="slot.name === 'quick-actions'">
                <div
                  :aria-label="$t('ui.widgets.quickActions')"
                  ref="quickActions"
                  class="header-quick-actions"
                  data-testid="header-quick-actions"
                  role="group"
                >
                  <div class="header-quick-actions__list">
                    <VbenTooltip
                      v-if="quickActionSlots.includes('preferences')"
                      side="left"
                    >
                      <template #trigger>
                        <div class="header-quick-actions__item">
                          <PreferencesButton />
                        </div>
                      </template>
                      {{ $t('ui.widgets.interfaceSettings') }}
                    </VbenTooltip>
                    <VbenTooltip
                      v-if="quickActionSlots.includes('theme-toggle')"
                      side="left"
                    >
                      <template #trigger>
                        <div class="header-quick-actions__item">
                          <ThemeToggle class="mt-[0.125rem]" />
                        </div>
                      </template>
                      {{ $t('ui.widgets.theme') }}
                    </VbenTooltip>
                    <VbenTooltip
                      v-if="quickActionSlots.includes('language-toggle')"
                      side="left"
                    >
                      <template #trigger>
                        <div class="header-quick-actions__item">
                          <LanguageToggle />
                        </div>
                      </template>
                      {{ $t('ui.widgets.language') }}
                    </VbenTooltip>
                    <VbenTooltip
                      v-if="quickActionSlots.includes('timezone')"
                      side="left"
                    >
                      <template #trigger>
                        <div class="header-quick-actions__item">
                          <TimezoneButton class="mt-[0.125rem]" />
                        </div>
                      </template>
                      {{ $t('ui.widgets.timezone.setTimezone') }}
                    </VbenTooltip>
                    <VbenTooltip
                      v-if="quickActionSlots.includes('fullscreen')"
                      side="left"
                    >
                      <template #trigger>
                        <div class="header-quick-actions__item">
                          <VbenFullScreen />
                        </div>
                      </template>
                      {{ $t('ui.widgets.fullscreen') }}
                    </VbenTooltip>
                  </div>
                </div>
              </template>
            </slot>
          </template>
        </div>
      </div>
    </div>
    <div
      class="relative z-20 flex h-full min-w-max shrink-0 items-center"
      data-testid="header-right-fixed-controls"
    >
      <slot
        v-for="slot in accountSlots"
        :key="slot.name"
        :name="slot.name"
      ></slot>
    </div>
  </div>
</template>

<style scoped>
.tabbar-toggle {
  --header-control-background: transparent;
}

.tabbar-toggle[aria-pressed='true'] {
  --header-control-background: hsl(var(--primary) / 12%);
  --header-control-background-hover: hsl(var(--primary) / 18%);
  --header-control-foreground: hsl(var(--primary));

  box-shadow: inset 0 0.0625rem 0.1875rem hsl(var(--primary) / 24%);
}

.header-center {
  flex-shrink: 10000;
}

.header-overflow {
  @apply bg-popover text-popover-foreground absolute top-full z-50 flex w-max max-w-full flex-col items-start gap-2 rounded-md border p-2 shadow-md;

  max-height: calc(var(--admin-interface-viewport-height, 100vh) - 5rem);
  overflow: auto;
}

.header-overflow.right-0 {
  /* 可向左覆盖侧栏占位，给小屏的大字号选择器留出完整宽度。 */
  max-width: calc(var(--admin-interface-viewport-width, 100vw) - 2.75rem);
}

.header-overflow[aria-hidden='true'] {
  visibility: hidden;
}

.layout-header-font-scale {
  container-type: inline-size;
  font-size: var(--font-size-header-menu);
}

@container (max-width: 18rem) {
  .layout-header-font-scale :deep(.user-dropdown-trigger__name) {
    display: none;
  }
}

/* 面包屑有独立字号，避免顶栏通用文字样式覆盖它。 */
.layout-header-font-scale :deep(.breadcrumb-font-scale),
.layout-header-font-scale
  :deep(.breadcrumb-font-scale :is(a, button, div, li, ol, span)) {
  font-size: var(--font-size-breadcrumb) !important;
}

.layout-header-font-scale :deep(:is(a, button, input, kbd, p, span)) {
  font-size: inherit !important;
}
</style>
<style lang="scss" scoped>
.menu-align-start {
  --menu-align: start;
}

.menu-align-center {
  --menu-align: center;
}

.menu-align-end {
  --menu-align: end;
}

.header-overflow .header-quick-actions {
  width: auto;

  .header-quick-actions__list {
    position: static;
    flex-direction: row;
    overflow: visible;
  }
}

.header-quick-actions {
  @apply relative z-30 flex size-8 shrink-0 items-start justify-end;

  &__list {
    @apply absolute -right-px top-0 flex max-h-8 flex-col items-center overflow-hidden rounded-md border border-transparent bg-transparent transition-[max-height,box-shadow,background-color] duration-200;
  }

  &__item {
    @apply flex size-8 shrink-0 items-center justify-center;

    :deep(button) {
      background-color: var(--header-control-background, transparent);
      color: var(--header-control-foreground, inherit);
    }

    :deep(button:hover) {
      background-color: var(
        --header-control-background-hover,
        hsl(var(--accent))
      );
    }

    :deep(svg) {
      color: currentColor;
    }
  }

  &:focus-within,
  &:hover {
    .header-quick-actions__list {
      @apply max-h-48 overflow-visible shadow-md;
      border-color: var(--header-control-border, hsl(var(--border)));
      background-color: var(--header-control-surface, hsl(var(--popover)));
    }
  }
}
</style>
