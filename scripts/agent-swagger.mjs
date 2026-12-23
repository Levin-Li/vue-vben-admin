import { createHash } from 'node:crypto';
// 枚举所有路径和 HTTP 操作，引用仅在当前文档内解析。
const record = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('需要对象');
  return value;
};
const own = (obj, k) => (Object.hasOwn(obj, k) ? obj[k] : undefined);

export function parseOpenApi(text) {
  let doc = JSON.parse(text);
  // 本项目 Spring 应用会将 OpenAPI 的字节数组序列化成一层 JSON Base64。
  if (typeof doc === 'string') {
    const bytes = Uint8Array.from(atob(doc), (c) => c.charCodeAt(0));
    doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  }
  if (!/^3\.[01]\./.test(doc?.openapi)) throw Error('不支持的 OpenAPI 版本');
  record(doc.paths);
  return doc;
}

const verbs = new Set([
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'head',
  'options',
  'trace',
]);
const prefix = '/com.levin.oak.base/V1/api/';
function resolve(doc, node, group) {
  const seen = new Set();
  while (node?.$ref) {
    const ref = node.$ref;
    const base = '#/components/' + group + '/';
    if (typeof ref !== 'string' || !ref.startsWith(base) || seen.has(ref))
      throw Error('未解析的引用');
    seen.add(ref);
    node = own(doc.components?.[group] ?? {}, ref.slice(base.length));
  }
  return record(node);
}
const clean = (v) =>
  typeof v === 'string'
    ? v
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/https?:\/\/\S+/g, '')
        .slice(0, 90)
    : '';
