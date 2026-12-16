import type { ReportComponent } from '../../api/report-definition-management-service';

import { toDesignRem } from '@levin/admin-framework/framework-commons/shared/design-scale';

export function effectiveSpacing(
  defaults?: ReportComponent['spacing'],
  own?: ReportComponent['spacing'],
) {
  if (!defaults && !own) return undefined;
  return { ...defaults, ...own };
}

/** 只将受限数值转换为展示样式；未设置时沿用卡片原有默认样式。 */
export function reportSpacing(spacing?: ReportComponent['spacing']) {
  const valid = (value: unknown): value is number =>
    Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 64;
  const result: { borderRadius?: string; padding?: string } = {};
  const p = spacing?.padding;
  if (p && [p.top, p.right, p.bottom, p.left].every((value) => valid(value))) {
    result.padding = [p.top, p.right, p.bottom, p.left]
      .map((value) => toDesignRem(value))
      .join(' ');
  }
  if (valid(spacing?.radius)) result.borderRadius = toDesignRem(spacing.radius);
  return result;
}

export function layoutPadding(
  own?: ReportComponent['spacing'],
  defaults?: ReportComponent['spacing'],
) {
  return (['top', 'right', 'bottom', 'left'] as const)
    .map((side) =>
      toDesignRem(own?.padding?.[side] ?? defaults?.padding?.[side] ?? 0),
    )
    .join(' ');
}
