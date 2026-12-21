import type { CrudFieldConfig as Field } from '../../../shared/types';
import dayjs from 'dayjs';

// 可见不代表适合发给模型。未识别的文本仅提供字段结构。
const privateField =
  /password|pwd|secret|credential|token|api.?key|access.?key|private.?key|authorization|cookie|signature|certificat|encryptKey|authCode|securityCode|pinCode|session|contact|address|mobile|phone|email|idcard|bank|salt|captcha|密钥|口令|密码|令牌|凭据|证件|身份证|手机号|电话|邮箱|银行卡|签名|验证码|密文/i;
const unsafe = /^(?:__proto__|constructor|prototype)$/i;
export function publicField(f: Field) {
  return (
    /^[\w$-]{1,100}$/.test(f.key) &&
    !unsafe.test(f.key) &&
    !privateField.test(f.key + ' ' + f.label) &&
    f.type !== 'password'
  );
}
export function canInput(f: Field, query = false) {
  return (
    publicField(f) &&
    !f.readOnly &&
    !f.complexValue &&
    (query ||
      !/^(?:id|tenantId|roles?|roleIds?|permissions?|accessCodes?|superAdmin|creator|updater|version|workflowState|fsmState|dataScope|status|state|editable|admin|platform|orgIdList|tenantIdList|ownerId|creatorId|permissionIds|roleCode|roleList|grant|optimisticLock)$/i.test(
        f.key,
      )) &&
    ![
      'file',
      'image',
      'qrcode',
      'code',
      'css',
      'html',
      'cron',
      'tenant',
      'role-select',
    ].includes(f.type || '')
  );
}
export function summary(f: Field, value: unknown) {
  if (
    /id(s)?$/i.test(f.key) ||
    !publicField(f) ||
    value == null ||
    f.tableValue ||
    f.detailFormatter ||
    f.userOrgSummary
  )
    return;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number')
    return Number.isFinite(value) && Math.abs(value) < 1e10 ? value : undefined;
  if (
    typeof value !== 'string' ||
    value.length > 100 ||
    /[<>@]|\d{11}|Bearer |https?:|[A-Za-z\d_-]{32}/i.test(value)
  )
    return;
  if (
    /^(?:name|shortName|title|status|state|type|category|enable|price|amount|quantity|count|createTime|updateTime|createDate|updateDate)$/i.test(
      f.key,
    ) ||
    ['date', 'time', 'datetime', 'number'].includes(f.type || '')
  )
    return value;
}
export function parseValues(args: Record<string, unknown>) {
  let data: unknown = {};
  if (args.values !== undefined) {
    try {
      data = JSON.parse(String(args.values));
    } catch {
      throw new Error('请使用字段键值 JSON 对象');
    }
  }
  if (
    !data ||
    Array.isArray(data) ||
    typeof data !== 'object' ||
    Object.keys(data).length > 24
  )
    throw new Error('一次最多填写24个字段');
  const entries = new Map(Object.entries(data));
  for (const key of ['name', 'shortName'])
    if (args[key] !== undefined) entries.set(key, args[key]);
  return entries;
}
function dateValue(type: string, raw: unknown, end: boolean) {
  const value = String(raw);
  const format =
    type === 'date'
      ? 'YYYY-MM-DD'
      : type === 'time'
        ? 'HH:mm:ss'
        : 'YYYY-MM-DDTHH:mm:ss';
  if (type === 'time') {
    if (!/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value))
      throw new Error('时间格式应为 HH:mm:ss');
    return value;
  }
  const today = dayjs().startOf('day');
  let date = today;
  if (value === '昨天') date = today.subtract(1, 'day');
  else if (value === '上个月' || value === '上月')
    date = today.subtract(1, 'month')[end ? 'endOf' : 'startOf']('month');
  else if (value === '上周')
    date = today.subtract(((today.day() + 6) % 7) + (end ? 1 : 7), 'day');
  else if (value !== '今天') {
    const text = value.replace(' ', 'T');
    date = dayjs(text);
    if (
      !date.isValid() ||
      ![date.format('YYYY-MM-DD'), date.format(format)].includes(text)
    )
      throw new Error('日期或时间超出范围');
    if (text.includes('T')) return text;
  }
  return (end ? date.endOf('day') : date.startOf('day')).format(format);
}
export function rangeValue(type: string, value: unknown) {
  if (value === null) return [];
  const pair = Array.isArray(value) ? value : [value, value];
  if (pair.length !== 2) throw new Error('请提供起止时间');
  const result = pair.map((v, i) => dateValue(type, v, i === 1));
  if (result[0]! > result[1]!) throw new Error('开始时间不能晚于结束时间');
  return result;
}
interface Option {
  label: unknown;
  value: unknown;
  disabled?: boolean;
  children?: Option[];
}
function resolveOption(options: Option[], input: unknown) {
  const matches = options.filter(
    (o) => !o.disabled && typeof o.label === 'string' && o.label === input,
  );
  if (matches.length !== 1)
    throw new Error('未找到唯一可用选项，请核对名称或手动选择');
  return matches[0]!;
}
export function convert(
  f: Field,
  raw: unknown,
  options: Option[] = [],
  multiple = false,
  query = false,
): unknown {
  if (!canInput(f, query)) throw new Error('该字段不支持页面辅助');
  if (raw === null) return undefined;
  if (f.type === 'area-cascader') {
    const names = Array.isArray(raw) ? raw : String(raw).split('/');
    if (!names.length || names.length > 6) throw new Error('请明确区域层级');
    return names.map((name) => {
      const node = resolveOption(options, name);
      options = node.children || [];
      return node.value;
    });
  }
  if (multiple || f.type === 'tags' || f.type === 'string-array') {
    if (!Array.isArray(raw) || raw.length > 20)
      throw new Error('请提供最多20个选项');
    return raw.map((v) =>
      convert(
        { ...f, type: f.type === 'select' ? 'select' : 'text' },
        v,
        options,
        false,
        query,
      ),
    );
  }
  if (!['boolean', 'string', 'number'].includes(typeof raw))
    throw new Error('字段值类型不支持');
  if (f.type === 'select' || options.length || f.loadOptions || f.options) {
    return resolveOption(options, raw).value;
  }
  if (f.type === 'switch' || f.valueType === 'boolean') {
    if ([true, '是', '启用', '开启', 'true'].includes(raw as string))
      return true;
    if ([false, '否', '停用', '禁用', '关闭', 'false'].includes(raw as string))
      return false;
    throw new Error('请明确开关状态');
  }
  if (f.type === 'number' || f.valueType === 'number') {
    const text = String(raw);
    if (
      !/^-?\d+(?:\.\d+)?$/.test(text) ||
      Math.abs(Number(raw)) > Number.MAX_SAFE_INTEGER ||
      Number(text).toString() !==
        text.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')
    )
      throw new Error('数值格式错误或精度不足');
    return Number(text);
  }
  if (f.type === 'date' || f.type === 'datetime' || f.type === 'time')
    return dateValue(f.type, raw, false);
  if (
    typeof raw !== 'string' ||
    raw.length > Math.min(1000, f.maxLength ?? 1000)
  )
    throw new Error('文本类型或长度不符合要求');
  return raw;
}

