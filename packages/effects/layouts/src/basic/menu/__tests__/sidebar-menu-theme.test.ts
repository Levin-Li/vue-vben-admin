import { describe, expect, it } from 'vitest';
import { resolveSidebarMenuTheme } from '../sidebar-menu-theme';

describe('子菜单根据实际背景决定前景', () => {
  it('深色背景使用浅字，浅色背景使用深字', () => {
    expect(resolveSidebarMenuTheme(false, '#19233e', false)).toBe('dark');
    expect(resolveSidebarMenuTheme(false, '#e8eff9', true)).toBe('light');
    expect(resolveSidebarMenuTheme(false, undefined, false)).toBe('light');
    expect(resolveSidebarMenuTheme(false, undefined, true)).toBe('dark');
    expect(resolveSidebarMenuTheme(true, undefined, false)).toBe('dark');
  });
});
