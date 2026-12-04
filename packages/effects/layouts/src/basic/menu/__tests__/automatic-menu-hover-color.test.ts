import { describe, expect, it } from 'vitest';
import { TinyColor } from '@vben/runtime/utils';
import { automaticMenuHoverColor } from '../automatic-menu-hover-color';

// 亮色背景加深、暗色背景变浅，即使选中色与背景亮度关系相反。
describe('菜单自动悬停颜色', () => {
  it.each([
    ['#f7f5f2', '#ffffff', 'darken'],
    ['#181a20', '#000000', 'lighten'],
  ])('根据 %s 的背景亮度选择方向', (background, primary, direction) => {
    const result = new TinyColor(`hsl(${automaticMenuHoverColor(background, primary)})`);
    const base = new TinyColor(background).toHsl().l;
    expect(direction === 'darken' ? result.toHsl().l < base : result.toHsl().l > base).toBe(true);
    expect(Math.abs(result.toHsl().l - base)).toBeLessThanOrEqual(0.13);
  });
  it('深色模式仅提亮背景并保持原色相', () => {
    const result = automaticMenuHoverColor('#1c1e23', '#ff7700', true);
    expect(result).toBe(automaticMenuHoverColor('#1c1e23', '#0000ff', true));
    expect(automaticMenuHoverColor('hsl(222.34deg 10.43% 12.27%)', '#ff7700', true)).toBe(automaticMenuHoverColor('hsl(222.34 10.43% 12.27%)', '#ff7700', true));
    expect(new TinyColor(`hsl(${result})`).getBrightness()).toBeGreaterThan(new TinyColor('#1c1e23').getBrightness());
  });
  it('浅色页面的深色侧栏以白字计算并适度提亮', () => {
    const base = new TinyColor('hsl(222 39% 18%)');
    const result = new TinyColor(`hsl(${automaticMenuHoverColor('hsl(222 39% 18%)', '#5267b9', true, '#ffffff')})`);
    expect(result.getLuminance()).toBeGreaterThan(base.getLuminance());
    expect(result.toHsl().l).toBeGreaterThan(0.18);
  });
  it('悬停色与白字接近时反向加深，避免降低文字对比度', () => {
    const base = new TinyColor('#777777');
    const result = new TinyColor(`hsl(${automaticMenuHoverColor('#777777', '#ffffff', true, '#ffffff', 12)})`);
    expect(result.getLuminance()).toBeLessThan(base.getLuminance());
  });
  it('背景已有低对比度时悬停不会进一步降低对比', () => {
    const base = new TinyColor('#aaaaaa');
    const text = new TinyColor('#bbbbbb');
    const result = new TinyColor(`hsl(${automaticMenuHoverColor('#aaaaaa', '#ffffff', true, '#bbbbbb', 4)})`);
    const contrast = (value: TinyColor) => (Math.max(value.getLuminance(), text.getLuminance()) + 0.05) / (Math.min(value.getLuminance(), text.getLuminance()) + 0.05);
    expect(contrast(result)).toBeGreaterThanOrEqual(contrast(base) - 0.02);
  });
  it.each([
    ['#ffffff', '#111111', false],
    ['#1c1e23', '#f5f5f5', true],
    ['#18284a', '#ffffff', true],
    ['#e8eff9', '#1e293b', false],
  ])('背景 %s 与文字 %s 的悬停对比度不低于 4.5', (background, foreground, dark) => {
    const text = new TinyColor(foreground);
    const result = new TinyColor(`hsl(${automaticMenuHoverColor(background, '#5367bf', dark, foreground)})`);
    const contrast = (Math.max(text.getLuminance(), result.getLuminance()) + 0.05) /
      (Math.min(text.getLuminance(), result.getLuminance()) + 0.05);
    expect(contrast).toBeGreaterThanOrEqual(4.5);
  });
  it('中间亮度根据当前选中色动态变化', () => {
    expect(automaticMenuHoverColor('#808080', '#ff0000')).not.toBe(automaticMenuHoverColor('#808080', '#0000ff'));
  });
});
