import type { AgentSkill } from '@levin/admin-framework';
import type { DataModelField } from './api/data-model-service';
import { agentExactKeys, agentId } from '@levin/admin-framework';
import { useUserStore } from '@vben/runtime/stores';
import { Input, Modal } from 'ant-design-vue';
import { h } from 'vue';
import {
  agentBusinessScope,
  agentGenericRequest,
  agentPermission,
  agentReadSkills,
  agentServiceBindings,
  projectAgentRecord,
} from './agent-business-common';
import { tenantService as tenant } from './api/tenant-service';
import { tenantSiteService as site } from './api/tenant-site-service';
import {
  type DomainVendor,
  domainService as domain,
} from './api/domain-service';
import { domainSslCertService as cert } from './api/domain-ssl-cert-service';
import { trafficControlRuleService as traffic } from './api/traffic-control-rule-service';
import { urlExAclService as acl } from './api/url-ex-acl-service';
import { dataModelService as models } from './api/data-model-service';

type Args = Record<string, any>;
type Props = AgentSkill['inputSchema']['properties'];
type Plan = {
  summary: unknown;
  fingerprint?: string;
  commit: (check: () => void) => Promise<unknown>;
};
const str = (maxLength = 128, choices?: string[]) => ({
  type: 'string' as const,
  minLength: 1,
  maxLength,
  ...(choices ? { enum: choices } : {}),
});
const num = (maximum: number, minimum = 1) => ({
  type: 'integer' as const,
  minimum,
  maximum,
});
const flag = { type: 'boolean' as const };
const scope = { tenantId: str(), orgId: str() };
const dnsFields = ['id', 'host', 'recordType', 'ttl', 'priority', 'value'];
const siteFields = [
  'id',
  'name',
  'domain',
  'tenantId',
  'orgId',
  'enable',
  'optimisticLock',
];
const inFlight = new Set<string>();
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

function skill(
  id: string,
  title: string,
  service: object,
  methods: string[],
  properties: Props,
  required: string[],
  description: string,
  load: (a: Args) => Promise<any>,
  write = true,
): AgentSkill {
  const available = () => methods.every((m) => agentPermission(service, m));
  const base = {
    id: 'com.levin.oak.base.configure.' + id,
    permission: title,
    available,
    sourceBindings: agentServiceBindings(service, ...methods),
    inputSchema: { properties, required },
    description: title + '。' + description,
    maxRecords: 20,
  };
  function guard(a: Args) {
    agentExactKeys(a, Object.keys(properties));
    for (const value of Object.values(a)) {
      if (
        typeof value === 'string' &&
        (!value.trim() || /[\u0000-\u001F\u007F]/.test(value))
      )
        throw new Error('配置参数不能为空或包含控制字符');
    }
    const identity = () =>
      JSON.stringify([
        useUserStore().userInfo?.id,
        useUserStore().userInfo?.tenantId,
        agentBusinessScope({}),
        agentBusinessScope(a),
      ]);
    const before = identity();
    return () => {
      if (!available() || identity() !== before)
        throw new Error('权限或当前用户范围已变化，请重新选择');
    };
  }
  if (!write)
    return {
      ...base,
      risk: 'read',
      async execute(a) {
        const check = guard(a);
        check();
        const data = await load(a);
        check();
        return {
          source: title,
          count: Array.isArray(data) ? data.length : 1,
          data,
        };
      },
    };
  return {
    ...base,
    risk: 'confirm',
    taskWrite: (args) =>
      [
        'site.create',
        'site.update',
        'tenant.update',
        'model',
        'modelUpdate',
        'field',
      ].includes(id) && args.enable === undefined,
    writeIntent: [
      '配置',
      '设置',
      '创建',
      '新建',
      '新增',
      '添加',
      '修改',
      '更新',
      '申请',
      '注册',
      '绑定',
      '限制',
      '启用',
      '停用',
      '建立',
      '开通',
      '部署',
      '建站',
      '调整',
      '续签',
      '添加解析',
      '禁止',
      '允许',
    ],
    async preview(args) {
      const a = { ...args };
      const check = guard(a);
      check();
      const plan: Plan = await load(a);
      check();
      const key = JSON.stringify([id, plan.summary]);
      let used = false;
      const recheck = async () => {
        check();
        const current: Plan = await load(a);
        check();
        return (
          same(plan.summary, current.summary) &&
          plan.fingerprint === current.fingerprint
        );
      };
      return {
        source: title,
        description:
          title + '，请确认目标及变更 ' + JSON.stringify(plan.summary),
        recheck,
        async execute() {
          if (used || inFlight.has(key))
            throw new Error('操作已提交，请查询状态');
          used = true;
          inFlight.add(key);
          try {
            if (!(await recheck()))
              throw new Error('目标或报价已变化，请重新确认');
            check();
            const result = await plan.commit(check).catch(() => {
              throw new Error(
                title + '未取得确定结果，请先查询现状，勿重复提交',
              );
            });
            check();
            return (
              title +
              '结果 ' +
              JSON.stringify(result) +
              '。仅按已返回标识继续，处理中先查状态。'
            );
          } finally {
            inFlight.delete(key);
          }
        },
      };
    },
  };
}

