<script lang="ts" setup>
import type { UseResizeObserverReturn } from '@vueuse/core';

import type { SetupContext, VNodeArrayChildren } from 'vue';

import type {
  MenuItemClicked,
  MenuItemRegistered,
  MenuProps,
  MenuProvider,
} from '../types';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  toRef,
  useSlots,
  watch,
  watchEffect,
} from 'vue';

import { useNamespace } from '@vben-core/foundation/composables';
import { Ellipsis } from '@vben-core/foundation/icons';

import { useResizeObserver } from '@vueuse/core';

import {
  createMenuContext,
  createSubMenuContext,
  useMenuStyle,
} from '../hooks';
import { useMenuScroll } from '../hooks/use-menu-scroll';
import { flattedChildren } from '../utils';
import SubMenu from './sub-menu.vue';
import { menuIndicatorStyle } from './menu-indicator';

interface Props extends MenuProps {}

defineOptions({ name: 'Menu' });

const props = withDefaults(defineProps<Props>(), {
  accordion: true,
  collapse: false,
  mode: 'vertical',
  rounded: true,
  theme: 'dark',
  scrollToActive: false,
});

const emit = defineEmits<{
  close: [string, string[]];
  open: [string, string[]];
  select: [string, string[]];
}>();

const { b, is } = useNamespace('menu');
const menuStyle = useMenuStyle();
const slots: SetupContext['slots'] = useSlots();
const menu = ref<HTMLUListElement>();
const sliceIndex = ref(-1);
const openedMenus = ref<MenuProvider['openedMenus']>(
  props.defaultOpeneds && !props.collapse ? [...props.defaultOpeneds] : [],
);
const activePath = ref<MenuProvider['activePath']>(props.defaultActive);
const items = ref<MenuProvider['items']>({});
const subMenus = ref<MenuProvider['subMenus']>({});
const mouseInChild = ref(false);
const indicatorStyle = ref<Record<string, string>>({ opacity: '0' });
let indicatorFrame = 0;
let indicatorObserver: MutationObserver | undefined;
let indicatorResizeObserver: ResizeObserver | undefined;

// 依据真实菜单布局定位指示器，展开和收起时持续跟随目标位置。
function updateIndicator() {
  const root = menu.value;
  if (!root || props.mode !== 'vertical') return;
  const target = root.querySelector<HTMLElement>(
    'li[role="menuitem"].is-active',
  );
  if (!target || !target.getClientRects().length) {
    indicatorStyle.value = { opacity: '0' };
    return;
  }
  indicatorStyle.value = menuIndicatorStyle(root, target);
}

function scheduleIndicator() {
  cancelAnimationFrame(indicatorFrame);
  const duration = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue(
      '--sidebar-animation-duration',
    ),
  );
  const until =
    performance.now() + (Number.isFinite(duration) ? duration : 560) + 50;
  const frame = () => {
    updateIndicator();
    if (performance.now() < until)
      indicatorFrame = requestAnimationFrame(frame);
  };
  indicatorFrame = requestAnimationFrame(frame);
}

onMounted(() => {
  if (!menu.value || props.mode !== 'vertical') return;
  indicatorObserver = new MutationObserver((mutations) => {
    if (
      mutations.some(
        (mutation) =>
          !(mutation.target instanceof Element) ||
          !mutation.target.classList.contains('menu-sliding-indicator'),
      )
    ) {
      scheduleIndicator();
    }
  });
  indicatorObserver.observe(menu.value, {
    attributes: true,
    childList: true,
    subtree: true,
    attributeFilter: ['class', 'style'],
  });
  indicatorResizeObserver = new ResizeObserver(scheduleIndicator);
  indicatorResizeObserver.observe(menu.value);
  window.addEventListener('admin-interface-scale-change', scheduleIndicator);
  scheduleIndicator();
});
onBeforeUnmount(() => {
  cancelAnimationFrame(indicatorFrame);
  indicatorObserver?.disconnect();
  indicatorResizeObserver?.disconnect();
  window.removeEventListener('admin-interface-scale-change', scheduleIndicator);
});

