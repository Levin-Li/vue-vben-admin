<script lang="ts" setup>
import type { HoverCardContentProps } from '@vben-core/ui/shadcn';

import type { MenuItemRegistered, MenuProvider, SubMenuProps } from '../types';

import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue';

import { useNamespace } from '@vben-core/foundation/composables';
import { VbenHoverCard } from '@vben-core/ui/shadcn';

import {
  createSubMenuContext,
  useMenu,
  useMenuContext,
  useMenuStyle,
  useSubMenuContext,
} from '../hooks';
import CollapseTransition from './collapse-transition.vue';
import SubMenuContent from './sub-menu-content.vue';

interface Props extends SubMenuProps {
  isSubMenuMore?: boolean;
}

defineOptions({ name: 'SubMenu' });

const props = withDefaults(defineProps<Props>(), {
  disabled: false,
  isSubMenuMore: false,
});

const { parentMenu, parentPaths } = useMenu();
const { b, is } = useNamespace('sub-menu');
const nsMenu = useNamespace('menu');
const rootMenu = useMenuContext();
const subMenu = useSubMenuContext();
const subMenuStyle = useMenuStyle(subMenu);

const mouseInChild = ref(false);

const items = ref<MenuProvider['items']>({});
const subMenus = ref<MenuProvider['subMenus']>({});
const timer = ref<null | ReturnType<typeof setTimeout>>(null);

createSubMenuContext({
  addSubMenu,
  handleMouseleave,
  level: (subMenu?.level ?? 0) + 1,
  mouseInChild,
  removeSubMenu,
});

const opened = computed(() => {
  return rootMenu?.openedMenus.includes(props.path);
});
const isTopLevelMenuSubmenu = computed(
  () => parentMenu.value?.type.name === 'Menu',
);
const mode = computed(() => rootMenu?.props.mode ?? 'vertical');
const rounded = computed(() => rootMenu?.props.rounded);
const currentLevel = computed(() => subMenu?.level ?? 0);
const isFirstLevel = computed(() => {
  return currentLevel.value === 1;
});

const contentProps = computed((): HoverCardContentProps => {
  const isHorizontal = mode.value === 'horizontal';
  const side = isHorizontal && isFirstLevel.value ? 'bottom' : 'right';
  return {
    collisionPadding: { top: 20 },
    side,
    sideOffset: isHorizontal ? 5 : 8,
  };
});

const active = computed(() => {
  let isActive = false;

  Object.values(items.value).forEach((item) => {
    if (item.active) {
      isActive = true;
    }
  });

  Object.values(subMenus.value).forEach((subItem) => {
    if (subItem.active) {
      isActive = true;
    }
  });
  return isActive;
});

function addSubMenu(subMenu: MenuItemRegistered) {
  subMenus.value[subMenu.path] = subMenu;
}

function removeSubMenu(subMenu: MenuItemRegistered) {
  Reflect.deleteProperty(subMenus.value, subMenu.path);
}

/**
 * 点击submenu展开/关闭
 */
function handleClick() {
  const mode = rootMenu?.props.mode;
  if (
    // 当前菜单禁用时，不展开
    props.disabled ||
    (rootMenu?.props.collapse && mode === 'vertical') ||
    // 水平模式下不展开
    mode === 'horizontal'
  ) {
    return;
  }

  rootMenu?.handleSubMenuClick({
    active: active.value,
    parentPaths: parentPaths.value,
    path: props.path,
  });

  if (props.navigateOnClick) {
    rootMenu?.handleMenuItemClick({
      parentPaths: parentPaths.value,
      path: props.path,
    });
  }
}

const trigger = ref<HTMLElement>();
const popup = ref<HTMLElement>();
let gapEvents: AbortController | undefined;

function stopGapTracking() {
  gapEvents?.abort();
  gapEvents = undefined;
}

// 浮层由 Portal 挂载，触发项与浮层间没有共同的悬停元素。
// 仅在穿过实际空隙时监听位置，不增加覆盖其他控件的透明层。
function leaveThroughGap(event: MouseEvent, fromPopup = false) {
  const anchor = trigger.value;
  const panel = popup.value?.parentElement;
  if (!opened.value || mode.value !== 'vertical' || !anchor || !panel) {
    handleMouseleave(fromPopup);
    return;
  }
  const a = anchor.getBoundingClientRect();
  const b = panel.getBoundingClientRect();
  const [left, right] = b.left > a.left ? [a, b] : [b, a];
  const inGap = ({ clientX: x, clientY: y }: MouseEvent) =>
    right.left > left.right &&
    x >= left.right - 1 &&
    x <= right.left + 1 &&
    y >= Math.min(a.top, b.top) &&
    y <= Math.max(a.bottom, b.bottom);
  if (!inGap(event)) {
    handleMouseleave(fromPopup);
    return;
  }
  stopGapTracking();
  gapEvents = new AbortController();
  const { signal } = gapEvents;
  const leave = () => {
    stopGapTracking();
    handleMouseleave(fromPopup);
  };
  document.addEventListener(
    'mousemove',
    (e) => {
      if (!inGap(e)) leave();
    },
    { capture: true, signal },
  );
  document.addEventListener('mouseleave', leave, { signal });
  window.addEventListener('blur', leave, { signal });
  window.addEventListener('resize', leave, { signal });
}