// 只使用已解析的普通属性。带表达式、引用、嵌套或敏感配置的部分交还原编辑器。
export function schemaFields(schema: any): Field[] {
  if (
    !schema ||
    schema.oneOf ||
    schema.allOf ||
    schema.anyOf ||
    schema.if ||
    schema.$ref ||
    schema.readOnly ||
    !schema.properties
  )
    return [];
  return Object.entries<any>(schema.properties).flatMap(([key, item]) => {
    if (
      !item ||
      item.readOnly ||
      item.writeOnly ||
      item.hidden ||
      item.format ||
      item.$ref ||
      item.const !== undefined ||
      item.oneOf ||
      item.anyOf ||
      item.allOf ||
      item['x-hidden'] ||
      !['string', 'boolean', 'number', 'integer'].includes(item.type)
    )
      return [];
    const f: Field = {
      key,
      label: typeof item.title === 'string' ? item.title : key,
      required: schema.required?.includes(key),
      type: item.enum
        ? 'select'
        : item.type === 'boolean'
          ? 'switch'
          : item.type === 'string'
            ? 'text'
            : 'number',
      maxLength: item.maxLength,
      options: Array.isArray(item.enum)
        ? item.enum.map((v: unknown) => ({ label: String(v), value: v }))
        : undefined,
    };
    return canInput(f) ? [f] : [];
  });
}
export function mergeSchema(schema: any, previous: unknown, raw: unknown) {
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    Object.keys(raw).length > 16
  )
    throw new Error('请提供普通配置项');
  const old =
    typeof previous === 'string' && previous
      ? JSON.parse(previous)
      : previous || {};
  if (!old || typeof old !== 'object' || Array.isArray(old))
    throw new Error('请手动编辑复杂配置');
  const result = { ...old };
  for (const [key, value] of Object.entries(raw)) {
    const field = schemaFields(schema).find((f) => f.key === key);
    if (!field) throw new Error('配置字段不可填写');
    const v = convert(field, value, field.options);
    const rule = schema.properties[key];
    if (
      v === undefined ||
      rule.pattern ||
      (rule.type === 'integer' && !Number.isSafeInteger(v)) ||
      (typeof v === 'number' && (v < rule.minimum || v > rule.maximum)) ||
      (typeof v === 'string' && v.length < rule.minLength)
    )
      throw new Error('请按配置约束填写');
    result[key] = v;
  }
  return typeof previous === 'object' && previous !== null
    ? result
    : JSON.stringify(result);
}
