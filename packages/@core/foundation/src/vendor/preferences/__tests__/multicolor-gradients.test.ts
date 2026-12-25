import { expect, it } from 'vitest';
import {
  colorGradientImage,
  gradientColorPositions,
  normalizedGradientColors,
  surfaceBackgroundImage,
} from '../surface-gradients';
import { PreferenceManager } from '../preferences';

it('占比只求和归一化，缩放所有数值不改变颜色区间', () => {
  const colors = [
    { color: '#112233', weight: 1 },
    { color: '#445566', weight: 2 },
    { color: '#778899', weight: 1 },
  ];
  expect(gradientColorPositions(colors)).toEqual([12.5, 50, 87.5]);
  expect(
    gradientColorPositions(
      colors.map((color) => ({ ...color, weight: color.weight * 3 })),
    ),
  ).toEqual([12.5, 50, 87.5]);
  const css = colorGradientImage({ colors, angle: 270, transparency: 30 });
  expect(css).toContain('270deg');
  expect(css).toContain('0.7');
  expect(css).toContain('50%');
});

it('拒绝非法颜色、空或负占比，透明度与角度限制在有效区间', () => {
  const colors = [
    { color: '#112233', weight: 1 },
    { color: '#ffffff', weight: 1 },
  ];
  for (const invalid of [0, -1, NaN, Infinity, 1001])
    expect(
      normalizedGradientColors([
        { ...colors[0]!, weight: invalid },
        colors[1]!,
      ]),
    ).toEqual([]);
  expect(
    colorGradientImage({
      colors: [{ color: 'url(evil)', weight: 1 }, colors[1]!],
      angle: 0,
      transparency: 0,
    }),
  ).toBe('');
  expect(
    colorGradientImage({ colors, angle: 400, transparency: 120 }),
  ).toContain('360deg');
  expect(colorGradientImage({ colors, angle: NaN, transparency: 0 })).toBe('');
});

it('减色和删除列表整体替换，区域副本不受列表删除影响，载入可恢复', () => {
  const manager = new PreferenceManager();
  const colors = [
    { color: '#112233', weight: 1 },
    { color: '#445566', weight: 1 },
    { color: '#ffffff', weight: 1 },
  ];
  const preset = { name: '多色', colors, angle: 90, transparency: 20 };
  manager.updatePreferences({
    theme: {
      gradientPresets: [preset],
      surfaceGradients: {
        crudHeader: {
          ...preset,
          enabled: true,
          start: '#112233',
          end: '#ffffff',
        },
      },
    },
  });
  manager.updatePreferences({
    theme: {
      gradientPresets: [],
      surfaceGradients: { crudHeader: { colors: colors.slice(0, 2) } },
    },
  });
  expect(manager.getPreferences().theme.gradientPresets).toEqual([]);
  expect(
    manager.getPreferences().theme.surfaceGradients?.crudHeader?.colors,
  ).toHaveLength(2);
  const serialized = JSON.parse(JSON.stringify(manager.getPreferences()));
  const other = new PreferenceManager();
  other.updatePreferences(serialized);
  expect(
    other.getPreferences().theme.surfaceGradients?.crudHeader?.colors,
  ).toEqual(colors.slice(0, 2));
  expect(other.getPreferences().theme.gradientPresets).toEqual([]);
});

it('同一区域的单色不叠加旧渐变', () => {
  const image = surfaceBackgroundImage({
    enabled: false,
    solidEnabled: true,
    solidColor: '#123456',
    colors: [
      { color: '#ffffff', weight: 1 },
      { color: '#abcdef', weight: 1 },
    ],
    transparency: 0,
  });
  expect(image).toContain('rgb(18, 52, 86)');
  expect(image).not.toContain('171');
});

it('标签栏默认关闭，主动开启保存后能回读', () => {
  const manager = new PreferenceManager();
  expect(manager.getPreferences().tabbar.enable).toBe(false);
  manager.updatePreferences({ tabbar: { enable: true } });
  const saved = JSON.parse(JSON.stringify(manager.getPreferences()));
  const other = new PreferenceManager();
  other.updatePreferences(saved);
  expect(other.getPreferences().tabbar.enable).toBe(true);
});

it('初始化不拼接默认列表，空列表刷新后不会复活默认项', async () => {
  const manager = new PreferenceManager();
  await manager.initPreferences({
    namespace: 'gradient-array-overrides',
    overrides: { theme: { gradientPresets: [] } },
  });
  expect(manager.getInitialPreferences().theme.gradientPresets).toEqual([]);
  expect(manager.getPreferences().theme.gradientPresets).toEqual([]);
  const withDefaults = new PreferenceManager();
  await withDefaults.initPreferences({ namespace: 'gradient-default-count' });
  expect(withDefaults.getPreferences().theme.gradientPresets).toHaveLength(4);
});

it('单色透明度不覆盖已选渐变的透明度', () => {
  const image = surfaceBackgroundImage({
    enabled: false,
    solidEnabled: true,
    solidColor: '#123456',
    transparency: 80,
    solidTransparency: 25,
  });
  expect(image).toContain('0.75');
});

it('浅色顶栏的两个菜单单色独立生效，深色时暂停', () => {
  const manager = new PreferenceManager();
  manager.updatePreferences({
    theme: {
      mode: 'light',
      semiDarkHeader: false,
      headerMenuBackgroundColorCustom: true,
      headerMenuBackgroundColor: '#4b7cff',
      headerMenuThemeColorCustom: true,
      headerMenuThemeColor: '#abcdef',
    },
  });
  expect(
    document.documentElement.style.getPropertyValue('--header-menu-background'),
  ).not.toBe('');
  expect(
    document.documentElement.style.getPropertyValue(
      '--header-menu-theme-color',
    ),
  ).not.toBe('');
  manager.updatePreferences({
    theme: { headerMenuBackgroundColorCustom: false },
  });
  expect(
    document.documentElement.style.getPropertyValue('--header-menu-background'),
  ).toBe('');
  expect(
    document.documentElement.style.getPropertyValue(
      '--header-menu-theme-color',
    ),
  ).not.toBe('');
  manager.updatePreferences({ theme: { mode: 'dark' } });
  expect(
    document.documentElement.style.getPropertyValue(
      '--header-menu-theme-color',
    ),
  ).toBe('');
});