const isMenuPopup = computed<MenuProvider['isMenuPopup']>(() => {
  return (
    props.mode === 'horizontal' || (props.mode === 'vertical' && props.collapse)
  );
});

const getSlot = computed(() => {
  // 更新插槽内容
  const defaultSlots: VNodeArrayChildren = slots.default?.() ?? [];

  const originalSlot = flattedChildren(defaultSlots) as VNodeArrayChildren;
  const slotDefault =
    sliceIndex.value === -1
      ? originalSlot
      : originalSlot.slice(0, sliceIndex.value);

  const slotMore =
    sliceIndex.value === -1 ? [] : originalSlot.slice(sliceIndex.value);

  return { showSlotMore: slotMore.length > 0, slotDefault, slotMore };
});

watch(
  () => props.collapse,
  (value) => {
    if (value) openedMenus.value = [];
  },
);

watch(items.value, initMenu);

watch(
  () => props.defaultActive,
  (currentActive = '') => {
    if (!items.value[currentActive]) {
      activePath.value = '';
    }
    updateActiveName(currentActive);
  },
);

let resizeStopper: UseResizeObserverReturn['stop'];
watchEffect(() => {
  if (props.mode === 'horizontal') {
    resizeStopper = useResizeObserver(menu, handleResize).stop;
  } else {
    resizeStopper?.();
  }
});

// 将响应式菜单状态先独立构造，避免在注入调用处递归展开完整组件类型。
const menuContext = reactive({
  activePath,
  addMenuItem,
  addSubMenu,
  closeMenu,
  handleMenuItemClick,
  handleSubMenuClick,
  isMenuPopup,
  openedMenus,
  openMenu,
  props,
  removeMenuItem,
  removeSubMenu,
  subMenus,
  theme: toRef(props, 'theme'),
  items,
});
createMenuContext(menuContext as unknown as MenuProvider);

createSubMenuContext({
  addSubMenu,
  level: 1,
  mouseInChild,
  removeSubMenu,
});

function calcMenuItemWidth(menuItem: HTMLElement) {
  const computedStyle = getComputedStyle(menuItem);
  const marginLeft = Number.parseInt(computedStyle.marginLeft, 10);
  const marginRight = Number.parseInt(computedStyle.marginRight, 10);
  return menuItem.offsetWidth + marginLeft + marginRight || 0;
}

function calcSliceIndex() {
  if (!menu.value) {
    return -1;
  }
  const items = [...(menu.value?.childNodes ?? [])].filter(
    (item) =>
      // remove comment type node #12634
      item.nodeName !== '#comment' &&
      (item.nodeName !== '#text' || item.nodeValue),
  ) as HTMLElement[];

  const moreItemWidth = 46;
  const computedMenuStyle = getComputedStyle(menu?.value);

  const paddingLeft = Number.parseInt(computedMenuStyle.paddingLeft, 10);
  const paddingRight = Number.parseInt(computedMenuStyle.paddingRight, 10);
  const menuWidth = menu.value?.clientWidth - paddingLeft - paddingRight;

  let calcWidth = 0;
  let sliceIndex = 0;
  items.forEach((item, index) => {
    calcWidth += calcMenuItemWidth(item);
    if (calcWidth <= menuWidth - moreItemWidth) {
      sliceIndex = index + 1;
    }
  });
  return sliceIndex === items.length ? -1 : sliceIndex;
}

function debounce(fn: () => void, wait = 33.34) {
  let timer: null | ReturnType<typeof setTimeout>;
  return () => {
    timer && clearTimeout(timer);
    timer = setTimeout(() => {
      fn();
    }, wait);
  };
}

let isFirstTimeRender = true;
function handleResize() {
  if (sliceIndex.value === calcSliceIndex()) {
    return;
  }
  const callback = () => {
    sliceIndex.value = -1;
    nextTick(() => {
      sliceIndex.value = calcSliceIndex();
    });
  };
  callback();
  // // execute callback directly when first time resize to avoid shaking
  isFirstTimeRender ? callback() : debounce(callback)();
  isFirstTimeRender = false;
}

const enableScroll = computed(
  () => props.scrollToActive && props.mode === 'vertical' && !props.collapse,
);

