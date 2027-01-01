/** 比较报表的本地日历值。避免时区转换和 JS Date 截断微秒。 */
export function dateKey(value: string, end = false): string {
  const match = /^(\d{4})-(\d\d)-(\d\d)(?:T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.(\d{1,9}))?)?)?$/.exec(value);
  const day = value.slice(0, 10);
  const parsed = new Date(day + 'T00:00:00Z');
  if (!match || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day)
    throw Error('请填写有效的日期或日期时间');
  if (!match[4] && end) return day + 'T23:59:59.999999999';
  return day + 'T' + (match[4] ?? '00') + ':' + (match[5] ?? '00') + ':' +
    (match[6] ?? '00') + '.' + (match[7] ?? '').padEnd(9, '0');
}
