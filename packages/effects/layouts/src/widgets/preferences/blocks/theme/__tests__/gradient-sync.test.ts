import { mount, flushPromises } from '@vue/test-utils';
import { afterEach, expect, it } from 'vitest';
import {
  preferencesManager,
  preferences,
  activeSurfaceGradients,
} from '@vben-core/foundation/preferences';
import Navigation from '../navigation-visual-style.vue';
import Surface from '../surface-gradient.vue';

afterEach(() => preferencesManager.resetPreferences());
it('上下区域开关同步，关闭总开关实际暂停绘制', async () => {
  preferencesManager.updatePreferences({
    navigation: { gradientEnabled: true },
  });
  const upper = mount(Navigation, {
    props: { navigationGradientEnabled: true },
  });
  const lower = mount(Surface, {
    props: {
      target: 'sidebar',
      label: '侧边栏背景色',
      color: '#ffffff',
      disabled: false,
    },
  });
  try {
    const a = () => upper.get('[aria-label="侧边栏渐变"]');
    const b = () => lower.get('[aria-label="侧边栏背景色渐变"]');
    expect(a().attributes('aria-checked')).toBe('true');
    expect(b().attributes('aria-checked')).toBe('true');
    await b().trigger('click');
    await flushPromises();
    expect(a().attributes('aria-checked')).toBe('false');
    expect(b().attributes('aria-checked')).toBe('false');
    await a().trigger('click');
    await flushPromises();
    expect(b().attributes('aria-checked')).toBe('true');
    preferencesManager.updatePreferences({
      navigation: { gradientEnabled: false },
    });
    await flushPromises();
    expect(a().attributes('aria-checked')).toBe('false');
    expect(b().attributes('aria-checked')).toBe('false');
    expect(activeSurfaceGradients(preferences)).toBeUndefined();
    expect(document.documentElement.dataset.surfaceGradients).toBeUndefined();
  } finally {
    upper.unmount();
    lower.unmount();
  }
});