const { scrollToActiveItem } = useMenuScroll(activePath, {
  enable: enableScroll,
  delay: 320,
});

// 监听 activePath 变化，自动滚动到激活项
watch(activePath, () => {
  scrollToActiveItem();
});

// 默认展开菜单
function initMenu() {
  const parentPaths = getActivePaths();

  // 展开该菜单项的路径上所有子菜单
  // expand all subMenus of the menu item
  parentPaths.forEach((path) => {
    const subMenu = subMenus.value[path];
    subMenu && openMenu(path, subMenu.parentPaths);
  });
}

function updateActiveName(val: string) {
  const itemsInData = items.value;
  const item =
    itemsInData[val] ||
    (activePath.value && itemsInData[activePath.value]) ||
    itemsInData[props.defaultActive || ''];

  activePath.value = item ? item.path : val;
}

function handleMenuItemClick(data: MenuItemClicked) {
  const { collapse, mode } = props;
  if (mode === 'horizontal' || collapse) {
    openedMenus.value = [];
  }
  const { parentPaths, path } = data;
  if (!path || !parentPaths) {
    return;
  }

  emit('select', path, parentPaths);
}

function handleSubMenuClick({ parentPaths, path }: MenuItemRegistered) {
  const isOpened = openedMenus.value.includes(path);

  if (isOpened) {
    closeMenu(path, parentPaths);
  } else {
    openMenu(path, parentPaths);
  }
}

function close(path: string) {
  const i = openedMenus.value.indexOf(path);

  if (i !== -1) {
    openedMenus.value.splice(i, 1);
  }
}

/**
 * 关闭、折叠菜单
 */
function closeMenu(path: string, parentPaths: string[]) {
  if (props.accordion) {
    openedMenus.value = subMenus.value[path]?.parentPaths ?? [];
  }

  close(path);

  emit('close', path, parentPaths);
}

/**
 * 点击展开菜单
 */
function openMenu(path: string, parentPaths: string[]) {
  if (openedMenus.value.includes(path)) {
    return;
  }
  // 手风琴模式菜单
  if (props.accordion) {
    const activeParentPaths = getActivePaths();
    if (activeParentPaths.includes(path)) {
      parentPaths = activeParentPaths;
    }
    openedMenus.value = openedMenus.value.filter((path: string) =>
      parentPaths.includes(path),
    );
  }
  openedMenus.value.push(path);
  emit('open', path, parentPaths);
}

function addMenuItem(item: MenuItemRegistered) {
  items.value[item.path] = item;
}

function addSubMenu(subMenu: MenuItemRegistered) {
  subMenus.value[subMenu.path] = subMenu;
}

function removeSubMenu(subMenu: MenuItemRegistered) {
  Reflect.deleteProperty(subMenus.value, subMenu.path);
}

function removeMenuItem(item: MenuItemRegistered) {
  Reflect.deleteProperty(items.value, item.path);
}

