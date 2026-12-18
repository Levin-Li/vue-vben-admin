import { computed, ref, watch } from 'vue';
import type { ReportLayoutNode } from '../../api/report-definition-management-service';

// 使用所属文档的内容宽度和 1rem 探针，不把外层缩放再次算入。
export function useReportWidth() {
  const container = ref<HTMLElement>();
  const width = ref(0),
    root = ref(16);
  watch(
    container,
    (el, _, cleanup) => {
      const view = el?.ownerDocument.defaultView;
      if (!el || !view?.ResizeObserver) return;
      const probe = el.ownerDocument.createElement('span');
      probe.style.cssText =
        'position:absolute;visibility:hidden;width:1rem;height:0;pointer-events:none';
      probe.setAttribute('aria-hidden', 'true');
      el.appendChild(probe);
      const observer = new view.ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.target === el) width.value = entry.contentRect.width;
          else if (entry.contentRect.width)
            root.value = entry.contentRect.width;
        }
      });
      observer.observe(el);
      observer.observe(probe);
      cleanup(() => {
        observer.disconnect();
        probe.remove();
      });
    },
    { flush: 'post' },
  );
  return { container, root, remWidth: computed(() => width.value / root.value) };
}
export function useColumnRule(node: () => ReportLayoutNode) {
  const { container, remWidth } = useReportWidth();
  const rule = computed(() => {
    const item = node();
    if (!remWidth.value || item.type !== 'HORIZONTAL') return;
    const match = item.breakpoints
      ?.filter((r) => remWidth.value <= r.maxRem)
      .sort((a, b) => a.maxRem - b.maxRem)[0];
    if (match)
      return Math.min(match.columns, Math.max(1, item.children.length));
  });
  return {
    bindContainer: (el: unknown) => {
      container.value = el as HTMLElement;
    },
    rule,
  };
}
