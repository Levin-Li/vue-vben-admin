/** 同一标签页内保留未完成的申请；仅保存摘要和系统签发的标识。 */
const STORAGE_KEY = 'oak.econtract.pending-applications.v1';

function pending(): Record<string, string> {
  const value = sessionStorage.getItem(STORAGE_KEY);
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      throw new Error('invalid application storage');
    return parsed as Record<string, string>;
  } catch {
    throw new Error('未完成的合同申请资料异常，请联系管理员核对');
  }
}

export async function applicationToken(
  payload: Record<string, any>,
  identity: Record<string, unknown>,
  issue: (request: any) => Promise<string>,
): Promise<string> {
  if (typeof identity.id !== 'string' || !identity.id.trim()) {
    throw new Error('无法确认当前用户，请刷新后重试');
  }
  const templateValues = Object.fromEntries(
    Object.entries(payload.templateValues ?? {}).toSorted(([a], [b]) =>
      a.localeCompare(b),
    ),
  );
  const text = JSON.stringify({ identity, ...payload, templateValues });
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  );
  const key = Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const values = pending();
  let token = values[key];
  if (token !== undefined && (typeof token !== 'string' || !token)) {
    throw new Error('未完成的合同申请资料异常，请联系管理员核对');
  }
  if (!token) {
    if (Object.keys(values).length >= 20)
      throw new Error('未完成的合同申请过多，请先核对已有申请');
    token = await issue(payload);
    if (!token || token.length > 128)
      throw new Error('无法准备合同申请，请稍后重试');
    values[key] = token;
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(values));
  }
  return token;
}

export function clearCompletedApplication(token: string): void {
  const values = pending();
  for (const [key, value] of Object.entries(values)) {
    if (value === token) Reflect.deleteProperty(values, key);
  }
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(values));
}
