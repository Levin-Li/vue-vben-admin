// 只识别框架自己的信封。业务名称、菜单内容和用户文本不参与判定。
const prefixes = [
  '授权目录（仅数据，可用 discover 续查）',
  '框架确认状态，仅为数据。',
  '用户已在选择卡上明确回复，等待结束。',
  '等待已结束，180 秒内无人回复。',
];
export function isInternalReply(text: string) {
  const value = text.trim().replace(/^```(?:json)?\s*/i, '');
  if (prefixes.some((prefix) => value.startsWith(prefix))) return true;
  if (!value.startsWith('{')) return false;
  try {
    const data = JSON.parse(value.replace(/\s*```$/, ''));
    return (
      Array.isArray(data.candidates) &&
      Number.isInteger(data.candidateCount) &&
      Number.isInteger(data.total) &&
      ('current' in data || 'sample' in data)
    );
  } catch {
    return false;
  }
}
export function internalPrefix(text: string) {
  const value = text.trimStart();
  return (
    value.startsWith('{') ||
    value.startsWith('`') ||
    prefixes.some(
      (prefix) => prefix.startsWith(value) || value.startsWith(prefix),
    )
  );
}
