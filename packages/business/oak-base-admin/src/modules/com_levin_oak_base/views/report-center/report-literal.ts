import type { ReportFieldType } from '../../api/report-definition-management-service';

function validDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!;
}

/** 常量始终是字符串，避免前端数字精度丢失；服务端仍按真实字段类型重新校验。 */
export function validReportLiteral(value: unknown, type: ReportFieldType): value is string {
  if (typeof value !== 'string' || !value.trim() || value.length > 256) return false;
  if (type === 'STRING') return true;
  if (type === 'BOOLEAN') return value === 'true' || value === 'false';
  if (type === 'INTEGER') {
    if (!/^[+-]?\d+$/.test(value)) return false;
    try { const number = BigInt(value); return number >= -9223372036854775808n && number <= 9223372036854775807n; } catch { return false; }
  }
  if (type === 'DECIMAL') return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value);
  if (type === 'DATE') return validDate(value);
  if (type === 'DATETIME') {
    const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?$/.exec(value);
    return !!match && validDate(match[1]!) && Number(match[2]) <= 23 && Number(match[3]) <= 59
      && (match[4] === undefined || Number(match[4]) <= 59);
  }
  return false;
}
