import { fetchDictOptions, fetchEnumOptions } from '@levin/admin-framework';
import { OAK_BASE_API_MODULE } from './api/_module';
import contracts from './api/agent-resource-contracts.json';
import { projectAgentRecord } from './agent-business-common';

type Primitive =
  | 'number'
  | 'boolean'
  | 'string'
  | 'datetime'
  | 'date'
  | { options: string[] };
type Choice = {
  kind: 'enum' | 'dict';
  ref: string;
  numeric: boolean;
  multiple: boolean;
};
type Kind = Primitive | { array: Primitive } | Choice;
export interface ReadContract {
  action: string;
  inputs: Record<string, Kind>;
  required: string[];
  outputs: string[];
}
interface Resource {
  dependencies: [string, string][];
  controller: string;
  base: string;
  title: string;
  labels: Record<string, string>;
  ops: Record<string, ReadContract>;
}
const resources = contracts as unknown as Record<string, Resource>;
export function resourceOf(owner: string) {
  if (Object.hasOwn(resources, owner)) return resources[owner];
}
export function readOf(owner: string, method: string) {
  const resource = resourceOf(owner);
  if (resource && Object.hasOwn(resource.ops, method))
    return resource.ops[method];
}

function scalar(type: Primitive, value: unknown): boolean {
  if (typeof type === 'object')
    return typeof value === 'string' && type.options.includes(value);
  if (type === 'boolean') return typeof value === 'boolean';
  if (type === 'number') return Number.isSafeInteger(value);
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > 128 ||
    /[\u0000-\u001f]/.test(value)
  )
    return false;
  if (type === 'string') return true;
  const shape =
    type === 'date'
      ? /^\d{4}-\d{2}-\d{2}$/
      : /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/;
  if (!shape.test(value)) return false;
  const date = value.replace(' ', 'T');
  const parsed = new Date(date + (type === 'date' ? 'T00:00:00' : '') + 'Z');
  return Number.isFinite(+parsed) && parsed.toISOString().startsWith(date);
}
export function checkResourceQuery(
  contract: ReadContract,
  method: string,
  data: Record<string, unknown>,
) {
  const query = { ...data };
  if (method === 'list') {
    if (!Object.hasOwn(query, 'pageIndex')) query.pageIndex = 1;
    if (!Object.hasOwn(query, 'pageSize')) query.pageSize = 10;
  }
  for (const key of contract.required)
    if (!Object.hasOwn(query, key)) throw new Error('缺少查询参数 ' + key);
  for (const [key, value] of Object.entries(query)) {
    const type = contract.inputs[key];
    if (!Object.hasOwn(contract.inputs, key) || !type)
      throw new Error('参数不在当前业务查询范围内');
    if (typeof type === 'object' && 'kind' in type) {
      const labels = type.multiple ? value : [value];
      if (
        !Array.isArray(labels) ||
        !labels.length ||
        labels.length > 20 ||
        !labels.every(
          (v) => typeof v === 'string' && v.length <= 80 && v.trim(),
        )
      )
        throw new Error('请按页面选项名称填写');
    } else if (typeof type === 'object' && 'array' in type) {
      if (
        !Array.isArray(value) ||
        !value.length ||
        value.length > 20 ||
        !value.every((v) => scalar(type.array, v))
      )
        throw new Error('选项不在授权目录内');
    } else if (!scalar(type, value))
      throw new Error('查询参数格式不正确：' + key);
    if (key === 'id' && !/^[-.\w]+$/.test(String(value)))
      throw new Error('标识无效');
    if (
      (key === 'pageSize' || key === 'pageIndex') &&
      (Number(value) < 1 || Number(value) > (key === 'pageSize' ? 20 : 1000))
    )
      throw new Error('查询分页超出范围');
  }
  if (
    query.gteCreateTime &&
    query.lteCreateTime &&
    String(query.gteCreateTime).replace(' ', 'T') >
      String(query.lteCreateTime).replace(' ', 'T')
  )
    throw new Error('查询开始时间晚于结束时间');
  return query;
}
// 只在用户实际筛选时，按页面编译出的固定选项来源加载。拒绝模糊、同名和失效选项。
export async function resolveQueryOptions(
  contract: ReadContract,
  data: Record<string, unknown>,
) {
  const result = { ...data };
  for (const [key, raw] of Object.entries(data)) {
    const def = contract.inputs[key];
    if (!def || typeof def !== 'object' || !('kind' in def)) continue;
    const options = await (
      def.kind === 'enum' ? fetchEnumOptions : fetchDictOptions
    )(def.ref, OAK_BASE_API_MODULE);
    const labels = def.multiple ? (raw as string[]) : [raw];
    const values = labels.map((label) => {
      const matches = options.filter((o) => o.label === label && !o.disabled);
      if (matches.length !== 1) throw new Error('选项不存在、已禁用或存在重名');
      const v = matches[0]!.value;
      if (typeof v !== 'string' && typeof v !== 'number')
        throw new Error('选项值无效');
      if (
        def.numeric &&
        (!/^-?\d+$/.test(String(v)) || !Number.isSafeInteger(Number(v)))
      )
        throw new Error('选项数值无效');
      return def.numeric ? Number(v) : v;
    });
    result[key] = def.multiple ? values : values[0];
  }
  return result;
}
export function publicParams(contract: ReadContract) {
  return Object.fromEntries(
    Object.entries(contract.inputs).map(([k, v]) => [
      k,
      typeof v === 'object' && 'kind' in v
        ? v.multiple
          ? '选项中文名称数组'
          : '选项中文名称'
        : v,
    ]),
  );
}
// 老服务和编译发现的服务均只返回原统计接口的整数总量。
export function statResult(value: unknown, source: string) {
  const total = value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>).totals
    : undefined;
  if (typeof total !== 'number' || !Number.isSafeInteger(total) || total < 0)
    throw new Error('统计未返回有效总数，请使用列表核对');
  return { count: 1, source, data: { total } };
}

export function resourceResult(
  contract: ReadContract,
  method: string,
  value: unknown,
  title: string,
) {
  const source = title + ' · ' + contract.action;
  if (value == null || typeof value !== 'object' || Array.isArray(value))
    throw new Error('查询未返回可核对的结果');
  if (method === 'stat') return statResult(value, source);
  const raw = value as Record<string, unknown>;
  const total =
    Number.isSafeInteger(raw.totals) && Number(raw.totals) >= 0
      ? Number(raw.totals)
      : undefined;
  if (method === 'overview') {
    const data: Record<string, number | boolean> = {};
    for (const key of contract.outputs) {
      const v = raw[key];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0)
        throw new Error('性能指标缺失');
      data[key] = v;
    }
    if (typeof raw.collectionIncomplete === 'boolean')
      data.collectionIncomplete = raw.collectionIncomplete;
    return {
      count: 1,
      data,
      source,
      ...(data.collectionIncomplete || data.totalVisitCount === 0
        ? { note: '概览指标可能未采集或不完整，不能将零值等同于零访问。' }
        : {}),
    };
  }
  if (method === 'retrieve') {
    if (!contract.outputs.length) throw new Error('详情无可提供的摘要字段');
    return {
      count: 1,
      data: projectAgentRecord(raw, contract.outputs),
      source,
    };
  }
  if (!Array.isArray(raw.items)) throw new Error('列表格式不正确');
  const items = raw.items
    .slice(0, 20)
    .map((row) => projectAgentRecord(row, contract.outputs));
  return {
    count: items.length,
    source,
    data: {
      total,
      items: contract.outputs.length ? items : [],
      returned: items.length,
    },
  };
}