watch(opened, stopGapTracking);

function handleMouseenter(event: FocusEvent | MouseEvent, showTimeout = 300) {
  stopGapTracking();
  if (event.type === 'focus') {
    return;
  }

  if (
    (!rootMenu?.props.collapse && rootMenu?.props.mode === 'vertical') ||
    props.disabled
  ) {
    if (subMenu) {
      subMenu.mouseInChild.value = true;
    }
    return;
  }
  if (subMenu) {
    subMenu.mouseInChild.value = true;
  }

  timer.value && window.clearTimeout(timer.value);
  timer.value = setTimeout(() => {
    rootMenu?.openMenu(props.path, parentPaths.value);
  }, showTimeout);
  parentMenu.value?.vnode.el?.dispatchEvent(new MouseEvent('mouseenter'));
}

function handleMouseleave(deepDispatch = false) {
  if (
    !rootMenu?.props.collapse &&
    rootMenu?.props.mode === 'vertical' &&
    subMenu
  ) {
    subMenu.mouseInChild.value = false;
    return;
  }

  timer.value && window.clearTimeout(timer.value);

  if (subMenu) {
    subMenu.mouseInChild.value = false;
  }
  const closeDelay =
    mode.value === 'vertical' && rootMenu?.props.collapse ? 600 : 300;
  timer.value = setTimeout(() => {
    // 切换分组后，旧的关闭计时器不能重置新分组的展开状态。
    if (opened.value && !mouseInChild.value) {
      rootMenu?.closeMenu(props.path, parentPaths.value);
    }
  }, closeDelay);

  if (deepDispatch) {
    subMenu?.handleMouseleave?.(true);
  }
}

const menuIcon = computed(() =>
  active.value ? props.activeIcon || props.icon : props.icon,
);

const item = reactive({
  active,
  parentPaths,
  path: props.path,
});

onMounted(() => {
  subMenu?.addSubMenu?.(item);
  rootMenu?.addSubMenu?.(item);
});

onBeforeUnmount(() => {
  stopGapTracking();
  if (timer.value) window.clearTimeout(timer.value);
  subMenu?.removeSubMenu?.(item);
  rootMenu?.removeSubMenu?.(item);
});
</script>
<template>
  <li
    ref="trigger"
    :class="[
      b(),
      is('opened', opened),
      is('active', active),
      is('disabled', disabled),
    ]"
    @focus="handleMouseenter"
    @mouseenter="handleMouseenter"
    @mouseleave="leaveThroughGap($event)"
  >
    <template v-if="rootMenu.isMenuPopup">
      <VbenHoverCard
        :content-class="[
          rootMenu.theme,
          nsMenu.e('popup-container'),
          is(rootMenu.theme, true),
          'overflow-auto',
          'max-h-[calc(var(--reka-hover-card-content-available-height)-1.25rem)]',
          mode === 'horizontal' ? 'is-horizontal' : '',
        ]"
        :content-props="contentProps"
        :content-style="rootMenu.props.popupStyle"
        :open="opened"
        :open-delay="0"
      >
        <template #trigger>
          <SubMenuContent
            :class="is('active', active)"
            :disabled="disabled"
            :icon="menuIcon"
            :is-menu-more="isSubMenuMore"
            :is-top-level-menu-submenu="isTopLevelMenuSubmenu"
            :level="currentLevel"
            :path="path"
            @click.stop="handleClick"
            @selectstart.prevent
          >
            <template #title>
              <slot name="title"></slot>
            </template>
          </SubMenuContent>
        </template>
        <div
          ref="popup"
          :class="[nsMenu.is(mode, true), nsMenu.e('popup')]"
          @focus="(e) => handleMouseenter(e, 100)"
          @mouseenter="(e) => handleMouseenter(e, 100)"
          @mouseleave="leaveThroughGap($event, true)"
        >
          <ul
            :class="[nsMenu.b(), is('rounded', rounded)]"
            :style="subMenuStyle"
          >
            <slot></slot>
          </ul>
        </div>
      </VbenHoverCard>
    </template>

    <template v-else>
      <SubMenuContent
        :class="is('active', active)"
        :disabled="disabled"
        :icon="menuIcon"
        :is-menu-more="isSubMenuMore"
        :is-top-level-menu-submenu="isTopLevelMenuSubmenu"
        :level="currentLevel"
        :path="path"
        @click.stop="handleClick"
        @selectstart.prevent
      >
        <slot name="content"></slot>
        <template #title>
          <slot name="title"></slot>
        </template>
      </SubMenuContent>
      <CollapseTransition>
        <ul
          v-show="opened"
          :class="[nsMenu.b(), is('rounded', rounded)]"
          :style="subMenuStyle"
        >
          <slot></slot>
        </ul>
      </CollapseTransition>
    </template>
  </li>
</template>
