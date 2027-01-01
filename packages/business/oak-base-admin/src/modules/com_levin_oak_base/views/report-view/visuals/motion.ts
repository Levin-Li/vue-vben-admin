import type { InjectionKey, Ref } from 'vue';
import type { VisualStyle } from './options';

import { inject, provide, ref, watch } from 'vue';

// 同一看板内共享页签轮播次数，重建卡片和跨页复用卡片都能辨别切换。
const switches: InjectionKey<Readonly<Ref<number>>> =
  Symbol('report-tab-switch');

export function provideChartSwitch(index: Ref<number>) {
  const count = ref(0);
  provide(switches, count);
  watch(index, () => count.value++, { flush: 'sync' });
  return () => {
    count.value = 0;
  };
}

export function useChartSwitch(): Readonly<Ref<number>> {
  return inject(switches, ref(0));
}

// 自动模式使用图形原生绘制。显式选择淡入、放大时只改变展示层。
export function playChartEffect(
  element: HTMLElement,
  visual: VisualStyle,
  duration: number,
): Animation | undefined {
  if (!visual.effect || visual.effect === 'AUTO' || visual.enabled === false)
    return;
  const easing = {
    linear: 'linear',
    cubicOut: 'cubic-bezier(.22,.61,.36,1)',
    cubicInOut: 'cubic-bezier(.65,0,.35,1)',
    bounceOut: 'cubic-bezier(.34,1.56,.64,1)',
  }[visual.easing ?? 'cubicOut'];
  return element.animate?.(
    visual.effect === 'FADE'
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [{ transform: 'scale(.1)' }, { transform: 'scale(1)' }],
    { duration, delay: visual.delay ?? 0, easing, fill: 'backwards' },
  );
}
