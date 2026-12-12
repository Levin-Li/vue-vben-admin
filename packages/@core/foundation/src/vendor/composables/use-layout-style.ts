import type { CSSProperties } from 'vue';

import type { VisibleDomRect } from '@vben-core/foundation/shared/utils';

import { computed, onMounted, onUnmounted, ref } from 'vue';

import {
  CSS_VARIABLE_LAYOUT_CONTENT_HEIGHT,
  CSS_VARIABLE_LAYOUT_CONTENT_WIDTH,
  CSS_VARIABLE_LAYOUT_FOOTER_HEIGHT,
  CSS_VARIABLE_LAYOUT_HEADER_HEIGHT,
} from '@vben-core/foundation/shared/constants';
import { getElementVisibleRect } from '@vben-core/foundation/shared/utils';

import { useCssVar, useDebounceFn } from '@vueuse/core';

/**
 * @zh_CN content style
 */
export function useLayoutContentStyle() {
  let resizeObserver: null | ResizeObserver = null;
  const contentElement = ref<HTMLDivElement | null>(null);
  const visibleDomRect = ref<null | VisibleDomRect>(null);
  const contentScale = ref({ x: 1, y: 1 });
  const contentHeight = useCssVar(CSS_VARIABLE_LAYOUT_CONTENT_HEIGHT);
  const contentWidth = useCssVar(CSS_VARIABLE_LAYOUT_CONTENT_WIDTH);

  const overlayStyle = computed((): CSSProperties => {
    const { height, left, top, width } = visibleDomRect.value ?? {};
    return {
      height: `${(height || 0) / contentScale.value.y}px`,
      left: `${(left || 0) / contentScale.value.x}px`,
      position: 'fixed',
      top: `${(top || 0) / contentScale.value.y}px`,
      width: `${(width || 0) / contentScale.value.x}px`,
      zIndex: 150,
    };
  });

  const debouncedCalcHeight = useDebounceFn(
    (_entries: ResizeObserverEntry[]) => {
      const element = contentElement.value;
      visibleDomRect.value = getElementVisibleRect(element);
      const rect = element?.getBoundingClientRect();
      const scaleX =
        element?.offsetWidth && rect ? rect.width / element.offsetWidth : 1;
      const scaleY =
        element?.offsetHeight && rect
          ? rect.height / element.offsetHeight
          : scaleX;
      contentScale.value = { x: scaleX || 1, y: scaleY || 1 };
      const style = element ? getComputedStyle(element) : null;
      // 页面使用内容盒高度，遮罩继续覆盖包含内边距和边框的可见外框。
      const verticalInset = style
        ? (Number.parseFloat(style.paddingTop) || 0) +
          (Number.parseFloat(style.paddingBottom) || 0) +
          (Number.parseFloat(style.borderTopWidth) || 0) +
          (Number.parseFloat(style.borderBottomWidth) || 0)
        : 0;
      contentHeight.value = `${Math.max(0, visibleDomRect.value.height / contentScale.value.y - verticalInset)}px`;
      contentWidth.value = `${visibleDomRect.value.width / contentScale.value.x}px`;
    },
    16,
  );
  const onScaleChange = () => debouncedCalcHeight([]);

  onMounted(() => {
    if (contentElement.value && !resizeObserver) {
      resizeObserver = new ResizeObserver(debouncedCalcHeight);
      resizeObserver.observe(contentElement.value);
    }
    window.addEventListener('admin-interface-scale-change', onScaleChange);
  });

  onUnmounted(() => {
    resizeObserver?.disconnect();
    resizeObserver = null;
    window.removeEventListener('admin-interface-scale-change', onScaleChange);
  });

  return { contentElement, overlayStyle, visibleDomRect };
}

export function useLayoutHeaderStyle() {
  const headerHeight = useCssVar(CSS_VARIABLE_LAYOUT_HEADER_HEIGHT);

  return {
    getLayoutHeaderHeight: () => {
      return Number.parseInt(`${headerHeight.value}`, 10);
    },
    setLayoutHeaderHeight: (height: number) => {
      headerHeight.value = `${height}px`;
    },
  };
}

export function useLayoutFooterStyle() {
  const footerHeight = useCssVar(CSS_VARIABLE_LAYOUT_FOOTER_HEIGHT);

  return {
    getLayoutFooterHeight: () => {
      return Number.parseInt(`${footerHeight.value}`, 10);
    },
    setLayoutFooterHeight: (height: number) => {
      footerHeight.value = `${height}px`;
    },
  };
}
