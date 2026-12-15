<script setup lang="ts">
import type { CSSProperties } from 'vue';

import { computed, onBeforeUnmount, ref, shallowRef, useSlots } from 'vue';

import { DESIGN_ROOT_SIZE, interfaceZoom, toDesignRem, toFixedPx } from '@vben-core/foundation/shared/utils';
import { VbenScrollbar } from '@vben-core/ui/shadcn';

import { useScrollLock } from '@vueuse/core';

import { SidebarCollapseButton, SidebarFixedButton } from './widgets';

interface Props {
  /**
   * 折叠区域高度
   * @default 42
   */
  collapseHeight?: number;
  /**
   * 折叠宽度
   * @default 48
   */
  collapseWidth?: number;
  /**
   * 隐藏的dom是否可见
   * @default true
   */
  domVisible?: boolean;
  /**
   * 扩展区域宽度
   */
  extraWidth: number;
  /** 当前是否有可展示的扩展菜单 */
  extraMenuVisible?: boolean;
  /** 双列菜单一级栏与二级菜单面板的间隔 */
  extraGap?: number;
  /**
   * 固定扩展区域
   * @default false
   */
  fixedExtra?: boolean;
  /**
   * 头部高度
   */
  headerHeight: number;
  /**
   * 是否侧边混合模式
   * @default false
   */
  isSidebarMixed?: boolean;
  /**
   * 侧边栏布局顶部偏移量
   * @default 60
   */
  offsetTop?: number;
  /** 菜单背景色 */
  menuBackgroundColor?: string;
  /** 菜单悬停背景色 */
  menuHoverBackgroundColor?: string;
  /** 全局浅色主题下，菜单选中项使用主题色 */
  menuUsePrimaryActiveColor?: boolean;
  /** 菜单项之间的纵向间隔 */
  menuItemGap?: number;
  /**
   * 混合菜单宽度
   * @default 80
   */
  mixedWidth?: number;
  /**
   * 顶部外边距
   * @default 60
   */
  marginTop?: number;
  /** 右外边距 */
  marginRight?: number;
  /** 下外边距 */
  marginBottom?: number;
  /** 左外边距 */
  marginLeft?: number;
  /** 左上圆角 */
  radiusTopLeft?: number;
  /** 右上圆角 */
  radiusTopRight?: number;
  /** 右下圆角 */
  radiusBottomRight?: number;
  /** 左下圆角 */
  radiusBottomLeft?: number;
  /** 上边框宽度 */
  borderTopWidth?: number;
  /** 右边框宽度 */
  borderRightWidth?: number;
  /** 下边框宽度 */
  borderBottomWidth?: number;
  /** 左边框宽度 */
  borderLeftWidth?: number;
  /**
   * 是否显示
   * @default true
   */
  show?: boolean;
  /**
   * 显示折叠按钮
   * @default true
   */
  showCollapseButton?: boolean;
  /**
   * 显示固定按钮
   * @default true
   */
  showFixedButton?: boolean;
  /**
   * 主题
   */
  theme: string;
  /**
   * 主题色
   */
  themeColor?: string;
  /**
   * 子主题
   */
  themeSub: string;
  /**
   * 子主题色
   */
  themeSubColor?: string;
  /**
   * 宽度
   */
  width: number;
  /** 是否允许调整侧栏宽度 */
  resizable?: boolean;
  /**
   * zIndex
   * @default 0
   */
  zIndex?: number;
}

const props = withDefaults(defineProps<Props>(), {
  collapseHeight: 42,
  collapseWidth: 48,
  domVisible: true,
  fixedExtra: false,
  extraMenuVisible: true,
  extraGap: 1,
  isSidebarMixed: false,
  offsetTop: 0,
  mixedWidth: 70,
  menuItemGap: 4,
  marginRight: 0,
  marginBottom: 0,
  marginLeft: 0,
  marginTop: 0,
  radiusTopLeft: 0,
  radiusTopRight: 0,
  radiusBottomRight: 0,
  radiusBottomLeft: 0,
  borderTopWidth: 0,
  borderRightWidth: 0,
  borderBottomWidth: 0,
  borderLeftWidth: 0,
  show: true,
  showCollapseButton: true,
  showFixedButton: true,
  zIndex: 0,
});

const emit = defineEmits<{ leave: []; resize: [width: number] }>();
const resizing = ref(false);
// 通过统一边界约束指针和键盘调整，防止菜单挤占内容区。
function resizeWidth(width: number) {
  emit('resize', Math.max(160, Math.min(480, Math.round(width))));
}

