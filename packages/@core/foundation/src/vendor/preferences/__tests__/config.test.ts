import { describe, expect, it } from 'vitest';

import { defaultPreferences } from '../config';
import { BUILT_IN_THEME_PRESETS } from '../constants';

describe('默认偏好设置', () => {
  it('恢复默认时使用浅色主题', () => {
    expect(defaultPreferences.theme.mode).toBe('light');
    expect(defaultPreferences.navigation.visualStyle).toBe('floating');
    expect(defaultPreferences.theme.colorPrimary).toBe('hsl(230 46% 55%)');
    expect(BUILT_IN_THEME_PRESETS.slice(0, 4).map((item) => item.type)).toEqual(
      ['default', 'classic-blue', 'sky-blue', 'deep-blue'],
    );
  });
});
