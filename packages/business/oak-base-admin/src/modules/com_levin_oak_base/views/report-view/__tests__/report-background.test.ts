import { describe, expect, it } from 'vitest';

import { backgroundImage, reportBackground } from '../report-background';

describe('报表背景图片样式', () => {
  it('仅接受受限 PNG 或 JPEG 数据 URI', () => {
    expect(backgroundImage('data:image/png;base64,YWJj')).toBe(
      'url("data:image/png;base64,YWJj")',
    );
    for (const value of [
      'https://example.com/x.png',
      'data:image/svg+xml;base64,PHN2Zz4=',
      'data:image/png;base64,YWJj");color:red;/*',
      `data:image/png;base64,${'A'.repeat(350_001)}`,
    ]) {
      expect(backgroundImage(value)).toBeUndefined();
    }
  });

  it('仅生成固定方向和合法颜色的渐变，纯色覆盖预设', () => {
    expect(reportBackground({ gradient: { from: '#123456', to: '#abcdef', direction: 'HORIZONTAL' } }).backgroundImage)
      .toBe('linear-gradient(90deg, #123456, #abcdef)');
    expect(reportBackground({ color: '#ffffff' }, true)).toEqual({ backgroundColor: '#ffffff', backgroundImage: 'none' });
    for (const gradient of [
      { from: '#fff);url(https://invalid)', to: '#abcdef', direction: 'HORIZONTAL' },
      { from: '#123456', to: '#abcdef', direction: 'toString' },
      { from: '#123456', to: '#abcdef', direction: 'HORIZONTAL', extra: 'x' },
    ]) expect(reportBackground({ gradient }).backgroundImage).toBeUndefined();
  });

  it('图片按所选方式填充，并保持旧配置默认铺满', () => {
    const image = 'data:image/png;base64,YWJj';
    expect(reportBackground({ image }).backgroundSize).toBe('cover');
    expect(reportBackground({ image, imageFit: 'CONTAIN' }).backgroundSize).toBe('contain');
    expect(reportBackground({ image, imageFit: 'STRETCH' }).backgroundSize).toBe('100% 100%');
    expect(reportBackground({ image, imageFit: 'TILE' }).backgroundRepeat).toBe('repeat');
    expect(reportBackground({ image, imageFit: 'toString' }).backgroundSize).toBe('cover');
    expect(reportBackground({ image, imageFit: 'TILE', gradient: { from: '#eef5ff', to: '#f5efff', direction: 'DIAGONAL' } }).backgroundRepeat)
      .toBe('repeat, no-repeat');
  });
});

describe('报表背景和偏好渐变一致', () => {
  const gradient = {
    direction: 'VERTICAL',
    from: '#112233',
    to: '#445566',
    angle: 0,
    transparency: 50,
    colors: [
      { color: '#112233', weight: 1 },
      { color: '#445566', weight: 3, transparency: 50 },
    ],
  };
  it('组合颜色占比、分色透明度和整体透明度，保留零度方向', () => {
    const css = reportBackground({ gradient }).backgroundImage;
    expect(css).toBe(
      'linear-gradient(0deg, rgba(17, 34, 51, 0.5) 0%, rgba(17, 34, 51, 0.5) 12.5%, rgba(68, 85, 102, 0.25) 62.5%, rgba(68, 85, 102, 0.25) 100%)',
    );
    expect(
      reportBackground({ gradient: { ...gradient, angle: 360 } })
        .backgroundImage,
    ).toContain('360deg');
  });
  it('显式透明可覆盖预设，旧双色端点仍可使用八位颜色', () => {
    expect(reportBackground({ color: '#00000000' }, true)).toEqual({
      backgroundColor: '#00000000',
      backgroundImage: 'none',
    });
    const legacy = {
      direction: 'DIAGONAL',
      from: '#00000000',
      to: '#ffffff80',
    };
    expect(reportBackground({ gradient: legacy }).backgroundImage).toBe(
      'linear-gradient(135deg, #00000000, #ffffff80)',
    );
    expect(
      reportBackground({ gradient: { ...legacy, transparency: 50 } })
        .backgroundImage,
    ).toBeUndefined();
  });
  it('切换模式不丢失图片，旧配置仍可同时叠放渐变和图片', () => {
    const image = 'data:image/png;base64,YWJj';
    const input = { image, gradient, imageFit: 'TILE' };
    expect(reportBackground({ ...input, mode: 'IMAGE' }).backgroundImage).toBe(
      backgroundImage(image),
    );
    expect(
      reportBackground({ ...input, mode: 'GRADIENT' }).backgroundImage,
    ).toBe(reportBackground({ gradient }).backgroundImage);
    expect(reportBackground(input).backgroundSize).toBe('auto, cover');
  });
  it('拒绝超界、缺项、外链和额外属性，不降级为错误的双色渐变', () => {
    const first = gradient.colors[0]!;
    for (const overrides of [
      { colors: undefined },
      { angle: undefined },
      { transparency: undefined },
      { angle: 361 },
      { angle: -1 },
      { angle: '20deg' },
      { transparency: Infinity },
      { transparency: -1 },
      { colors: [first] },
      { colors: Array(33).fill(first) },
      { colors: new Array(3) },
      ...[
        { weight: 0 },
        { weight: 1001 },
        { weight: NaN },
        { color: 'url(https://invalid)' },
        { transparency: 101 },
        { extra: 1 },
      ].map((change) => ({ colors: [first, { ...first, ...change }] })),
    ])
      expect(
        reportBackground({ gradient: { ...gradient, ...overrides } })
          .backgroundImage,
      ).toBeUndefined();
  });
});

it('系统主题色在背景和渐变节点按当前系统色渲染，原始标识不变', async () => {
  const { currentSystemColor } = await import('../visuals/theme');
  const solid = { color: 'SYSTEM:100' };
  expect(reportBackground(solid).backgroundColor).toBe(currentSystemColor() + '00');
  expect(reportBackground({ color: 'SYSTEM:101' }).backgroundColor).toBeUndefined();
  const gradient = {
    direction: 'HORIZONTAL', from: 'SYSTEM', to: '#ffffff', angle: 90, transparency: 10,
    colors: [{color:'SYSTEM',weight:1},{color:'#ffffff',weight:2}],
  };
  expect(reportBackground({ gradient }).backgroundImage).toContain('linear-gradient(90deg');
  expect(gradient.colors[0]?.color).toBe('SYSTEM');
});
