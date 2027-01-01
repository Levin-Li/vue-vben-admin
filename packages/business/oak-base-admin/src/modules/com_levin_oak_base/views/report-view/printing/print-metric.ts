import type { VisualChart } from './print-types';

import { decimal, formatReportNumber } from '../report-number-format';
import { metricReading } from '../visuals/metric-reading';
import { roles } from '../visuals/options';
import { tint } from './print-paint';

// 使用内嵌的矢量符号，打印无需联网加载图标或图标字体。
const symbols = {
  money: 'M2 5H22V19H2Z M8 12A4 4 0 1 0 16 12A4 4 0 1 0 8 12',
  orders: 'M4 7H20L21 21H3Z M8 10V6A4 4 0 0 1 16 6V10',
  users:
    'M5 8A4 4 0 1 0 13 8A4 4 0 1 0 5 8 M2 20C2 12 16 12 16 20 M16 4Q23 8 16 12 M17 14Q22 15 22 20',
  trend: 'M2 18L9 11L13 15L22 6 M15 6H22V13',
  target:
    'M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12 M7 12A5 5 0 1 0 17 12A5 5 0 1 0 7 12 M11 12H13',
};

/** 只把数值换算为仪表几何坐标，正文始终使用查询原值。 */
export function metricSvg(
  { visual: v, rows, formats }: VisualChart,
  w: number,
  h: number,
  gray: boolean,
) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  function add(tag: string, attrs: Record<string, string | number>) {
    const el = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attrs))
      el.setAttribute(name, String(value));
    svg.append(el);
    return el;
  }
  const x = w / 2;
  const color = tint(v.color || '#5164d6', gray);
  const accent = tint(v.endColor || '#21bca6', gray);
  function label(value: string, y: number, size: number, fill: string) {
    const font = Math.min(
      size,
      (w * 0.92) / Math.max(1, Array.from(value).length),
    );
    add('text', {
      x,
      y: y + font * 0.34,
      'font-size': font,
      'font-family': 'NotoSC',
      'text-anchor': 'middle',
      fill,
    }).textContent = value;
  }
  const muted = tint('#202733', gray);
  const trackColor = tint('#e5e7eb', gray);
  const row = rows[v.trend ? rows.length - 1 : 0]!;
  const value = Number(decimal(row[0]));
  if (!Number.isFinite(value)) {
    label('暂无有效指标', h / 2, 14, muted);
    return svg;
  }
  const min = v.min ?? 0,
    max = v.max ?? 100;
  const ratio =
    max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
  const comparisons = roles(v)
    .slice(1)
    .map(
      (role, i) =>
        role.slice(0, 2) +
        ' ' +
        formatReportNumber(row[i + 1], formats[i + 1]).text,
    );
  const trend =
    v.trend && rows.length > 1 ? rows.map((r) => Number(decimal(r[0]))) : [];
  const showTrend = trend.length > 1 && trend.every(Number.isFinite);
  const area = h - (comparisons.length ? 20 : 0) - (showTrend ? 34 : 0);
  const icon =
    v.icon && Object.hasOwn(symbols, v.icon) ? symbols[v.icon] : undefined;
  const pad = icon ? Math.min(area * 0.22, 28) : 0;
  if (icon)
    add('path', {
      d: icon,
      transform: `translate(${x - pad / 2} 0) scale(${pad / 24})`,
      fill: 'none',
      stroke: color,
      'stroke-width': 1.8,
    });
  const y = (area + pad) / 2,
    r = Math.min(w, area - pad) * 0.41;
  const kind = v.kind;
  let textY = y;
  if (kind === 'PROGRESS') {
    const bar = { x: w * 0.1, y: y + 18, height: 10, rx: 5 };
    add('rect', { ...bar, width: w * 0.8, fill: trackColor });
    if (ratio) add('rect', { ...bar, width: w * 0.8 * ratio, fill: color });
    textY -= 10;
  } else if (kind === 'DIAL' || kind === 'RING' || kind === 'LIQUID') {
    const dial = kind === 'DIAL';
    const angle = (p: number) => Math.PI * (dial ? ((p - 0.5) * 4) / 3 : 2 * p);
    const point = (p: number) =>
      [x + r * Math.sin(angle(p)), y - r * Math.cos(angle(p))].join(' ');
    const arc = (p: number) =>
      `M${point(0)} A${r} ${r} 0 ${p > (dial ? 0.75 : 0.5) ? 1 : 0} 1 ${point(p)}`;
    const track = {
      fill: 'none',
      'stroke-width': r * 0.12,
      stroke: trackColor,
    };
    if (dial) add('path', { ...track, d: arc(1) });
    else add('circle', { ...track, cx: x, cy: y, r });
    if (kind === 'LIQUID') {
      // 圆弓形填充无需外部裁剪引用，避免多张图在同一打印页发生标识冲突。
      const level = y + r * (1 - 2 * ratio);
      const dx = 2 * r * Math.sqrt(ratio * (1 - ratio));
      if (ratio === 1)
        add('circle', { cx: x, cy: y, r, fill: accent, opacity: 0.42 });
      else if (ratio)
        add('path', {
          d: `M${x - dx} ${level} A${r} ${r} 0 ${ratio > 0.5 ? 1 : 0} 0 ${x + dx} ${level}Z`,
          fill: accent,
          opacity: 0.42,
        });
    } else if (!dial && ratio === 1)
      add('circle', { ...track, cx: x, cy: y, r, stroke: color });
    else if (ratio) add('path', { ...track, d: arc(ratio), stroke: color });
    if (dial) {
      add('path', {
        d: `M${x} ${y} L${point(ratio)}`,
        stroke: color,
        'stroke-width': 3,
      });
      textY += r * 0.42;
    }
  }
  const flip = kind === 'FLIP';
  if (flip)
    add('rect', {
      x: w * 0.025,
      y: textY - 23,
      width: w * 0.95,
      height: 46,
      rx: 5,
      fill: color,
    });
  label(
    metricReading(row[0], formats[0], v).text,
    textY,
    flip || kind === 'CARD' ? 28 : 18,
    flip ? '#ffffff' : color,
  );
  if (comparisons.length) label(comparisons.join('   '), area + 8, 12, muted);
  if (showTrend) {
    const low = Math.min(...trend),
      range = Math.max(...trend) - low || 1;
    const points = trend.map((n, i) =>
      [
        w * (0.1 + (0.8 * i) / (trend.length - 1)),
        h - 5 - (24 * (n - low)) / range,
      ].join(','),
    );
    add('polyline', {
      points: points.join(' '),
      fill: 'none',
      stroke: accent,
      'stroke-width': 2,
    });
  }
  return svg;
}