// 口令不经过技能参数、模型、历史记录或确认摘要。
function password() {
  return new Promise<string>((resolve, reject) => {
    let value = '';
    Modal.confirm({
      title: '设置新租户管理员初始口令',
      content: () =>
        h(Input.Password, {
          autocomplete: 'new-password',
          maxlength: 128,
          placeholder: '6 至 128 位，含大小写字母和数字',
          'onUpdate:value': (v: string) => {
            value = v;
          },
        }),
      onOk() {
        if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{6,128}$/.test(value))
          return Promise.reject(new Error('口令格式错误'));
        resolve(value);
        value = '';
      },
      onCancel() {
        value = '';
        reject(new Error('已取消租户创建'));
      },
    });
  });
}

const policies = {
  urlPathList: str(256),
  ipList: str(256),
  ipExcludeList: str(256),
  domainList: str(256),
  methodList: str(100),
};
const resources: Array<{
  id: string;
  title: string;
  service: typeof site | typeof tenant | typeof traffic | typeof acl;
  props: Props;
}> = [
  {
    id: 'tenant',
    title: '租户',
    service: tenant,
    props: {
      name: str(32),
      sysName: str(64),
      languageCode: str(16),
      currencyCode: str(12),
    },
  },
  {
    id: 'site',
    title: '租户站点',
    service: site,
    props: {
      ...scope,
      name: str(32),
      domain: str(253),
      brandId: str(),
      type: str(32),
    },
  },
  {
    id: 'acl',
    title: '访问控制',
    service: acl,
    props: {
      ...scope,
      name: str(32),
      ...policies,
      interceptType: str(24, ['AccessDenied', 'RequireAuth']),
    },
  },
  {
    id: 'traffic',
    title: '流控规则',
    service: traffic,
    props: {
      ...scope,
      name: str(32),
      ...policies,
      limitDimensionList: str(16, ['Ip', 'Rule']),
      limitCount: num(1000000),
      windowSeconds: num(86400),
      rejectStatus: num(599, 400),
    },
  },
];
function hostName(value: string) {
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(value))
    throw new Error('请提供完整域名');
  return value.toLowerCase();
}
function resourceSkills({
  id,
  title,
  service,
  props,
}: (typeof resources)[number]) {
  const fields = ['id', 'enable', 'optimisticLock', ...Object.keys(props)];
  const rules = service === acl || service === traffic;
  const result = rules
    ? agentReadSkills({
        resource: id,
        title,
        service,
        fields,
        filters: { name: { kind: 'text' } },
      })
    : [];
  for (const create of [true, false]) {
    const action = create ? 'create' : 'update';
    const required = create
      ? [
          'name',
          ...(service === site
            ? ['domain']
            : service === traffic
              ? ['limitCount', 'windowSeconds', 'limitDimensionList']
              : service === acl
                ? ['interceptType']
                : []),
        ]
      : ['id'];
    result.push(
      skill(
        id + '.' + action,
        (create ? '创建' : '修改') + title,
        service,
        create ? [action, 'list', 'retrieve'] : [action, 'retrieve'],
        { ...props, enable: flag, ...(create ? {} : { id: str() }) },
        required,
        '先查重，缺参询问。' +
          (rules
            ? 'List 用英文逗号分隔。ipList 匹配，ipExcludeList 豁免。限制每 IP 选 Ip，明确匹配路径或域名。'
            : service === tenant
              ? '初始口令仅本地弹窗输入，返回 id 用作 tenantId。'
              : '注册域名完成后传完整 domain 和 tenantId，返回 id 用作 siteId。'),
        async (a) => {
          const range =
            service === tenant
              ? {}
              : agentGenericRequest(agentBusinessScope(a));
          const data: Args = { ...a };
          delete data.tenantId;
          delete data.orgId;
          if (data.domain) data.domain = hostName(data.domain);
          for (const k of Object.keys(policies))
            if (data[k] !== undefined) {
              data[k] = data[k].split(',').map((s: string) => s.trim());
              if (data[k].some((s: string) => !s))
                throw new Error('匹配条件不能为空');
            }
          if (data.limitDimensionList)
            data.limitDimensionList = [data.limitDimensionList];
          let old: Args = {};
          if (create) {
            const match =
              service === site ? { domain: data.domain } : { name: data.name };
            const page = (await service.list({
              ...range,
              ...match,
              pageIndex: 1,
              pageSize: 20,
            })) as { items: Args[]; totals: number };
            if (
              !Array.isArray(page?.items) ||
              page.items.some((r: Args) =>
                service === site
                  ? r.domain === data.domain
                  : r.name === data.name,
              ) ||
              page.totals > 20
            )
              throw new Error(
                '已有同名或同域名记录，或匹配过多，请先查询再复用',
              );
          } else {
            data.id = agentId(a.id, '目标');
            old = projectAgentRecord(
              await service.retrieve({ ...range, id: data.id }),
              fields,
            );
            if (old.id !== data.id || Object.keys(data).length === 1)
              throw new Error('目标不存在或未指定变更');
            if (old.optimisticLock != null)
              data.optimisticLock = old.optimisticLock;
          }
          if (
            create &&
            rules &&
            !data.urlPathList &&
            !data.domainList &&
            !data.ipList
          )
            throw new Error('请明确访问策略作用范围');
          // 使用对应 CRUD 新建页的默认值，避免创建不可维护的记录。
          const defaults = create
            ? {
                editable: true,
                enable: true,
                orderCode: 100,
                ...(service === traffic
                  ? { algorithm: 'FixedWindow', rejectStatus: 429 }
                  : {}),
              }
            : {};
          const input = { ...defaults, ...range, ...data };
          return {
            summary: { 原值: old, 提交: input },
            async commit(check: () => void) {
              const secret =
                create && service === tenant ? await password() : undefined;
              check();
              const response = await service[action](
                secret ? { ...input, adminInitialPassword: secret } : input,
              );
              const target = create
                ? ((response as { id?: string })?.id ?? response)
                : data.id;
              if (typeof target !== 'string' || !target || response === false)
                throw new Error('结果不明确，请先查询，勿重复提交');
              check();
              const stored = projectAgentRecord(
                await service.retrieve({ ...range, id: target }),
                fields,
              );
              if (
                stored.id !== target ||
                Object.entries(data).some(
                  ([key, value]) =>
                    key !== 'optimisticLock' && !same(stored[key], value),
                )
              )
                throw new Error('回读不匹配');
              return {
                id: target,
                name: stored.name,
                domain: stored.domain,
                status: '回读匹配',
              };
            },
          };
        },
      ),
    );
  }
  return result;
}

