// 新建时只确认同一标识的初始版本。列表不能证明草稿内容或发布状态。
export function createdRowVersion(
  rows: Record<string, unknown>[],
  key: string,
  id: string,
  submitted: Record<string, unknown>,
) {
  if (
    !id ||
    !key ||
    typeof submitted.name !== 'string' ||
    !submitted.name.trim()
  )
    return;
  const matches = rows.filter(
    (row) => row[key] != null && String(row[key]) === id,
  );
  const row = matches[0];
  if (matches.length !== 1 || !row || row.definitionVersion !== 1) return;
  for (const [field, value] of Object.entries(submitted)) {
    if (value == null || value === '') continue;
    if (!Object.hasOwn(row, field) || row[field] !== value) return;
  }
  return 1;
}