// 只复制契约关键字，不保留 servers、鉴权、默认值、示例、扩展或源码。
function schema(raw) {
  const node = record(raw);
  if (node.$ref) {
    if (!/^#\/components\/schemas\/[\w.-]+$/.test(node.$ref))
      throw Error('非本地模型引用');
    return { $ref: node.$ref.split('/').at(-1) };
  }
  const out = {};
  for (const k of [
    'type',
    'required',
    'enum',
    'minimum',
    'maximum',
    'minLength',
    'maxLength',
    'minItems',
    'maxItems',
    'format',
    'readOnly',
    'writeOnly',
    'nullable',
    'uniqueItems',
    'multipleOf',
    'exclusiveMinimum',
    'exclusiveMaximum',
  ]) {
    if (Object.hasOwn(node, k)) out[k] = node[k];
  }
  if (node.description || node.title)
    out.description = clean(node.title || node.description);
  if (node.properties)
    out.properties = Object.fromEntries(
      Object.entries(node.properties).map(([k, v]) => [k, schema(v)]),
    );
  if (node.items) out.items = schema(node.items);
  for (const key of ['oneOf', 'anyOf', 'allOf'])
    if (node[key]) out[key] = node[key].map(schema);
  if (node.additionalProperties !== undefined)
    out.additionalProperties =
      typeof node.additionalProperties === 'boolean'
        ? node.additionalProperties
        : schema(node.additionalProperties);
  return out;
}
function response(doc, operation) {
  const responses = operation.responses ?? {};
  const key = Object.keys(responses).find((k) => /^2/.test(k)) ?? 'default';
  if (!responses[key]) return {};
  const content = resolve(doc, responses[key], 'responses').content ?? {};
  const media =
    content['application/json'] ?? content['*/*'] ?? Object.values(content)[0];
  return media?.schema ? schema(media.schema) : {};
}
export function snapshotOf(doc) {
  const operations = [],
    models = Object.create(null);
  for (const [path, raw] of Object.entries(doc.paths)) {
    const item = resolve(doc, raw, 'pathItems');
    for (const [verb, op] of Object.entries(item)) {
      if (!verbs.has(verb)) continue;
      const row = {
        path,
        verb: verb.toUpperCase(),
        title: clean(op.tags?.[0]),
        summary: clean(op.summary || op.operationId),
      };
      try {
        if (
          !/^\/(?!\/)[\w./{}-]+$/.test(path) ||
          /(^|\/)\.{1,2}(\/|$)/.test(path)
        )
          throw Error(
            path.includes('*')
              ? '通配路由缺少具体路径与参数契约'
              : '非固定应用路径',
          );
        if (verb === 'trace') throw Error('浏览器禁止 TRACE');
        const params = new Map();
        for (const p of [
          ...(item.parameters ?? []),
          ...(op.parameters ?? []),
        ]) {
          const param = resolve(doc, p, 'parameters');
          if (param.in === 'header' && param.name === 'X-Oak-Org-Id-List')
            continue;
          if (!['query', 'path'].includes(param.in)) {
            if (param.required) throw Error('需要业务签名或非会话请求头');
            continue;
          }
          params.set(param.in + ':' + param.name, {
            in: param.in,
            name: param.name,
            required: !!param.required,
            schema: schema(param.schema),
          });
        }
        row.params = [...params.values()];
        if (op.requestBody) {
          const body = resolve(doc, op.requestBody, 'requestBodies');
          const media = [
            'application/json',
            'application/x-www-form-urlencoded',
            'multipart/form-data',
            'text/plain',
          ].find((k) => body.content?.[k]);
          if (!media) throw Error('请求体媒体类型未支持');
          row.body = {
            media,
            required: !!body.required,
            schema: schema(body.content[media].schema),
          };
        }
        row.output = response(doc, op);
      } catch (e) {
        row.reason = e.message;
      }
      operations.push(row);
    }
  }
  for (const [name, model] of Object.entries(doc.components?.schemas ?? {})) {
    try {
      models[name] = schema(model);
    } catch {
      models[name] = null;
    }
  }
  return { openapi: doc.openapi, operations, models };
}
function collect(models, root, used) {
  if (!root || typeof root !== 'object') return;
  if (typeof root.$ref === 'string') {
    const key = root.$ref;
    if (used.has(key)) return;
    const target = own(models, key);
    if (!target) throw Error('模型引用不可用');
    used.set(key, target);
    collect(models, target, used);
  } else for (const v of Object.values(root)) collect(models, v, used);
}
const digest = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);
// 风险只决定是否需要 SDK 审批，不影响生成。未知写操作按需审批。
export function classify({ verb, path, summary, title }) {
  const action = path.split('/').at(-1) + ' ' + summary;
  const context = path + ' ' + title + ' ' + summary;
  const sensitive =
    /删除|清空|移除|销毁|批量|重置|作废|归档|撤销|关闭|启用|禁用|解锁|冻结|解绑|导出|下载|上传|发送|推送|测试连接|执行|启动|发起|上线|下线|发布|审批|审核|签署|重试|清除|同步|开通|签发|吊销|支付|转账|退款|调整余额|充值|提现|密钥|凭据|密码|验证码|导入|复制|恢复|delete|remove|clearCache|evict|batch|export|download|upload|send|reset|logout|copy|codeGen|publish|deploy|cancel|revoke|execute|authorize|exchange|issue|webhook|callback|mfa|token|secret|signIn|password|verifyCode/i;
  if (
    verb === 'DELETE' ||
    sensitive.test(action) ||
    /\/oauth\/|OnlineCodeGen|checkConnectivity|refreshPlatformService|acquire|apply|trigger|execute|dispatch|activate|发放|重发|清理|绑定|发起|调用外部|开票|付款|回调|启停|分配|变更状态|验证码|生成代码|注销|解密|授权码|敏感信息/i.test(
      path + ' ' + summary,
    )
  )
    return 'approval';
  if (
    ['GET', 'HEAD', 'OPTIONS'].includes(verb) ||
    (verb === 'POST' && /^(查询|获取|查看|统计|搜索|预览|读取)/.test(summary))
  )
    return 'read';
  if (
    /支付|通道|流量控制|动态接口|菜单|客户端应用|邮件|收件箱|文件|邀请|数据模型|缓存|安全|审计|财务|rbac|role|permission|acl|grant|auth|ownership|user|tenant|org|group|account|finance|payment|payOrder|invoice|contract|fund|settle|cert|ssl|plugin|workflow|script|code|task|config|setting|domain|机器人|权限|授权|资金|账户|财务|订单|发票|合同|凭证|证书|通知|审批|工作流|脚本|任务|配置|域名|租户|组织|用户|角色|数据源|安全|登录/i.test(
      context,
    )
  )
    return 'approval';
  return /^(新增|新建|修改|编辑|更新|保存|创建)|^(create|save|update|edit) /i.test(
    summary,
  ) || /^(create|save|update|edit) /i.test(action)
    ? 'write'
    : 'approval';
}
export function compileSwagger({
  document,
  snapshot,
  permissions = new Map(),
}) {
  const source = document ? snapshotOf(document) : snapshot;
  if (!source?.operations?.length) throw Error('需要全量 OpenAPI 输入');
  const groups = new Map(),
    seen = new Set(),
    rows = [];
  for (const entry of source.operations) {
    const { verb, path, summary, title } = entry;
    const key = verb + ' ' + path;
    if (seen.has(key)) throw Error('重复操作 ' + key);
    seen.add(key);
    const rel = path.startsWith(prefix)
      ? path.slice(prefix.length)
      : path.slice(1);
    const resource = rel.split('/')[0],
      owner = resource.replace(/[^a-zA-Z0-9]/g, '_') + 'Service';
    const group = owner;
    const permission = permissions.get(key);
    const row = {
      verb,
      path,
      title,
      summary,
      permission: permission || '服务端鉴权',
    };
    rows.push(row);
    if (entry.reason) {
      row.reason = entry.reason;
      continue;
    }
    const used = new Map();
    try {
      collect(source.models, entry, used);
    } catch (e) {
      row.reason = e.message;
      continue;
    }
    if (!groups.has(group))
      groups.set(group, { owner, items: [], models: new Map() });
    const bucket = groups.get(group);
    const suffix =
      rel
        .split('/')
        .slice(1)
        .join('_')
        .replace(/[^a-zA-Z0-9_]/g, '') || verb;
    const id = (owner + '_' + suffix).slice(0, 42) + '_' + digest(key);
    const risk = classify(entry);
    Object.assign(row, { id, risk });
    bucket.items.push({ ...entry, id, risk, permission });
    for (const [k, v] of used) bucket.models.set(k, v);
  }
  const chunks = new Map(),
    index = [];
  for (const [group, { owner, items, models }] of groups) {
    chunks.set(group, { items, models: Object.fromEntries(models) });
    index.push({
      owner,
      titles: [...new Set(items.map((i) => i.title))],
      methods: items.map((i) => [i.path.split('/').at(-1), i.summary]),
    });
  }
  const generated = rows.filter((r) => r.id);
  if (new Set(generated.map((r) => r.id)).size !== generated.length)
    throw Error('工具重名');
  const report = {
    paths: new Set(rows.map((r) => r.path)).size,
    total: rows.length,
    generated: generated.length,
    missing: rows.length - generated.length,
    modules: chunks.size,
    localPermissions: generated.filter((r) => r.permission !== '服务端鉴权')
      .length,
    rows,
  };
  return { index, chunks, snapshot: source, report };
}
