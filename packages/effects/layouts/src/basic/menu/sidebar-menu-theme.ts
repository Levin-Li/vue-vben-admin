import { TinyColor } from '@vben/runtime/utils';

/** 子菜单实际背景决定其前景和选中态，避免深底深字。 */
export function resolveSidebarMenuTheme(
  globalDark: boolean,
  background: string | undefined,
  fallbackDark: boolean,
): 'dark' | 'light' {
  if (globalDark) return 'dark';
  if (background) return new TinyColor(background).isDark() ? 'dark' : 'light';
  return fallbackDark ? 'dark' : 'light';
}