function startResize(event: PointerEvent) {
  if (event.button !== 0) return;
  event.preventDefault();
  resizing.value = true;
  const startX = event.clientX;
  const startWidth = props.width;
  // 偏好存设计值。按按下时的根字号还原指针位移，键盘步长仍是设计值。
  const rootFont = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const scale = interfaceZoom() * (rootFont || DESIGN_ROOT_SIZE) / DESIGN_ROOT_SIZE;
  const move = (e: PointerEvent) =>
    resizeWidth(startWidth + (e.clientX - startX) / scale);
  const stop = () => {
    resizing.value = false;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', stop);
    window.removeEventListener('pointercancel', stop);
    stopResize = undefined;
  };
  stopResize = stop;
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
}

let stopResize: (() => void) | undefined;
onBeforeUnmount(() => stopResize?.());

function resizeByKey(event: KeyboardEvent) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  resizeWidth(props.width + (event.key === 'ArrowRight' ? 10 : -10));
}

const collapse = defineModel<boolean>('collapse');
const extraCollapse = defineModel<boolean>('extraCollapse');
const expandOnHovering = defineModel<boolean>('expandOnHovering');
const expandOnHover = defineModel<boolean>('expandOnHover');
const extraVisible = defineModel<boolean>('extraVisible');

const isLocked = useScrollLock(document.body);
const slots = useSlots();

// @ts-expect-error unused
const asideRef = shallowRef<HTMLDivElement | null>();

const hiddenSideStyle = computed((): CSSProperties => calcMenuWidthStyle(true));

const shouldShowExtra = computed(
  () => props.isSidebarMixed && extraVisible.value && props.extraMenuVisible,
);

const menuBackgroundVariables = computed((): CSSProperties => {
  return {
    ...(props.menuBackgroundColor
      ? { '--sidebar-menu-background-color': props.menuBackgroundColor }
      : {}),
    ...(props.menuHoverBackgroundColor
      ? {
          '--sidebar-menu-hover-background-color':
            props.menuHoverBackgroundColor,
        }
      : {}),
    ...(props.theme === 'dark' && props.menuUsePrimaryActiveColor
      ? {
          '--sidebar-menu-active-background-color': 'hsl(var(--primary))',
          '--sidebar-menu-active-color': 'hsl(var(--primary-foreground))',
        }
      : {}),
  } as CSSProperties;
});

const colorVariables = computed((): CSSProperties => {
  if (props.theme !== 'dark' || !props.themeColor) {
    return menuBackgroundVariables.value;
  }

  return {
    '--menu': 'var(--sidebar)',
    '--sidebar': props.themeColor,
    '--sidebar-deep': props.themeColor,
    ...menuBackgroundVariables.value,
  } as CSSProperties;
});

const style = computed((): CSSProperties => {
  const {
    borderBottomWidth,
    borderLeftWidth,
    borderRightWidth,
    borderTopWidth,
    isSidebarMixed,
    offsetTop,
    marginTop,
    menuBackgroundColor,
    menuUsePrimaryActiveColor,
    marginRight,
    marginBottom,
    marginLeft,
    radiusTopLeft,
    radiusTopRight,
    radiusBottomRight,
    radiusBottomLeft,
    zIndex,
  } = props;

  return {
    '--scroll-shadow': 'var(--sidebar)',
    ...calcMenuWidthStyle(false),
    height: `calc(100% - ${toDesignRem(offsetTop + marginTop + marginBottom)})`,
    marginTop: toDesignRem(offsetTop + marginTop),
    marginRight: toDesignRem(marginRight),
    marginBottom: toDesignRem(marginBottom),
    marginLeft: toDesignRem(marginLeft),
    boxSizing: 'border-box',
    borderColor: 'hsl(var(--border))',
    borderStyle: 'solid',
    borderTopWidth: toFixedPx(borderTopWidth),
    borderRightWidth: toFixedPx(borderRightWidth),
    borderBottomWidth: toFixedPx(borderBottomWidth),
    borderLeftWidth: toFixedPx(borderLeftWidth),
    borderRadius: [
      radiusTopLeft,
      radiusTopRight,
      radiusBottomRight,
      radiusBottomLeft,
    ].map(toDesignRem).join(' '),
    zIndex,
    ...(menuUsePrimaryActiveColor && menuBackgroundColor
      ? { borderRightColor: '#fff' }
      : {}),
    ...(isSidebarMixed && extraVisible.value ? { transition: 'none' } : {}),
    ...(radiusTopLeft || radiusTopRight || radiusBottomRight || radiusBottomLeft
      ? { overflow: 'hidden' }
      : {}),
    ...colorVariables.value,
  } as CSSProperties;
});