function getActivePaths() {
  const activeItem = activePath.value && items.value[activePath.value];

  if (!activeItem || props.mode === 'horizontal' || props.collapse) {
    return [];
  }

  return activeItem.parentPaths;
}
// 仅从已挂载的侧栏菜单定位，不允许选择器、文本模糊匹配或直接路由回退。
async function clickVisible(path:string,check:()=>Promise<void>){
  await nextTick();
  const item=items.value[path];
  if(!item || props.mode!=='vertical'||props.collapse)throw Object.assign(Error('当前侧栏不可用'), { menuFailure: 'menu_not_ready' });
  for(const ancestor of item.parentPaths){
    const group=subMenus.value[ancestor];
    if(group)openMenu(ancestor,group.parentPaths);
  }
  await nextTick();
  const locate=()=>{
    const matches=[...(menu.value?.querySelectorAll<HTMLElement>('li[role="menuitem"]')??[])].filter(el=>el.dataset.menuPath===path);
    const el=matches[0];
    if(matches.length!==1||!el||!el.isConnected||el.closest('.is-disabled,[inert],[aria-disabled=true],[hidden]'))throw Object.assign(Error('没有唯一的可用菜单项'), { menuFailure: 'menu_unavailable' });
    return el;
  };
  const el=locate();
  await Promise.all(el.getAnimations?.().map(a=>a.finished.catch(()=>{}))??[]);
  el.scrollIntoView?.({block:'nearest',inline:'nearest'});
  await check();
  if(locate()!==el||items.value[path]!==item||!el.getClientRects().length||getComputedStyle(el).visibility==='hidden')throw Object.assign(Error('菜单已变化'), { menuFailure: 'menu_changed' });
  el.click();
}
defineExpose({clickVisible});
</script>
<template>
  <ul
    ref="menu"
    :class="[
      theme,
      b(),
      is(mode, true),
      is(theme, true),
      is('rounded', rounded),
      is('collapse', collapse),
      is('menu-align', mode === 'horizontal'),
    ]"
    :style="menuStyle"
    role="menu"
  >
    <!-- 选中背景在菜单项之间平滑移动，不拦截点击。 -->
    <li
      v-if="mode === 'vertical'"
      class="menu-sliding-indicator"
      :style="indicatorStyle"
      aria-hidden="true"
    ></li>
    <template v-if="mode === 'horizontal' && getSlot.showSlotMore">
      <template v-for="(item, index) in getSlot.slotDefault" :key="index">
        <component :is="item" />
      </template>
      <SubMenu is-sub-menu-more path="sub-menu-more">
        <template #title>
          <Ellipsis class="size-4" />
        </template>
        <template v-for="(item, index) in getSlot.slotMore" :key="index">
          <component :is="item" />
        </template>
      </SubMenu>
    </template>
    <template v-else>
      <slot></slot>
    </template>
  </ul>
</template>

<style lang="scss">
/* 浮出层根据打开状态播放动画，时长由侧栏动效设置统一控制。 */
.vben-menu__popup-container[data-state='open'] {
  animation: sidebar-popup-enter var(--sidebar-animation-duration, 560ms)
    cubic-bezier(0.22, 1, 0.36, 1) both !important;
}
.vben-menu__popup-container[data-state='closed'] {
  animation: sidebar-popup-leave var(--sidebar-animation-duration, 560ms)
    cubic-bezier(0.22, 1, 0.36, 1) both !important;
  pointer-events: none;
}
@keyframes sidebar-popup-enter {
  from {
    opacity: 0;
    transform: translateX(-0.375rem);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}
@keyframes sidebar-popup-leave {
  from {
    opacity: 1;
    transform: translateX(0);
  }
  to {
    opacity: 0;
    transform: translateX(-0.375rem);
  }
}
@media (prefers-reduced-motion: reduce) {
  .vben-menu__popup-container[data-state] {
    animation-duration: 1ms !important;
  }
}
/* 活动背景位于内容之下，并在路径变化时滑动。 */
.vben-menu.is-vertical > .menu-sliding-indicator {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 0;
  pointer-events: none;
  border-radius: var(--menu-item-radius);
  background: var(--menu-item-active-background-color);
  transition:
    transform var(--sidebar-animation-duration, 560ms)
      cubic-bezier(0.22, 1, 0.36, 1),
    width var(--sidebar-animation-duration, 560ms) ease,
    height var(--sidebar-animation-duration, 560ms) ease,
    opacity 160ms ease;
}
.vben-menu.is-vertical .vben-sub-menu {
  background: transparent;
}
.vben-menu.is-vertical .vben-menu-item.is-active {
  background: transparent !important;
}
@media (prefers-reduced-motion: reduce) {
  .vben-menu.is-vertical > .menu-sliding-indicator {
    transition-duration: 1ms;
  }
}

$namespace: vben;

@mixin menu-item-active {
  color: var(--menu-item-active-color);
  text-decoration: none;
  cursor: pointer;
  background: var(--menu-item-active-background-color);
}

@mixin menu-item {
  position: relative;
  display: flex;
  // gap: 12px;
  align-items: center;
  height: var(--menu-item-height);
  padding: var(--menu-item-padding-y) var(--menu-item-padding-x);
  margin: 0 var(--menu-item-margin-x) var(--menu-item-margin-y)
    var(--menu-item-margin-x);
  font-size: var(--menu-font-size) !important;
  color: var(--menu-item-color);
  user-select: none;
  white-space: nowrap;
  -webkit-user-select: none;
  text-decoration: none;
  cursor: pointer;
  list-style: none;
  background: var(--menu-item-background-color);
  border: none;
  border-radius: var(--menu-item-radius);
  transition:
    background 0.15s ease,
    color 0.15s ease,
    padding 0.15s ease,
    border-color 0.15s ease;

  &.is-disabled {
    cursor: not-allowed;
    background: none !important;
    opacity: 0.25;
  }

  .#{$namespace}-menu__icon {
    transition: transform 0.25s;
  }

  &:hover {
    .#{$namespace}-menu__icon {
      transform: scale(1.2);
    }
  }

  &:hover,
  &:focus {
    outline: none;
  }

  * {
    vertical-align: bottom;
  }
}