async function quote(a: Args) {
  const name = hostName(a.domain);
  const vendor = (await domain.canApply(
    agentGenericRequest({ ...agentBusinessScope(a), domain: name }),
  )) as
    | (DomainVendor & {
        registrationPrice?: string;
        currency?: string;
        freeOnly?: boolean;
      })
    | null;
  return {
    vendor,
    summary: {
      domain: name,
      available: !!vendor,
      provider: vendor?.name,
      registrationPrice: vendor?.registrationPrice,
      currency: vendor?.currency,
      freeSubdomain: vendor?.freeOnly === true,
    },
  };
}
async function targetSite(a: Args) {
  const id = agentId(a.siteId, '站点');
  const row = projectAgentRecord(
    await site.retrieve(agentGenericRequest({ ...agentBusinessScope(a), id })),
    siteFields,
  );
  if (row.id !== id || !row.domain) throw new Error('请核对站点和域名');
  return row;
}
async function records(id: string) {
  const rows = await site.listDnsRecords(id);
  if (!Array.isArray(rows)) throw new Error('无法核验解析记录');
  return rows;
}
const domainInput = { domain: str(253), tenantId: str() };
const siteInput = { siteId: str() };
const networkSkills = [
  skill(
    'renewal',
    '查询证书提前续期天数',
    site,
    ['sslRenewBeforeDays'],
    {},
    [],
    '使用 plugin.catalog 查 SSL 证书申请插件，再用 plugin.configure 在原表单配置 sslRenewBeforeDays。',
    async () => {
      const days = await site.sslRenewBeforeDays();
      if (typeof days !== 'number' || !Number.isSafeInteger(days))
        throw new Error('未取得证书续期设置');
      return { sslRenewBeforeDays: days };
    },
    false,
  ),
  skill(
    'quote',
    '检查域名可注册性和首年报价',
    domain,
    ['canApply'],
    domainInput,
    ['domain'],
    '缺少报价不能视作免费。',
    async (a) => (await quote(a)).summary,
    false,
  ),
  skill(
    'register',
    '注册域名',
    domain,
    ['canApply', 'applyDomain'],
    domainInput,
    ['domain'],
    '先查报价，可能扣费。未确认注册成功前不可建站或重试。',
    async (a) => {
      const { summary, vendor } = await quote(a);
      if (!vendor?.domainApplyApi || !vendor.name)
        throw new Error('未找到可注册供应商');
      const priced =
        typeof summary.registrationPrice === 'string' &&
        /^\d+(\.\d+)?$/.test(summary.registrationPrice) &&
        /^[A-Z]{3}$/.test(summary.currency ?? '');
      if (
        !priced &&
        (!summary.freeSubdomain || summary.registrationPrice != null)
      )
        throw new Error('没有有效报价，禁止付费下单');
      const range = agentGenericRequest(agentBusinessScope(a));
      return {
        fingerprint: vendor.domainApplyApi,
        summary: {
          ...range,
          ...summary,
          提示: priced
            ? '确认首年注册费用，续费按供应商设置执行'
            : '免费子域名申请',
        },
        async commit() {
          const row = await domain.applyDomain({
            ...range,
            domain: summary.domain,
            providerName: vendor.name,
            domainApplyApi: vendor.domainApplyApi,
            ...(priced
              ? {
                  registrationPrice: summary.registrationPrice,
                  currency: summary.currency,
                }
              : { freeOnly: true }),
          });
          return projectAgentRecord(row, ['id', 'name', 'domainApplyStatus']);
        },
      };
    },
  ),
  skill(
    'dns',
    '查询站点 DNS 解析记录',
    site,
    ['retrieve', 'listDnsRecords'],
    { ...siteInput, page: num(1000) },
    ['siteId'],
    '按站点 ID 查询供应商状态，每页 20 条。TXT 内容不回传。',
    async (a) => {
      await targetSite(a);
      const start = ((a.page ?? 1) - 1) * 20;
      return (await records(a.siteId))
        .slice(start, start + 20)
        .map((r) =>
          projectAgentRecord(
            r,
            ['A', 'AAAA', 'CNAME', 'MX'].includes(r.recordType ?? '')
              ? dnsFields
              : dnsFields.filter((f) => f !== 'value'),
          ),
        );
    },
    false,
  ),
  ...[false, true].map((edit) =>
    skill(
      edit ? 'dnsUpdate' : 'dnsCreate',
      edit ? '修改 DNS 解析' : '新增 DNS 解析',
      site,
      [
        'retrieve',
        'listDnsRecords',
        edit ? 'updateDnsRecordById' : 'createDnsRecord',
      ],
      {
        ...siteInput,
        ...(edit ? { recordId: str() } : {}),
        host: str(253),
        recordType: str(8, ['A', 'AAAA', 'CNAME', 'MX']),
        value: str(253),
        ttl: num(604800),
        priority: num(65535, 0),
      },
      ['siteId', 'host', 'recordType', 'value', ...(edit ? ['recordId'] : [])],
      '先查询站点解析。覆盖须核对记录 ID，MX 需优先级。',
      async (a) => {
        const target = await targetSite(a);
        const rows = await records(a.siteId);
        const old = edit ? rows.find((r) => r.id === a.recordId) : undefined;
        if (edit && (!old || old.recordType !== a.recordType))
          throw new Error('记录不存在或类型不同');
        if (
          !edit &&
          rows.some((r) => r.host === a.host && r.recordType === a.recordType)
        )
          throw new Error('已有同名同类型记录，请先核对');
        if (!/^(?:@|[a-z0-9_.*-]+)$/i.test(a.host))
          throw new Error('主机名无效');
        if (
          a.recordType === 'A' &&
          (!/^\d{1,3}(\.\d{1,3}){3}$/.test(a.value) ||
            a.value.split('.').some((x: string) => Number(x) > 255))
        )
          throw new Error('IPv4 格式错误');
        if (a.recordType === 'AAAA') new URL('https://[' + a.value + ']/');
        if (['CNAME', 'MX'].includes(a.recordType)) hostName(a.value);
        if (a.recordType === 'MX' && a.priority == null)
          throw new Error('缺少 MX 优先级');
        const record = {
          host: a.host,
          recordType: a.recordType,
          value: a.value,
          ttl: a.ttl ?? old?.ttl,
          priority: a.priority,
        };
        return {
          summary: {
            target,
            原值: old && projectAgentRecord(old, dnsFields),
            record,
          },
          async commit(check: () => void) {
            if (edit)
              await site.updateDnsRecordById(a.siteId, a.recordId, record);
            else await site.createDnsRecord(a.siteId, record);
            check();
            const found = (await records(a.siteId)).find(
              (r) =>
                (!edit || r.id === a.recordId) &&
                Object.entries(record).every(
                  ([k, v]) => v === undefined || r[k as keyof typeof r] === v,
                ),
            );
            return found
              ? { id: found.id, status: '供应商已回读匹配，公网传播待验证' }
              : { status: '待核验，请查询，勿重复提交' };
          },
        };
      },
    ),
  ),
  skill(
    'certificate',
    '申请并关联站点 SSL 证书',
    site,
    ['retrieve', 'applySslCert'],
    siteInput,
    ['siteId'],
    '先确认域名解析和 DNS 授权。申请后查证书状态。提前续期天数通过插件配置 sslRenewBeforeDays。',
    async (a) => {
      const target = await targetSite(a);
      return {
        summary: { target, 影响: '将申请证书并生成站点证书文件和 Nginx 配置' },
        async commit() {
          await site.applySslCert(a.siteId);
          return {
            siteId: a.siteId,
            domain: target.domain,
            status: '申请已提交，请查验签发结果',
          };
        },
      };
    },
  ),
  ...agentReadSkills({
    resource: 'siteCertificate',
    title: '域名证书',
    service: cert,
    fields: [
      'id',
      'domain',
      'rootDomain',
      'sslApplyStatus',
      'sslCertExpiredTime',
    ],
    filters: { domain: { kind: 'text' } },
  }),
];

