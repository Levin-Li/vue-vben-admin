import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from 'vue';
import { useEffectiveRootFontSize } from '@vben-core/foundation/composables';
import { interfaceZoom } from '@vben-core/foundation/shared/utils';

export function useAssistantDisplay(open: { value: boolean }) {
  const rootSize = useEffectiveRootFontSize();
  const docked = ref(false);
  const popupBody = shallowRef<HTMLElement>();
  const notice = ref('');
  const width = ref(0);
  const canDock = computed(() => width.value >= 64 * rootSize.value);
  let popup: Window | null = null;
  let observer: MutationObserver | undefined;

  function floating() {
    docked.value = false;
    notice.value = '';
    observer?.disconnect();
    observer = undefined;
    const previous = popup;
    popup = null;
    popupBody.value = undefined;
    previous?.close();
  }

  function measure() {
    width.value = window.innerWidth / interfaceZoom(window);
  }
  watch(canDock, (allowed) => {
    if (!allowed && docked.value) floating();
  });
  watch(
    () => open.value,
    (visible) => {
      if (!visible) floating();
    },
    { flush: 'sync' },
  );

  function detach() {
    const child = window.open('', '_blank', 'popup,width=540,height=760');
    if (!child) {
      floating();
      notice.value = '请允许弹出窗口后重试，助手已返回悬浮模式。';
      return;
    }
    floating();
    popup = child;
    const doc = child.document;
    doc.title = 'AI 助手';
    doc.body.style.margin = '0';
    // 只向本次打开的空白窗口复制主题与样式，业务数据仍由原组件管理。
    const source = document.documentElement;
    const syncTheme = () => {
      doc.documentElement.className = source.className;
      for (const key of Array.from(source.style)) {
        if (key.startsWith('--'))
          doc.documentElement.style.setProperty(
            key,
            source.style.getPropertyValue(key),
          );
      }
    };
    syncTheme();
    observer = new MutationObserver(syncTheme);
    observer.observe(source, {
      attributes: true,
      attributeFilter: ['class', 'style'],
    });
    document
      .querySelectorAll('style,link[rel="stylesheet"]')
      .forEach((style) => {
        doc.head.append(style.cloneNode(true));
      });
    child.addEventListener(
      'pagehide',
      () => {
        if (popup === child) {
          popup = null;
          floating();
        }
      },
      { once: true },
    );
    popupBody.value = doc.body;
  }
  onMounted(() => {
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('admin-interface-scale-change', measure);
    window.addEventListener('pagehide', floating);
  });
  onBeforeUnmount(() => {
    floating();
    window.removeEventListener('resize', measure);
    window.removeEventListener('admin-interface-scale-change', measure);
    window.removeEventListener('pagehide', floating);
  });
  return { canDock, detach, docked, floating, notice, popupBody };
}
