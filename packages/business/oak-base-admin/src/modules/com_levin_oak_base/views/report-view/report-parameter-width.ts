/**
 * 报表筛选参数的最小占位宽度（rem，根字号 16px 基准）。
 * 日期范围与日期时间范围必须容纳完整两端值、分隔符、图标和留白，不能被通用栅格列宽压缩。
 */
export const REPORT_DATE_MIN_WIDTH_REM = 8.125;
export const REPORT_DATETIME_MIN_WIDTH_REM = 12.125;
export const REPORT_DATE_RANGE_MIN_WIDTH_REM = REPORT_DATE_MIN_WIDTH_REM * 2;
export const REPORT_DATETIME_RANGE_MIN_WIDTH_REM = REPORT_DATETIME_MIN_WIDTH_REM * 2;
export const REPORT_PARAMETER_DEFAULT_MIN_WIDTH_REM = 14;

export function reportParameterMinimumWidthRem(
  type: string | undefined,
) {
  if (type === 'DATE') return REPORT_DATE_MIN_WIDTH_REM;
  if (type === 'DATETIME') return REPORT_DATETIME_MIN_WIDTH_REM;
  if (type === 'DATETIME_RANGE') return REPORT_DATETIME_RANGE_MIN_WIDTH_REM;
  if (type === 'DATE_RANGE') return REPORT_DATE_RANGE_MIN_WIDTH_REM;
  return REPORT_PARAMETER_DEFAULT_MIN_WIDTH_REM;
}

export function reportParametersMinimumWidthRem(
  parameters: readonly { type: string }[],
) {
  return Math.max(
    REPORT_PARAMETER_DEFAULT_MIN_WIDTH_REM,
    ...parameters.map((parameter) => reportParameterMinimumWidthRem(parameter.type)),
  );
}