const extraStyle = computed((): CSSProperties => {
  const {
    borderBottomWidth,
    borderLeftWidth,
    borderRightWidth,
    borderTopWidth,
    extraWidth,
    extraGap,
    marginBottom,
    marginLeft,
    marginRight,
    marginTop,
    menuBackgroundColor,
    menuUsePrimaryActiveColor,
    offsetTop,
    radiusBottomLeft,
    radiusBottomRight,
    radiusTopLeft,
    radiusTopRight,
    show,
    width,
    zIndex,
  } = props;
  const visible = shouldShowExtra.value && show;

  return {
    '--scroll-shadow': 'var(--sidebar)',
    backgroundColor: 'hsl(var(--sidebar))',
    boxSizing: 'border-box',
    borderColor: 'hsl(var(--border))',
    borderStyle: 'solid',
    borderTopWidth: toFixedPx(borderTopWidth),
    borderRightWidth: toFixedPx(borderRightWidth),
    borderBottomWidth: toFixedPx(borderBottomWidth),
    borderLeftWidth: toFixedPx(borderLeftWidth),
    borderRadius: [
      radiusTopLeft,
      radiusTopRight,
      radiusBottomRight,
      radiusBottomLeft,
    ].map(toDesignRem).join(' '),
    height: `calc(100% - ${toDesignRem(offsetTop + marginTop + marginBottom)})`,
    left: toDesignRem(width + marginLeft + extraGap),
    marginTop: toDesignRem(offsetTop + marginTop),
    marginRight: toDesignRem(marginRight),
    marginBottom: toDesignRem(marginBottom),
    marginLeft: '0px',
    width: visible ? toDesignRem(extraWidth) : 0,
    zIndex,
    ...(menuUsePrimaryActiveColor && menuBackgroundColor
      ? { borderColor: '#fff' }
      : {}),
    ...colorVariables.value,
  } as CSSProperties;
});

const extraTitleStyle = computed((): CSSProperties => {
  const { headerHeight } = props;

  return {
    height: toDesignRem(headerHeight - 1),
  };
});

const contentWidthStyle = computed((): CSSProperties => {
  const { collapseWidth, fixedExtra, isSidebarMixed, mixedWidth } = props;
  if (isSidebarMixed && fixedExtra) {
    return { width: toDesignRem(collapse.value ? collapseWidth : mixedWidth) };
  }
  return {};
});

const contentStyle = computed((): CSSProperties => {
  const { headerHeight } = props;
  const collapseHeight = props.collapseHeight;

  return {
    backgroundColor:
      'hsl(var(--sidebar-menu-background-color, var(--sidebar)))',
    height: `calc(100% - ${toDesignRem(headerHeight + collapseHeight)})`,
    paddingTop: '0.5rem',
    '--sidebar-menu-item-gap': toDesignRem(props.menuItemGap),
    ...contentWidthStyle.value,
  };
});

const headerStyle = computed((): CSSProperties => {
  const { headerHeight, isSidebarMixed } = props;

  return {
    ...(isSidebarMixed ? { display: 'flex', justifyContent: 'center' } : {}),
    height: toDesignRem(headerHeight - 1),
    ...contentWidthStyle.value,
  };
});

const extraContentStyle = computed((): CSSProperties => {
  const { headerHeight } = props;
  const collapseHeight = props.collapseHeight;
  return {
    backgroundColor:
      'hsl(var(--sidebar-menu-background-color, var(--sidebar)))',
    height: `calc(100% - ${toDesignRem((extraCollapse.value ? 0 : headerHeight) + collapseHeight)})`,
    '--sidebar-menu-item-gap': toDesignRem(props.menuItemGap),
  };
});

const collapseStyle = computed((): CSSProperties => {
  return {
    height: toDesignRem(props.collapseHeight),
  };
});

function calcMenuWidthStyle(isHiddenDom: boolean): CSSProperties {
  const { extraWidth, extraGap, marginLeft, marginRight, show, width } = props;

  let widthValue = width === 0 ? '0px' : toDesignRem(width);

  const { collapseWidth } = props;

  if (isHiddenDom && expandOnHovering.value && !expandOnHover.value) {
    widthValue = toDesignRem(collapseWidth);
  }

  const hasExtraMenu = isHiddenDom && shouldShowExtra.value && show;
  const placeholderWidth =
    isHiddenDom && show
      ? hasExtraMenu
        ? `calc(${widthValue} + ${toDesignRem(marginLeft + extraGap + extraWidth + marginRight)})`
        : `calc(${widthValue} + ${toDesignRem(marginLeft + marginRight)})`
      : widthValue;

  return {
    ...(placeholderWidth === '0px' ? { overflow: 'hidden' } : {}),
    flex: `0 0 ${placeholderWidth}`,
    marginLeft: show ? 0 : `-${placeholderWidth}`,
    maxWidth: placeholderWidth,
    minWidth: placeholderWidth,
    width: placeholderWidth,
  };
}