@mixin menu-title {
  max-width: var(--menu-title-width);
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: var(--menu-font-size) !important;
  white-space: nowrap;
  opacity: 1;
}

.is-menu-align {
  justify-content: var(--menu-align, start);
}

.#{$namespace}-menu__popup-container,
.#{$namespace}-menu {
  --menu-unit: 1rem;
  --menu-title-width: 8.75rem;
  --menu-item-icon-size: 1rem;
  --menu-item-height: 2.375rem;
  --menu-item-padding-y: 1.3125rem;
  --menu-item-padding-x: 0.75rem;
  --menu-item-popup-padding-y: 1.25rem;
  --menu-item-popup-padding-x: 0.75rem;
  --menu-item-margin-y: var(--sidebar-menu-item-gap, 0.125rem);
  --menu-item-margin-x: 0px;
  --menu-item-collapse-padding-y: 1.46875rem;
  --menu-item-collapse-padding-x: 0px;
  --menu-item-collapse-margin-y: 0.25rem;
  --menu-item-collapse-margin-x: 0px;
  --menu-item-radius: 0px;
  --menu-item-indent: 1rem;

  &.is-dark {
    --menu-background-color: hsl(
      var(--sidebar-menu-background-color, var(--menu))
    );
    // --menu-submenu-opened-background-color: hsl(var(--menu-opened-dark));
    --menu-item-color: hsl(var(--foreground) / 80%);
    --menu-item-background-color: var(--menu-background-color);
    --menu-item-hover-color: hsl(var(--accent-foreground));
    --menu-item-hover-background-color: hsl(
      var(--sidebar-menu-hover-background-color, var(--accent))
    );
    --menu-item-active-color: var(
      --sidebar-menu-active-color,
      hsl(var(--accent-foreground))
    );
    --menu-item-active-background-color: var(
      --sidebar-menu-active-background-color,
      hsl(var(--accent))
    );
    --menu-submenu-background-color: var(--menu-background-color);
    --menu-submenu-hover-color: hsl(var(--accent-foreground));
    --menu-submenu-hover-background-color: hsl(
      var(--sidebar-menu-hover-background-color, var(--accent))
    );
    --menu-submenu-active-color: hsl(var(--accent-foreground));
    --menu-submenu-active-background-color: transparent;
  }

  &.is-light {
    --menu-background-color: hsl(
      var(--sidebar-menu-background-color, var(--menu))
    );
    // --menu-submenu-opened-background-color: hsl(var(--menu-opened));
    --menu-item-color: hsl(var(--accent-foreground));
    --menu-item-background-color: var(--menu-background-color);
    --menu-item-hover-color: var(--menu-item-color);
    --menu-item-hover-background-color: hsl(
      var(--sidebar-menu-hover-background-color, var(--accent))
    );
    --menu-item-active-color: hsl(var(--primary));
    --menu-item-active-background-color: hsl(var(--primary) / 15%);
    --menu-submenu-background-color: var(--menu-background-color);
    --menu-submenu-hover-color: hsl(var(--primary));
    --menu-submenu-hover-background-color: hsl(
      var(--sidebar-menu-hover-background-color, var(--accent))
    );
    --menu-submenu-active-color: hsl(var(--primary));
    --menu-submenu-active-background-color: transparent;
  }

  &.is-rounded {
    --menu-item-margin-x: 0.5rem;
    --menu-item-collapse-margin-x: 0.375rem;
    --menu-item-radius: 0.5rem;
  }

  &.is-horizontal:not(.is-rounded) {
    --menu-item-height: 2.5rem;
    --menu-item-radius: 0.375rem;
  }

  &.is-horizontal.is-rounded {
    --menu-item-height: 2.5rem;
    --menu-item-radius: 0.375rem;
    --menu-item-padding-x: 0.75rem;
  }

  // .vben-menu__popup,
  &.is-horizontal {
    --menu-font-size: var(--font-size-header-menu);
    --menu-item-padding-y: 0px;
    --menu-item-padding-x: 0.625rem;
    --menu-item-margin-y: 0px;
    --menu-item-margin-x: 0.0625rem;
    --menu-background-color: transparent;

    &.is-dark {
      --menu-background-color: hsl(
        var(--sidebar-menu-background-color, var(--menu))
      );
      --menu-item-color: hsl(var(--foreground) / 80%);
      --menu-item-background-color: var(--menu-background-color);
      --menu-item-hover-color: hsl(var(--accent-foreground));
      --menu-item-hover-background-color: hsl(
        var(--sidebar-menu-hover-background-color, var(--accent))
      );
      --menu-item-active-color: var(
        --sidebar-menu-active-color,
        hsl(var(--accent-foreground))
      );
      --menu-item-active-background-color: var(
        --sidebar-menu-active-background-color,
        hsl(var(--accent))
      );
      --menu-submenu-background-color: var(--menu-background-color);
      --menu-submenu-hover-color: hsl(var(--accent-foreground));
      --menu-submenu-hover-background-color: hsl(var(--accent));
      --menu-submenu-active-color: hsl(var(--accent-foreground));
      --menu-submenu-active-background-color: hsl(var(--accent));
    }

    &.is-light {
      --menu-background-color: hsl(
        var(--sidebar-menu-background-color, var(--menu))
      );
      --menu-item-color: hsl(var(--accent-foreground));
      --menu-item-background-color: var(--menu-background-color);
      --menu-item-hover-color: hsl(var(--menu-item-color));
      --menu-item-hover-background-color: hsl(
        var(--sidebar-menu-hover-background-color, var(--accent))
      );
      --menu-item-active-color: hsl(var(--primary));
      --menu-item-active-background-color: hsl(var(--primary) / 15%);
      --menu-submenu-background-color: var(--menu-background-color);
      --menu-submenu-hover-color: hsl(var(--primary));
      --menu-submenu-hover-background-color: hsl(var(--accent));
      --menu-submenu-active-color: hsl(var(--primary));
      --menu-submenu-active-background-color: hsl(var(--primary) / 15%);
    }
  }
}

