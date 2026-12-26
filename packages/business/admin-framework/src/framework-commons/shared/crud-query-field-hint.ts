/** 判断查询字段是否真有内容；查询标题提示只在有值时出现。 */
export function hasCrudQueryContent(value: unknown): boolean {
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.some(hasCrudQueryContent);
  if (value === undefined || value === null) return false;
  if (typeof value === 'number') return !Number.isNaN(value);
  if (typeof value === 'boolean') return true;
  if (value instanceof Date) return !Number.isNaN(value.getTime());
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).some(
      hasCrudQueryContent,
    );
  }
  return true;
}

/** 只有标题不可见且字段已有内容时，才把原标题作为悬停提示。 */
export function crudQueryFieldHoverTitle(
  title: string | undefined,
  titleVisible: boolean,
  value: unknown,
) {
  if (titleVisible) return undefined;
  const label = title?.trim();
  if (!label || !hasCrudQueryContent(value)) return undefined;
  return label;
}
