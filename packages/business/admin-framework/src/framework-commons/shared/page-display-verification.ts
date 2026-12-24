import { stringifyCrudDisplaySnapshot } from './crud-form-elements';

// 回读目标必须与本次保存ID及作用范围一致，不能拿当前账号命中的另一条设置作证。
export function verifySavedPageDisplay(
  expected: {
    id: string;
    code: string;
    config: unknown;
    scope: Record<string, unknown>;
  },
  record: Record<string, any> | null | undefined,
) {
  if (
    !record ||
    String(record.id) !== expected.id ||
    record.code !== expected.code
  )
    return false;
  for (const key of [
    'tenantId',
    'domain',
    'userType',
    'userCategory',
    'orgType',
    'orgCategory',
  ]) {
    if ((record[key] || null) !== (expected.scope[key] || null)) return false;
  }
  const clean = (value: any): any => {
    if (Array.isArray(value)) return value.map(clean);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== '@type')
        .map(([key, child]) => [key, clean(child)]),
    );
  };
  return (
    stringifyCrudDisplaySnapshot(clean(expected.config)) ===
    stringifyCrudDisplaySnapshot(clean(record.valueContent?.pageDisplay))
  );
}
