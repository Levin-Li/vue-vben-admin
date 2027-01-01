import type { ReportRuntimePage } from '../report-runtime';
import { mixChartColor } from '../visuals/theme';

/** 纸张沿用单色或渐变首色。透明部分透出白纸，预览和 PDF 使用相同的六位颜色。 */
export function paperColor(
  background: ReportRuntimePage['background'],
  systemColor: string,
) {
  const gradient =
    background.mode === 'IMAGE' ? undefined : background.gradient;
  const first = gradient?.colors?.[0];
  const raw = first?.color || gradient?.from || background.color;
  if (!raw) return;
  const dynamic = /^SYSTEM(?::(100|[1-9]?\d))?$/.exec(raw);
  const fixed = /^(#[\da-f]{6})([\da-f]{2})?$/i.exec(raw);
  const base = dynamic ? systemColor : fixed?.[1];
  if (!base) return;
  const alpha = dynamic
    ? 1 - Number(dynamic[1] ?? 0) / 100
    : fixed?.[2]
      ? Number.parseInt(fixed[2], 16) / 255
      : 1;
  const opacity =
    alpha *
    (1 - (gradient?.transparency ?? 0) / 100) *
    (1 - (first?.transparency ?? 0) / 100);
  return opacity === 1
    ? base
    : mixChartColor(base, '#ffffff', 100 * (1 - opacity));
}
