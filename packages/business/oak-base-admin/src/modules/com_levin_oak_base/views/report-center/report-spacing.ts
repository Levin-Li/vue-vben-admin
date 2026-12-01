import type { ReportComponent } from '../../api/report-definition-management-service';

export function effectiveSpacing(defaults?: ReportComponent['spacing'], own?: ReportComponent['spacing']) {
  if (!defaults && !own) return undefined;
  return { ...defaults, ...own };
}

/** 只将受限数值转换为展示样式；未设置时沿用卡片原有默认样式。 */
export function reportSpacing(spacing?: ReportComponent['spacing']) {
  const valid = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 64;
  const result: { padding?: string; borderRadius?: string } = {};
  if (spacing?.padding && ['top', 'right', 'bottom', 'left'].every((side) => valid(spacing.padding![side as keyof typeof spacing.padding]))) {
    const p = spacing.padding;
    result.padding = `${p.top}px ${p.right}px ${p.bottom}px ${p.left}px`;
  }
  if (valid(spacing?.radius)) result.borderRadius = `${spacing.radius}px`;
  return result;
}
