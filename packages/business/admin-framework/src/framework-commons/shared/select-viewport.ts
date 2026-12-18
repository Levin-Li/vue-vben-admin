import { computed, ref } from 'vue';

import { useEffectiveRootFontSize } from '@vben-core/foundation/composables';
import {
  DESIGN_ROOT_SIZE,
  interfaceZoom,
} from '@vben-core/foundation/shared/utils';

import {
  createSharedComposable,
  useMutationObserver,
  useWindowSize,
} from '@vueuse/core';

// 虚拟列表同时使用高度和行高估算可见范围，不能只覆盖滚动容器的样式。
export const useSelectViewport = createSharedComposable(() => {
  const root = useEffectiveRootFontSize();
  const { height } = useWindowSize();
  const zoom = ref(interfaceZoom());
  if (typeof document !== 'undefined') {
    useMutationObserver(
      document.documentElement,
      () => {
        zoom.value = interfaceZoom();
      },
      { attributes: true, attributeFilter: ['style'] },
    );
  }
  return computed(() => {
    const ratio = root.value / DESIGN_ROOT_SIZE;
    const listHeight = Math.max(
      1,
      Math.floor(Math.min(256 * ratio, height.value / zoom.value / 2)),
    );
    return {
      zoom: zoom.value,
      select: { listHeight, listItemHeight: Math.round(32 * ratio) },
      tree: { listHeight, listItemHeight: Math.round(28 * ratio) },
    };
  });
});
