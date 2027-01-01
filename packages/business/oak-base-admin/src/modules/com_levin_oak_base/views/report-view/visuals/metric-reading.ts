import type { ReportNumberFormat } from '../report-number-format';
import type { VisualStyle } from './options';

import {
  decimal,
  formatReportCell,
  formatReportNumber,
} from '../report-number-format';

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
  const grouped = format && format.kind !== 'PLAIN';
  const unit =
    v.unit ||
    (grouped ? (format.unit ?? (format.kind === 'MONEY' ? '元' : '')) : '');
  const display = formatReportCell(
    raw,
    grouped ? { ...format, unit: '' } : format,
  );
  let body = display.text;
  if (v.kind === 'FLIP') {
    const sign = value.match(/^[+-]/)?.[0] ?? '';
    const compact =
      format?.kind === 'MONEY' && /\.\d{6,}0$/.test(value)
        ? value.replace(/(\.\d{2}\d*?)0+$/, '$1')
        : value;
    const [integer = '', fraction] = compact.slice(sign.length).split('.');
    const padded = integer.padStart(Math.min(24, v.digits || 1), '0');
    body =
      sign +
      (grouped ? padded.replaceAll(/\B(?=(\d{4})+$)/g, ',') : padded) +
      (fraction ? `.${fraction}` : '');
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