.#{$namespace}-menu {
  position: relative;
  box-sizing: border-box;
  padding-left: 0;
  margin: 0;
  list-style: none;
  background: hsl(var(--menu-background-color));

  // 垂直菜单
  &.is-vertical {
    // 左侧菜单基准字号为 0.875rem，单独调整字号时保留图文比例。
    --menu-unit: calc(var(--font-size-sidebar-menu, 0.875rem) / 0.875);
    --menu-item-icon-size: var(--menu-unit);
    --menu-item-height: calc(2.375 * var(--menu-unit));
    --menu-item-padding-y: calc(1.3125 * var(--menu-unit));
    --menu-item-padding-x: calc(0.75 * var(--menu-unit));
    --menu-item-indent: var(--menu-unit);
    --menu-item-collapse-padding-y: calc(1.46875 * var(--menu-unit));
    --menu-item-collapse-margin-y: var(--sidebar-menu-item-gap, 0.25rem);

    &:not(.#{$namespace}-menu.is-collapse) {
      & .#{$namespace}-menu-item,
      & .#{$namespace}-sub-menu-content,
      & .#{$namespace}-menu-item-group__title {
        padding-left: calc(
          var(--menu-item-indent) + var(--menu-level) * var(--menu-item-indent)
        );
        white-space: nowrap;
      }

      & > .#{$namespace}-sub-menu {
        & > .#{$namespace}-menu {
          & > .#{$namespace}-menu-item {
            padding-left: calc(
              0px + var(--menu-item-indent) + var(--menu-level) *
                var(--menu-item-indent)
            );
          }
        }

        & > .#{$namespace}-sub-menu-content {
          padding-left: calc(var(--menu-item-indent) - 0.5 * var(--menu-unit));
        }
      }
      & > .#{$namespace}-menu-item {
        padding-left: calc(var(--menu-item-indent) - 0.5 * var(--menu-unit));
      }
    }
  }

  &.is-horizontal {
    display: flex;
    flex-wrap: nowrap;
    max-width: 100%;
    height: var(--height-horizontal-height);
    border-right: none;

    .#{$namespace}-menu-item {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: var(--menu-item-height);
      padding-right: calc(var(--menu-item-padding-x) + 0.375rem);
      margin: 0;
      margin-right: 0.125rem;
      // border-bottom: 2px solid transparent;
      border-radius: var(--menu-item-radius);
    }

    & > .#{$namespace}-sub-menu {
      height: var(--menu-item-height);
      margin-right: 0.125rem;

      &:focus,
      &:hover {
        outline: none;
      }

      & .#{$namespace}-sub-menu-content {
        height: 100%;
        padding-right: 2.5rem;
        // border-bottom: 2px solid transparent;
        border-radius: var(--menu-item-radius);
      }
    }

    & .#{$namespace}-menu-item:not(.is-disabled):hover,
    & .#{$namespace}-menu-item:not(.is-disabled):focus {
      outline: none;
    }

    & > .#{$namespace}-menu-item.is-active {
      color: var(--menu-item-active-color);
    }

    // &.is-light {
    //   & > .#{$namespace}-sub-menu {
    //     &.is-active {
    //       border-bottom: 2px solid var(--menu-item-active-color);
    //     }
    //     &:not(.is-active) .#{$namespace}-sub-menu-content {
    //       &:hover {
    //         border-bottom: 2px solid var(--menu-item-active-color);
    //       }
    //     }
    //   }
    //   & > .#{$namespace}-menu-item.is-active {
    //     border-bottom: 2px solid var(--menu-item-active-color);
    //   }

    //   & .#{$namespace}-menu-item:not(.is-disabled):hover,
    //   & .#{$namespace}-menu-item:not(.is-disabled):focus {
    //     border-bottom: 2px solid var(--menu-item-active-color);
    //   }
    // }
  }
  // 折叠菜单

  &.is-collapse {
    .#{$namespace}-menu__icon {
      margin-right: 0;
    }
    .#{$namespace}-sub-menu__icon-arrow {
      display: none;
    }

    .#{$namespace}-sub-menu-content,
    .#{$namespace}-menu-item {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: var(--menu-item-collapse-padding-y)
        var(--menu-item-collapse-padding-x);
      margin: var(--menu-item-collapse-margin-y)
        var(--menu-item-collapse-margin-x);
      transition: all 0.3s;

      &.is-active {
        background: var(--menu-item-active-background-color) !important;
        border-radius: var(--menu-item-radius);
      }
    }

    &.is-light {
      .#{$namespace}-sub-menu-content,
      .#{$namespace}-menu-item {
        &.is-active {
          // color: hsl(var(--primary-foreground)) !important;
          background: var(--menu-item-active-background-color) !important;
        }
      }
    }

    &.is-rounded {
      .#{$namespace}-sub-menu-content,
      .#{$namespace}-menu-item {
        &.is-collapse-show-title {
          // padding: 32px 0 !important;
          margin: 0.25rem 0.5rem !important;
        }
      }
    }
  }

  &__popup-container {
    max-width: 15rem;
    height: unset;
    padding: 0;
    background: var(--menu-background-color);
    border-color: var(--sidebar-menu-border-color, hsl(var(--border)));
  }

  &__popup {
    padding: 0.625rem 0;
    border-radius: var(--menu-item-radius);

    .#{$namespace}-sub-menu-content,
    .#{$namespace}-menu-item {
      padding: var(--menu-item-popup-padding-y) var(--menu-item-popup-padding-x);
    }
  }

  &__icon {
    flex-shrink: 0;
    width: var(--menu-item-icon-size);
    height: var(--menu-item-icon-size);
    margin-right: calc(0.5 * var(--menu-unit));
    vertical-align: middle;
    text-align: center;
  }
}

