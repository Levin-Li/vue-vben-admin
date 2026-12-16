import { describe, expect, it } from 'vitest';
import { effectiveSpacing, reportSpacing } from '../report-spacing';

describe('报表间距继承', () => {
  it('未单独设置时继承全局，单独设置只覆盖对应属性', () => {
    const global = { padding: { top: 4, right: 8, bottom: 12, left: 16 }, radius: 10 };
    expect(reportSpacing(effectiveSpacing(global))).toEqual({ padding: '0.25rem 0.5rem 0.75rem 1rem', borderRadius: '0.625rem' });
    expect(reportSpacing(effectiveSpacing(global, { radius: 2 }))).toEqual({ padding: '0.25rem 0.5rem 0.75rem 1rem', borderRadius: '0.125rem' });
    expect(reportSpacing()).toEqual({});
  });
  it('不将非法值转换为 CSS', () => {
    expect(reportSpacing({ radius: 65, padding: { top: -1, right: 1, bottom: 1, left: 1 } })).toEqual({});
  });
});
