import { describe, expect, it, vi } from 'vitest';

import { ensureConfiguredAccessMode, overridesPreferences } from '../preferences';

describe('bootstrap application preferences', () => {
  it('旧浏览器偏好不能覆盖入口指定的后端菜单模式', () => {
    const update = vi.fn();
    ensureConfiguredAccessMode('frontend', update);
    expect(update).toHaveBeenCalledWith({ app: { accessMode: 'backend' } });
    update.mockClear();
    ensureConfiguredAccessMode('backend', update);
    expect(update).not.toHaveBeenCalled();
  });
  it('uses the backend administration module as the default application home', () => {
    expect(overridesPreferences.app?.defaultHomePath).toBe('/clob/V1/index');
  });

  it('主题模式使用公共偏好默认值，不在启动应用重复覆盖', () => {
    expect(overridesPreferences.theme).toBeUndefined();
  });
});