.#{$namespace}-menu-item {
  fill: var(--menu-item-color);

  @include menu-item;

  &:not(.is-active) {
    background: transparent;
  }

  &.is-active {
    fill: var(--menu-item-active-color);

    @include menu-item-active;
  }

  &__content {
    display: inline-flex;
    align-items: center;
    width: 100%;
    height: var(--menu-item-height);

    span {
      @include menu-title;
    }
  }

  &.is-collapse-show-title {
    padding: calc(2 * var(--menu-unit)) 0 !important;
    // margin: 4px 8px !important;
    .#{$namespace}-menu-tooltip__trigger {
      flex-direction: column;
    }
    .#{$namespace}-menu__icon {
      display: block;
      font-size: calc(1.25 * var(--menu-unit)) !important;
      transition: all 0.25s ease;
    }

    .#{$namespace}-menu__name {
      display: inline-flex;
      margin-top: calc(0.5 * var(--menu-unit));
      margin-bottom: 0;
      font-size: var(--font-size-sidebar-menu);
      font-weight: 400;
      line-height: normal;
      transition: all 0.25s ease;
    }
  }

  &:not(.is-active):hover {
    color: var(--menu-item-hover-color);
    text-decoration: none;
    cursor: pointer;
    background: var(--menu-item-hover-background-color) !important;
  }

  .#{$namespace}-menu-tooltip__trigger {
    position: absolute;
    top: 0;
    left: 0;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    padding: 0 var(--menu-item-padding-x);
    font-size: var(--menu-font-size) !important;
    line-height: var(--menu-item-height);
  }
}

