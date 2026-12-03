import { describe, expect, it } from 'vitest';

import { defaultPreferences } from '../config';
import { PreferenceManager } from '../preferences';
import { updateCSSVariables } from '../update-css-variables';

// 动画时长应由持久化偏好驱动，并限制异常值。
describe('侧栏动画时长', () => {
  it('通过偏好管理器修改时长时立即更新页面', () => {
    const manager = new PreferenceManager();
    manager.updatePreferences({ theme: { animationEnabled: true } });
    manager.updatePreferences({ sidebar: { animationDuration: 850 } });
    expect(
      document.documentElement.style.getPropertyValue(
        '--sidebar-animation-duration',
      ),
    ).toBe('850ms');
    manager.updatePreferences({ sidebar: { animationDuration: 1000 } });
    expect(
      document.documentElement.style.getPropertyValue(
        '--sidebar-animation-duration',
      ),
    ).toBe('1000ms');
  });

  it('切换展示样式不会覆盖主题颜色', () => {
    const manager = new PreferenceManager();
    manager.updatePreferences({
      theme: { colorPrimary: 'hsl(212 100% 45%)' },
      navigation: { visualStyle: 'floating' },
    });
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe(
      '212 100% 45%',
    );
    manager.updatePreferences({ navigation: { visualStyle: 'minimal' } });
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe(
      '212 100% 45%',
    );
  });

  it('悬浮主题中手动选择经典蓝时实际使用该颜色', () => {
    const manager = new PreferenceManager();
    manager.updatePreferences({
      navigation: { visualStyle: 'floating' },
      theme: { builtinType: 'classic-blue', colorPrimary: 'hsl(212 100% 45%)' },
    });
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe(
      '212 100% 45%',
    );
  });

  it('将设置映射到动画变量并限制范围', () => {
    const preferences = structuredClone(defaultPreferences);
    preferences.sidebar.animationDuration = 900;
    updateCSSVariables(preferences);
    expect(
      document.documentElement.style.getPropertyValue(
        '--sidebar-animation-duration',
      ),
    ).toBe('900ms');
    preferences.sidebar.animationDuration = 2000;
    updateCSSVariables(preferences);
    expect(
      document.documentElement.style.getPropertyValue(
        '--sidebar-animation-duration',
      ),
    ).toBe('1500ms');
    preferences.theme.animationEnabled = false;
    updateCSSVariables(preferences);
    expect(
      document.documentElement.classList.contains('interaction-motion-enabled'),
    ).toBe(false);
    expect(
      document.documentElement.style.getPropertyValue(
        '--sidebar-animation-duration',
      ),
    ).toBe('1ms');
    preferences.theme.animationEnabled = true;
    updateCSSVariables(preferences);
    expect(
      document.documentElement.style.getPropertyValue(
        '--sidebar-animation-duration',
      ),
    ).toBe('1500ms');
  });
});
