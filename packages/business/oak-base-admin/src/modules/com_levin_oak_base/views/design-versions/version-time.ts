// 按本地时间显示审核通过时间，始终保留三位毫秒。
export function formatVersionTime(value?: null | number | string): string {
  if (value === undefined || value === null || value === '') return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join('-');
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((part) => pad(part))
    .join(':');
  const millis = date.getMilliseconds();
  return `${day} ${time}.${String(millis).padStart(3, '0')}`;
}

// 服务端分配正整数版本号。旧记录缺少某一项时，只展示已有信息。
export function formatVersionLabel(
  revision?: null | number,
  value?: null | number | string,
): string {
  const time = formatVersionTime(value);
  if (!revision || revision < 1 || !Number.isSafeInteger(revision)) return time;
  return time === '—' ? `V${revision}` : `V${revision} · ${time}`;
}