.#{$namespace}-sub-menu {
  padding-left: 0;
  margin: 0;
  list-style: none;
  background: var(--menu-submenu-background-color);
  fill: var(--menu-item-color);

  &.is-active {
    div[data-state='open'] > .#{$namespace}-sub-menu-content,
    > .#{$namespace}-sub-menu-content {
      // font-weight: 500;
      color: var(--menu-submenu-active-color);
      text-decoration: none;
      cursor: pointer;
      background: var(--menu-submenu-active-background-color);
      fill: var(--menu-submenu-active-color);
    }
  }
}

.#{$namespace}-sub-menu-content {
  height: var(--menu-item-height);
  font-size: var(--menu-font-size) !important;

  @include menu-item;

  * {
    font-size: inherit !important;
  }

  &__icon-arrow {
    position: absolute;
    top: 50%;
    right: calc(0.625 * var(--menu-unit));
    width: var(--menu-unit);
    height: var(--menu-unit);
    margin-top: calc(-0.5 * var(--menu-unit));
    margin-right: 0;
    // font-size: 16px;
    font-weight: normal;
    opacity: 1;
    transition: transform 0.25s ease;
  }

  &__title {
    @include menu-title;
  }

  &.is-collapse-show-title {
    flex-direction: column;
    padding: calc(2 * var(--menu-unit)) 0 !important;
    // margin: 4px 8px !important;
    .#{$namespace}-menu__icon {
      display: block;
      font-size: calc(1.25 * var(--menu-unit)) !important;
      transition: all 0.25s ease;
    }
    .#{$namespace}-sub-menu-content__title {
      display: inline-flex;
      flex-shrink: 0;
      margin-top: calc(0.5 * var(--menu-unit));
      margin-bottom: 0;
      font-size: var(--font-size-sidebar-menu);
      font-weight: 400;
      line-height: normal;
      transition: all 0.25s ease;
    }
  }

  &.is-more {
    padding-right: 0.75rem !important;
  }

  &:not(.is-active):hover {
    &:hover {
      //color: var(--menu-submenu-hover-color);
      text-decoration: none;
      cursor: pointer;
      background: var(--menu-submenu-hover-background-color) !important;

      // svg {
      //   fill: var(--menu-submenu-hover-color);
      // }
    }
  }
}
</style>
