import {
  parseInterfaceScale,
  resolveInterfaceScale,
} from '@levin/admin-framework/framework-commons/app/interface-scale';

export const presets = [
  [1366, 768],
  [1920, 1080],
  [2560, 1440],
  [3440, 1440],
  [3840, 2160],
  [5120, 2880],
  [7680, 4320],
  [768, 1024],
  [390, 844],
] as const;
export type ScreenSettings = {
  preset: string;
  width: number;
  height: number;
  turn: boolean;
  fit: boolean;
  percent: number;
};
export function screenSettings(
  value?: Partial<ScreenSettings>,
): ScreenSettings {
  const valid = (n: unknown, max: number): n is number =>
    typeof n === 'number' && Number.isInteger(n) && n >= 240 && n <= max;
  const { preset = '', width, height } = value ?? {};
  return {
    preset:
      preset === 'custom' || presets.some(([w, h]) => preset === `${w}x${h}`)
        ? preset
        : 'follow',
    width: valid(width, 8192) ? width : 1920,
    height: valid(height, 8192) ? height : 1080,
    turn: value?.turn === true,
    fit: value?.fit !== false,
    percent:
      typeof value?.percent === 'number' && Number.isFinite(value.percent)
        ? Math.max(5, Math.min(200, Math.round(value.percent)))
        : 100,
  };
}

// 预览只向同源空白文档复制样式与显示偏好。缩放按目标窗口计算，外层 transform 不参与排版。
export function mountReportViewport(
  view: Window,
  onMetrics?: (root: number, zoom: number) => void,
) {
  const doc = view.document;
  const source = document.documentElement;
  const root = doc.documentElement;
  root.lang = source.lang;
  doc.body.style.margin = '0';
  const target = doc.createElement('div');
  target.id = 'app';
  doc.body.appendChild(target);
  let pending = 0;
  function sync() {
    pending = 0;
    if (view.closed) return;
    root.className = source.className;
    for (const key of Array.from(source.style)) {
      if (key.startsWith('--') && !key.startsWith('--admin-interface-'))
        root.style.setProperty(key, source.style.getPropertyValue(key));
    }
    if (!source.style.getPropertyValue('--rem-max'))
      root.style.removeProperty('--rem-max');
    const adaptive = source.hasAttribute('data-admin-rem-adaptive');
    root.toggleAttribute('data-admin-rem-adaptive', adaptive);
    const requested =
      source.dataset.adminScaleChoice ||
      source.style.getPropertyValue('--admin-interface-scale') ||
      '1';
    const zoom = adaptive
      ? 1
      : resolveInterfaceScale(
          parseInterfaceScale(requested),
          view.innerWidth,
          view.innerHeight,
        );
    root.style.setProperty('zoom', String(zoom));
    root.style.setProperty('--admin-interface-scale', String(zoom));
    root.style.setProperty(
      '--admin-interface-viewport-width',
      `${view.innerWidth / zoom}px`,
    );
    root.style.setProperty(
      '--admin-interface-viewport-height',
      `${view.innerHeight / zoom}px`,
    );
    root.toggleAttribute('data-admin-interface-scale', zoom !== 1);
    onMetrics?.(Number.parseFloat(view.getComputedStyle(root).fontSize), zoom);
  }
  function queue() {
    if (!pending && !view.closed) pending = window.requestAnimationFrame(sync);
  }
  document.querySelectorAll('style,link[rel="stylesheet"]').forEach((el) => {
    const clone = el.cloneNode(true);
    if (el.tagName === 'LINK')
      clone.addEventListener('load', queue, { once: true });
    doc.head.appendChild(clone);
  });
  const observer = new MutationObserver(queue);
  observer.observe(source, {
    attributes: true,
    attributeFilter: [
      'style',
      'class',
      'data-admin-rem-adaptive',
      'data-admin-scale-choice',
    ],
  });
  view.addEventListener('resize', queue);
  function dispose() {
    observer.disconnect();
    window.cancelAnimationFrame(pending);
    view.removeEventListener('resize', queue);
    view.removeEventListener('pagehide', dispose);
  }
  view.addEventListener('pagehide', dispose);
  sync();
  return { target, dispose };
}
