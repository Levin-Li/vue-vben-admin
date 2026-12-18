import { computed, ref, watch } from 'vue';
import { useTableDesignPixels } from '../../shared/design-scale';

// 以实际表格容器限位，固定列外至少保留可操作的滚动区。
export function useSyncGridSize(minPinnedWidth = 760) {
  const tablePx = useTableDesignPixels();
  const gridBox = ref<HTMLElement>();
  const width = ref(0);
  watch(
    gridBox,
    (el, _, cleanup) => {
      if (!el || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(([entry]) => {
        if (entry) width.value = entry.contentRect.width;
      });
      observer.observe(el);
      cleanup(() => observer.disconnect());
    },
    { flush: 'post' },
  );
  const pinColumns = computed(() => width.value >= tablePx(minPinnedWidth));
  return {
    tablePx,
    bindGridBox: (el: unknown) => {
      gridBox.value = el as HTMLElement;
    },
    pinColumns,
  };
}