const modelInput = { key: str(48) };
const fieldProps = {
  fieldKey: str(48),
  name: str(64),
  title: str(64),
  type: str(16, [
    'STRING',
    'INTEGER',
    'DECIMAL',
    'BOOLEAN',
    'DATE',
    'DATETIME',
    'TEXT',
    'UUID',
  ]),
  nullable: flag,
  length: num(4096),
  listEnabled: flag,
  formEnabled: flag,
  queryEnabled: flag,
  detailEnabled: flag,
  optionRef: str(),
  relationModel: str(48),
  relationLabel: str(64),
};
function modelKey(key: string) {
  if (!/^[a-z][a-z0-9_]{0,47}$/.test(key)) throw new Error('模型标识格式错误');
  return key;
}
const modelSkills = [
  skill(
    'definition',
    '查看领域数据动态模型',
    models,
    ['getDefinition'],
    modelInput,
    ['key'],
    '按 key 查询字段和版本。',
    async (a) => {
      const m = await models.getDefinition(modelKey(a.key));
      return {
        key: m.key,
        name: m.name,
        version: m.version,
        scopeKind: m.scopeKind,
        fields: m.fields
          .slice(0, 20)
          .map((f) =>
            projectAgentRecord(f, ['key', ...Object.keys(fieldProps)]),
          ),
      };
    },
    false,
  ),
  skill(
    'model',
    '创建领域数据动态模型',
    models,
    ['queryModels', 'save'],
    {
      ...modelInput,
      name: str(64),
      title: str(64),
      scopeKind: str(16, ['TENANT', 'ORG', 'PRIVATE', 'PLATFORM']),
    },
    ['key', 'name', 'scopeKind'],
    'key 为小写字母开头的小写英文数字下划线。创建后逐字段配置，物理同步须另行审查。',
    async (a) => {
      const key = modelKey(a.key);
      const page = await models.queryModels({ key, page: 1, size: 20 });
      if (page.items.some((m) => m.key === key) || page.total > 20)
        throw new Error('请先核对已有模型');
      const data = {
        key,
        name: a.name,
        title: a.title ?? a.name,
        scopeKind: a.scopeKind,
      };
      return {
        summary: data,
        async commit() {
          return projectAgentRecord(await models.save(data), [
            'key',
            'version',
          ]);
        },
      };
    },
  ),
  skill(
    'modelUpdate',
    '修改领域数据动态模型',
    models,
    ['getDefinition', 'save'],
    { ...modelInput, name: str(64), title: str(64) },
    ['key'],
    '修改名称和展示标题，保留归属、权限和共享范围。',
    async (a) => {
      const m = await models.getDefinition(modelKey(a.key));
      if (
        m.key !== a.key ||
        m.version == null ||
        !m.scopeKind ||
        (!a.name && !a.title)
      )
        throw new Error('未取得当前模型或缺少变更');
      const data = {
        key: m.key,
        name: a.name ?? m.name,
        title: a.title ?? m.title,
        description: m.description,
        version: m.version,
        scopeKind: m.scopeKind,
        ownerId: m.ownerId,
        orgShared: m.orgShared,
        tenantShared: m.tenantShared,
      };
      return {
        summary: {
          key: m.key,
          version: m.version,
          范围: m.scopeKind,
          原值: { name: m.name, title: m.title },
          提交: { name: data.name, title: data.title },
        },
        async commit() {
          return projectAgentRecord(await models.save(data), [
            'key',
            'version',
          ]);
        },
      };
    },
  ),
  skill(
    'field',
    '配置领域模型字段',
    models,
    ['getDefinition', 'saveFields'],
    { ...modelInput, ...fieldProps },
    ['key', 'fieldKey', 'name', 'type', 'nullable'],
    '按字段 key 新增或更新，类型不可变。optionRef 为字典，relationModel 与 relationLabel 为关联模型与标签。保留其他字段。',
    async (a) => {
      const m = await models.getDefinition(modelKey(a.key));
      if (
        m.version == null ||
        m.key !== a.key ||
        !/^[_A-Za-z]\w*$/.test(a.fieldKey)
      )
        throw new Error('字段标识或模型版本无效');
      const old = m.fields.find((f) => f.key === a.fieldKey);
      if (old && old.type !== a.type)
        throw new Error('改变类型须先评估数据迁移');
      if (
        (a.optionRef && (a.relationModel || old?.relation)) ||
        (a.relationModel && old?.optionSource)
      )
        throw new Error('关联和字典冲突');
      if (!!a.relationModel !== !!a.relationLabel)
        throw new Error('请同时指定关联模型与标签');
      const next: DataModelField = {
        ...old,
        key: a.fieldKey,
        name: a.name,
        title: a.title ?? old?.title ?? a.name,
        type: a.type,
        nullable: a.nullable,
      };
      for (const k of [
        'length',
        'listEnabled',
        'formEnabled',
        'queryEnabled',
        'detailEnabled',
      ] as const)
        if (a[k] != null) next[k] = a[k];
      if (a.optionRef) {
        next.optionSource = 'DICT';
        next.optionRef = a.optionRef;
      }
      if (a.relationModel)
        next.relation = {
          target: 'MODEL',
          model: modelKey(a.relationModel),
          label: a.relationLabel,
        };
      const version = m.version;
      const fields = old
        ? m.fields.map((f) => (f === old ? next : f))
        : [...m.fields, next];
      const view = (f: DataModelField) => ({
        ...projectAgentRecord(f, ['key', ...Object.keys(fieldProps)]),
        relationModel: f.relation?.model,
        relationLabel: f.relation?.label,
      });
      return {
        summary: {
          key: m.key,
          version,
          原值: old && view(old),
          字段: view(next),
        },
        async commit() {
          return projectAgentRecord(
            await models.saveFields({
              key: m.key,
              expectedVersion: version,
              fields,
              permissionGroups: m.permissionGroups,
              includeNewFields: !old,
            }),
            ['key', 'version'],
          );
        },
      };
    },
  ),
];
export const configurationSkills: AgentSkill[] = [
  ...resources.flatMap(resourceSkills),
  ...networkSkills,
  ...modelSkills,
];
