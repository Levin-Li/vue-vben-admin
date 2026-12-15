import { describe, expect, it } from 'vitest';
import { getConfiguredModalMaxWidthPx, modalLength } from '../design-scale';

describe('动态弹窗设计值', () => {
  it.each([
    [1120, 1120, 1120],
    [
      'min(80vw, 1120px)',
      'min(calc(var(--admin-interface-viewport-width, 100vw) * 0.8), 1120px)',
      1120,
    ],
    [
      'min(80vw, 70rem)',
      'min(calc(var(--admin-interface-viewport-width, 100vw) * 0.8), 70rem)',
      1120,
    ],
    [
      'calc(100vh - 220px)',
      'calc(calc(var(--admin-interface-viewport-height, 100vh) * 1) - 220px)',
      220,
    ],
    ['92%', '92%', undefined],
    ['1px', '1px', 1],
  ] as const)('兼容 %s 并避免重复换算', (input, rendered, logical) => {
    expect(modalLength(input)).toBe(rendered);
    expect(modalLength(rendered)).toBe(rendered);
    expect(getConfiguredModalMaxWidthPx(input)).toBe(logical);
    expect(getConfiguredModalMaxWidthPx(rendered)).toBe(logical);
  });
});

it('只有显式 rem 按生效根字号计算弹窗可用宽度', () => {
  expect(getConfiguredModalMaxWidthPx('min(80vw, 70rem)', 20)).toBe(1400);
  expect(getConfiguredModalMaxWidthPx('1120px', 20)).toBe(1120);
  expect(getConfiguredModalMaxWidthPx(1120, 20)).toBe(1120);
});
