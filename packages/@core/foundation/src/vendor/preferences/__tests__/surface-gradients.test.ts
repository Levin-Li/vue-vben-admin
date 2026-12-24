import { describe, expect, it } from 'vitest';

import { applySurfaceGradients, gradientImage } from '../surface-gradients';

const gradient = {
  enabled: true,
  start: '#123456',
  end: '#ffffff',
  angle: 135,
  transparency: 35,
};

describe('独立背景渐变', () => {
  it('限制角度和透明度，忽略非法颜色与未开启的配置', () => {
    expect(gradientImage(gradient)).toContain('135deg');
    expect(gradientImage(gradient)).toContain('0.65');
    expect(
      gradientImage({ ...gradient, angle: 500, transparency: 150 }),
    ).toContain('360deg');
    expect(gradientImage({ ...gradient, end: 'url(bad)' })).toBe('');
    expect(gradientImage({ ...gradient, enabled: false })).toBe('');
  });

  it('不同区域分别更新，深色暂停或旧配置不留残余', () => {
    const root = document.createElement('div');
    applySurfaceGradients(root, { sidebar: gradient, tableHover: gradient });
    expect(root.dataset.surfaceGradients).toBe('sidebar tableHover');
    applySurfaceGradients(root, { sidebar: gradient });
    expect(root.style.getPropertyValue('--surface-tableHover')).toBe('');
    expect(root.style.getPropertyValue('--surface-sidebar')).toBe(
      gradientImage(gradient),
    );
    applySurfaceGradients(root);
    expect(root.dataset.surfaceGradients).toBeUndefined();
    expect(root.style.getPropertyValue('--surface-sidebar')).toBe('');
  });
});