function handleMouseenter(e: MouseEvent) {
  if (e?.offsetX < 10) {
    return;
  }

  // 未开启和未折叠状态不生效
  if (expandOnHover.value) {
    return;
  }
  if (!expandOnHovering.value) {
    collapse.value = false;
  }
  if (props.isSidebarMixed) {
    isLocked.value = true;
  }
  expandOnHovering.value = true;
}

function handleMouseleave() {
  if (resizing.value) return;
  emit('leave');
  if (props.isSidebarMixed) {
    isLocked.value = false;
  }
  if (expandOnHover.value) {
    return;
  }

  expandOnHovering.value = false;
  collapse.value = true;
  extraVisible.value = false;
}
</script>

<template>
  <div
    v-if="domVisible"
    :class="[theme, { 'is-resizing': resizing }]"
    :style="hiddenSideStyle"
    class="sidebar-transition h-full"
  ></div>
  <aside
    :class="[
      theme,
      { 'is-resizing': resizing },
      { 'is-sidebar-mixed': isSidebarMixed },
      {
        'bg-sidebar-deep': isSidebarMixed,
        'bg-sidebar': !isSidebarMixed,
      },
    ]"
    :style="style"
    class="layout-sidebar sidebar-transition fixed left-0 top-0 h-full"
    @mouseenter="handleMouseenter"
    @mouseleave="handleMouseleave"
  >
    <!-- 展开侧栏时提供可拖拽、可键盘操作的边缘。 -->
    <div
      v-if="resizable && !collapse && show"
      class="sidebar-resize-handle"
      role="separator"
      tabindex="0"
      aria-label="调整侧栏宽度"
      aria-orientation="vertical"
      :aria-valuenow="width"
      aria-valuemin="160"
      aria-valuemax="480"
      @pointerdown="startResize"
      @keydown="resizeByKey"
    ></div>
    <SidebarFixedButton
      v-if="!collapse && !isSidebarMixed && showFixedButton"
      v-model:expand-on-hover="expandOnHover"
    />
    <div v-if="slots.logo" :style="headerStyle">
      <slot name="logo"></slot>
    </div>
    <VbenScrollbar
      :style="contentStyle"
      class="layout-sidebar-scrollbar"
      shadow
      shadow-border
    >
      <slot></slot>
    </VbenScrollbar>

    <div :style="collapseStyle"></div>
    <SidebarCollapseButton
      v-if="showCollapseButton && !isSidebarMixed"
      v-model:collapsed="collapse"
    />
  </aside>
  <div
    v-if="shouldShowExtra"
    ref="asideRef"
    :class="[theme]"
    :style="extraStyle"
    class="layout-sidebar-extra sidebar-transition bg-sidebar fixed top-0 overflow-hidden"
  >
    <SidebarCollapseButton
      v-if="isSidebarMixed && expandOnHover"
      v-model:collapsed="extraCollapse"
    />

    <SidebarFixedButton
      v-if="!extraCollapse"
      v-model:expand-on-hover="expandOnHover"
    />
    <div v-if="!extraCollapse" :style="extraTitleStyle" class="pl-2">
      <slot name="extra-title"></slot>
    </div>
    <VbenScrollbar
      :style="extraContentStyle"
      class="layout-sidebar-scrollbar border-border py-2"
      shadow
      shadow-border
    >
      <slot name="extra"></slot>
    </VbenScrollbar>
  </div>
</template>

<style scoped>
/* 收起使用舒缓动画，拖拽时立即跟随指针。 */
.sidebar-transition {
  transition: all var(--sidebar-animation-duration, 560ms)
    cubic-bezier(0.22, 1, 0.36, 1);
}
.is-resizing {
  transition: none;
}
.sidebar-resize-handle {
  position: absolute;
  z-index: 20;
  top: 0;
  right: 0;
  width: 0.5rem;
  height: 100%;
  cursor: col-resize;
  touch-action: none;
}
.sidebar-resize-handle:hover,
.sidebar-resize-handle:focus-visible {
  background: hsl(var(--primary) / 35%);
  outline: none;
}
@media (prefers-reduced-motion: reduce) {
  .sidebar-transition {
    transition-duration: 1ms;
  }
}

.layout-sidebar-scrollbar :deep([data-reka-scroll-area-viewport]) {
  overscroll-behavior-y: none;
}
</style>
