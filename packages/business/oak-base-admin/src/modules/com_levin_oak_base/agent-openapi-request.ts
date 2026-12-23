import {
  AgentPlanError,
  assertDataAttrInput,
  getDataAttrPolicyEpoch,
  isDataAttrPolicyEnabled,
  loadDataAttrPolicy,
  pruneDataAttrOutput,
  requestClient,
  validatePolicy,
} from '@levin/admin-framework';
import { useAccessStore } from '@vben/runtime/stores';
import { useRbacAccess } from '@levin/admin-framework/framework-commons/rbac-access';
import {
  agentBusinessScope,
  agentGenericRequest,
} from './agent-business-common';
import {
  requestParts,
  resolve,
  type Operation,
  type Module,
  type Schema,
} from './agent-openapi-contract';

export function allowed(op: Operation) {
  return (
    !!useAccessStore().accessToken &&
    (!op.permission || useRbacAccess().hasPermission(op.permission))
  );
}
const sensitive =
  /password|passphrase|secret|credential|access.?key|auth.?key|api.?key|private.?key|token|signature|cookie|authorization|captcha|verify.?code|mfa|totp|otp|passwordHash|身份证|密码|密钥|密文|凭证|验证码/i;
// 只回传业务响应。忽略凭据、认证信息、二进制与显式只写字段，不把响应对象或异常原文交给模型。
export function project(
  value: unknown,
  raw: Schema,
  models: Module['models'],
  depth = 0,
): unknown {
  const schema = resolve(raw, models);
  if (
    depth > 12 ||
    schema.writeOnly ||
    ['password', 'byte', 'binary'].includes(schema.format || '')
  )
    return undefined;
  if (Array.isArray(value))
    return value.map((v) => project(v, schema.items ?? {}, models, depth + 1));
  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = Object.create(null);
    for (const [k, v] of Object.entries(value)) {
      if (
        sensitive.test(k) ||
        ['constructor', '__proto__', 'prototype'].includes(k)
      )
        continue;
      const field = schema.properties?.[k] ?? {};
      if (sensitive.test(field.description ?? '')) continue;
      result[k] = project(v, field, models, depth + 1);
    }
    return result;
  }
  if (
    typeof value === 'string' &&
    /-----BEGIN .*PRIVATE KEY-----|\bBearer\s+\S+|\bsk-[\w-]{15,}/i.test(value)
  )
    return '[已隐藏]';
  return value;
}
function scopeInput(
  value: unknown,
  schema: Schema | undefined,
  models: Module['models'],
) {
  if (Array.isArray(value))
    return value.map((v): unknown =>
      scopeInput(v, schema && resolve(schema, models).items, models),
    );
  if (!value || typeof value !== 'object') return value;
  const row = value as Record<string, unknown>;
  const scope = agentBusinessScope(row);
  const fields = schema && resolve(schema, models).properties;
  const data = { ...row };
  for (const [key, id] of Object.entries(scope))
    if (fields && Object.hasOwn(fields, key)) data[key] = id;
  if (
    scope.tenantId &&
    data.targetTenantId &&
    data.targetTenantId !== scope.tenantId
  )
    throw new AgentPlanError('目标租户与当前范围不一致');
  return agentGenericRequest(data);
}
export function prepare(
  op: Operation,
  models: Module['models'],
  args: Record<string, unknown>,
) {
  const parts = requestParts(op, args);
  const query = scopeInput(
    parts.query,
    {
      properties: Object.assign(
        {},
        ...op.params
          .filter((p) => p.in === 'query')
          .map(
            (p) =>
              resolve(p.schema, models).properties ?? { [p.name]: p.schema },
          ),
      ),
    },
    models,
  ) as Record<string, unknown>;
  const body = scopeInput(parts.body, op.body?.schema, models);
  return { ...parts, query, body };
}
export function receipt(
  op: Operation,
  args: Record<string, unknown>,
  data: unknown,
) {
  if (data === false) throw Error('业务接口未确认提交');
  const result =
    typeof data === 'object' && data ? (data as Record<string, unknown>) : {};
  const submitted = (args.body ?? args) as Record<string, unknown>;
  const id =
    result.id ??
    result.reportId ??
    submitted.id ??
    (op.risk === 'write' &&
    typeof data === 'string' &&
    /^[\w-]{1,100}$/.test(data)
      ? data
      : undefined);
  return (
    op.title +
    ' ' +
    op.summary +
    '，业务接口已返回成功。' +
    (id ? '标识 ' + String(id).slice(0, 100) + '。' : '') +
    '尚未独立核验业务状态，请用查询接口按标识或业务键读回核对，勿重复提交。'
  );
}
export async function invoke(
  op: Operation,
  models: Module['models'],
  parts: ReturnType<typeof prepare>,
  guard: () => Promise<void>,
  file?: File,
) {
  await guard();
  const { path, query, body } = parts;
  const epoch = getDataAttrPolicyEpoch();
  const policy = isDataAttrPolicyEnabled()
    ? await loadDataAttrPolicy(op.verb, path, op.body?.media)
    : undefined;
  if (policy) {
    validatePolicy(policy);
    if (Object.keys(query).length) assertDataAttrInput(policy, query);
    if (body !== undefined) assertDataAttrInput(policy, body);
  }
  let data = body;
  if (op.body?.media === 'multipart/form-data') {
    if (!file) throw new AgentPlanError('需要用户选择附件');
    const form = new FormData();
    form.append('file', file);
    for (const [key, value] of Object.entries(body ?? {})) {
      if (key === 'file' || value == null) continue;
      form.append(
        key,
        typeof value === 'object'
          ? new Blob([JSON.stringify(value)], { type: 'application/json' })
          : String(value),
      );
    }
    data = form;
  }
  const check = async () => {
    await guard();
    if (epoch !== getDataAttrPolicyEpoch() || !allowed(op))
      throw Error('权限已改变');
  };
  await check();
  const raw = await requestClient.request<unknown>(path, {
    baseURL: '',
    method: op.verb,
    params: query,
    data,
    responseReturn: 'data',
    __silentError: true,
    ...(op.body?.media && op.body.media !== 'multipart/form-data'
      ? { headers: { 'Content-Type': op.body.media } }
      : {}),
  });
  await check();
  const envelope = resolve(op.output, models);
  const output = envelope.properties?.data ?? op.output;
  const result = raw as Record<string, unknown> | undefined;
  const filtered = policy
    ? Array.isArray(result?.items)
      ? { ...result, items: pruneDataAttrOutput(policy, result.items) }
      : pruneDataAttrOutput(policy, raw)
    : raw;
  if (sensitive.test(op.path.split('/').at(-1) ?? ''))
    return { restricted: true };
  return project(filtered, output, models);
}
export function summarize(value: unknown) {
  const data = value as Record<string, unknown> | undefined;
  const items = Array.isArray(data?.items)
    ? data.items
    : Array.isArray(value)
      ? value
      : undefined;
  if (!items) return { count: value == null ? 0 : 1, data: value };
  const rows = [];
  let chars = 0;
  for (const item of items) {
    chars += JSON.stringify(item).length;
    if (chars > 10000) break;
    rows.push(item);
  }
  return {
    count: rows.length,
    data: {
      items: rows,
      total: data?.totals ?? data?.total,
      returned: items.length,
      truncated: rows.length < items.length,
    },
  };
}
