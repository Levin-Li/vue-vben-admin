import type { ReportNumberFormat } from '../report-number-format';
import type { VisualStyle } from './options';

import {
  decimal,
  formatReportCell,
  formatReportNumber,
} from '../report-number-format';
import { roles } from './options';

/** 屏幕与打印共享末帧。数字翻牌只补足整数位，不让浮点换算或补位影响业务提示。 */
export function metricReading(
  raw: unknown,
  format: ReportNumberFormat | undefined,
  v: VisualStyle,
) {
  const value = decimal(raw);
  if (!value) {
    const { text } = formatReportNumber(raw, format);
    return { text, body: text, unit: '', hint: undefined };
  }
  // 增长率由统计分析直接返回百分数。分离单位，避免翻牌丢失或与旧后缀重复。
  const fieldUnit = format?.unit ?? (format?.kind === 'MONEY' ? '元' : '');
  let unit = v.unit || (format?.kind === 'PLAIN' ? '' : fieldUnit);
  if (fieldUnit === '%') unit = v.suffix?.startsWith('%') ? '' : '%';
  const display = formatReportCell(raw, format && { ...format, unit: '' });
  let body = display.text;
  if (v.kind === 'FLIP') {
    const sign = value.match(/^[+-]/)?.[0] ?? '';
    // 金额复用公共精度处理，翻牌只排数字，不把分组符占作一格。
    const compact =
      format?.kind === 'MONEY' ? display.text.replaceAll(',', '') : value;
    const [integer = '', fraction] = compact.replace(/^[+-]/, '').split('.');
    const padded = integer.padStart(Math.min(24, v.digits || 1), '0');
    body = sign + padded + (fraction ? `.${fraction}` : '');
  }
  const wrap = (digits: string) =>
    (v.prefix ?? '') + digits + unit + (v.suffix ?? '');
  return {
    text: wrap(body),
    body,
    unit,
    hint: display.hint ? wrap(display.hint) : undefined,
  };
}

/** 同比、环比可能是对比期值、差额或增长率，单位以各自的查询格式为准。 */
export function metricComparisons(
  style: VisualStyle,
  row?: unknown[],
  formats?: ReportNumberFormat[],
) {
  return roles(style)
    .slice(1)
    .map((name, index) => ({
      name: name.slice(0, 2),
      text: metricReading(row?.[index + 1], formats?.[index + 1], {}).text,
    }));
}

export function metricEase(t: number, easing: VisualStyle['easing']) {
  switch (easing) {
    case 'bounceOut': {
      if (t < 1 / 2.75) return 7.5625 * t * t;
      if (t < 2 / 2.75) return 7.5625 * (t - 1.5 / 2.75) ** 2 + 0.75;
      if (t < 2.5 / 2.75) return 7.5625 * (t - 2.25 / 2.75) ** 2 + 0.9375;
      return 7.5625 * (t - 2.625 / 2.75) ** 2 + 0.984_375;
    }
    case 'cubicInOut': {
      return t < 0.5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3;
    }
    case 'linear': {
      return t;
    }
    default: {
      return 1 - (1 - t) ** 3;
    }
  }
}
