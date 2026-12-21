import type { AgentSkill } from '@levin/admin-framework';
import type { PermissionTreeNode } from '@levin/admin-framework/framework-commons/shared/data-permission-types';
import { useAuthStore } from '@levin/admin-framework/framework-commons/app/store';
import { useUserStore } from '@vben/runtime/stores';
import { rbacService } from '@levin/admin-framework';
import { usePermission } from '@levin/admin-framework/framework-commons/permission';
import { projectOperationPermission } from '@levin/admin-framework/framework-commons/shared/api-scoped-grant';
import { isPlatformUser } from '@levin/admin-framework/framework-commons/shared/user-identity';
import { Modal } from 'ant-design-vue';
import reviewIndex from './generated-menu-review.json';
import operationIndex from './generated-operation-triggers.json';
import { roleService } from './api/role-service';
import { userService } from './api/user-service';
import { oakBasePost } from './api/_module';
import {
  agentBusinessScope,
  agentGenericRequest,
  agentServiceBindings,
} from './agent-business-common';
import { createAssignmentAccess } from './assignment-access';
import {
  changeSet,
  fieldPlan,
  treeRows,
  pagePlan,
  scopeToken,
  str,
  unique,
  same,
  missingReadBack,
  type Inputs,
} from './agent-authorization-plan';

const prefix = 'com.levin.oak.base.authorization.';
const text = { type: 'string' as const, minLength: 1, maxLength: 150 };
const optional = { __sensitiveResponse: true, __silentError: true };
const fields = ['tenant', 'domain', 'org'];
const properties = {
  subject: { ...text, enum: ['user', 'role'] },
  target: text,
  kind: { ...text, enum: ['roles', 'page', 'group', 'values', ...fields] },
  page: text,
  operations: text,
  resource: text,
  operation: text,
  field: text,
  value: text,
  verifyUserId: text,
  children: { type: 'boolean' as const },
  deny: { type: 'boolean' as const },
  copyFrom: text,
};
type RecordData = Record<string, any>;
const methods = { roles: 'roleList', resources: 'permissionList' };
const getTree = async () =>
  (await rbacService.fetchAuthorizedPermissionTree()) as PermissionTreeNode[];
const context = () =>
  JSON.stringify([useUserStore().userInfo?.id, agentBusinessScope({})]);
function access(api: typeof roleService | typeof userService) {
  const permit = usePermission();
  return createAssignmentAccess(
    {
      canCall: permit.canCall,
      forMethod: (service, method) =>
        permit.forMethod(service, method, {
          method: method === 'list' || method === 'retrieve' ? 'GET' : 'PUT',
          path: api.buildRequestPath(method),
        }),
    },
    api,
  );
}
function clean(value: unknown) {
  if (value === null) return [];
  if (
    !Array.isArray(value) ||
    !value.every((x) => typeof x === 'string' && x.trim())
  )
    throw Error('原有授权字段不可见或格式不完整，未提交');
  return value as string[];
}
async function find(
  subject: string,
  query: string,
  rolesOnly = false,
): Promise<RecordData> {
  const api = subject === 'user' ? userService : roleService;
  if (!query || !usePermission().canCall(api, 'list'))
    throw Error('缺少目标或列表权限');
  const scope = agentBusinessScope({});
  if (subject === 'role') delete scope.orgId;
  const asId = /^\d+$/.test(query);
  const selector = asId
    ? { id: query }
    : subject === 'role' && /^[a-z][a-z0-9_-]*$/i.test(query)
      ? { code: query }
      : { name: query };
  const response = (await api.list(
    agentGenericRequest({
      ...scope,
      ...selector,
      pageIndex: 1,
      pageSize: 20,
      requireTotals: true,
    }),
    optional,
  )) as { items: RecordData[]; totals?: number };
  const matches =
    response?.items?.filter(
      (r) => String(r[Object.keys(selector)[0]!]) === query,
    ) ?? [];
  if (!asId && Number(response.totals) > 20) throw Error('候选过多，请指定 ID');
  const record = unique(matches, subject === 'user' ? '用户' : '角色');
  if (!record.id) throw Error('缺少目标标识');
  if (rolesOnly) return record;
  if (!usePermission().canCall(api, 'retrieve'))
    throw Error('无权查看目标详情');
  const detail = (await api.retrieve(
    agentGenericRequest({ ...scope, id: record.id }),
    optional,
  )) as RecordData;
  if (!detail || String(detail.id) !== String(record.id))
    throw Error('目标已变化');
  return detail;
}
function requireTarget(record: RecordData, field: string) {
  if (!Object.hasOwn(record, field) || !Number.isInteger(record.optimisticLock))
    throw Error('无权完整读取原值或版本，无法分配');
  if (record.editable === false) throw Error('目标只读');
}
function summary(r: RecordData) {
  return String(r.name || r.nickname || r.code || r.id) + '（' + r.id + '）';
}
async function probe(
  userId: string,
  operations: string[],
  menuId?: string,
  extra: Inputs = {},
) {
  return oakBasePost<{
    enabled: boolean;
    menuAccessible: boolean;
    missing: string[];
    incompleteValueOperations?: string[];
    effectiveRoles: string[];
    groupAccessible?: boolean;
    inScope?: boolean;
  }>(
    '/AgentAuthorization/verify',
    { userId, operations, menuId, ...extra },
    optional,
  );
}
// 操作权限与数据范围相互独立。只核对可见的本人所属范围和已授权菜单对应模块。
async function scopeChecks(record: RecordData, domain?: string) {
  const result: Record<string, boolean | string> = {};
  for (const [dimension, label, value] of [
    ['tenant', '所属租户', record.tenantId],
    ['org', '所属组织', record.orgId],
    ['domain', '业务领域', domain],
  ] as const) {
    if (!value) {
      result[label] = '未核验';
      continue;
    }
    try {
      const state = await probe(String(record.id), [], undefined, {
        dimension,
        value: String(value),
      });
      result[label] = state.inScope ?? '未核验';
    } catch {
      result[label] = '未核验';
    }
  }
  return result;
}

async function preview(args: Inputs) {
  const actor = context();
  const waitForSession = useAuthStore().captureSessionGuard();
  function assertCurrent() {
    if (context() !== actor) throw Error('登录或操作范围已变化，请重新预览');
  }
  const subject = str(args.subject),
    kind = str(args.kind),
    mode = str(args.mode),
    user = subject === 'user',
    remove = mode === 'remove';
  const scope = fields.includes(kind);
  if (
    (kind === 'roles' && !user) ||
    (!scope && user && kind !== 'roles') ||
    (mode === 'repair' && kind !== 'page') ||
    (mode === 'copy' && kind !== 'roles')
  )
    throw Error('不支持该目标或操作组合');
  const api = user ? userService : roleService;
  const guard = access(api);
  const accessKind = scope ? 'scope' : user ? 'roles' : 'resources';
  await guard.require(accessKind);
  const field = scope
    ? (args.deny ? 'denied' + kind[0]!.toUpperCase() + kind.slice(1) : kind) +
      'ScopeList'
    : methods[user ? 'roles' : 'resources'];
  const record = await find(subject, str(args.target), kind === 'roles');
  const unset =
    record[field] == null &&
    (await oakBasePost<boolean>(
      '/AgentAuthorization/inheritance',
      { subject, targetId: record.id, version: record.optimisticLock, field },
      optional,
    ));
  const inherited = unset && scope && user;
  if (unset) record[field] = null;
  if (inherited) {
    if (mode !== 'set')
      throw Error(
        '用户该范围正在继承角色。若要改为独立范围，请明确指定替换范围，使用 set 并人工核对。',
      );
    record[field] = null;
  }
  requireTarget(record, field);
  const id = String(record.id);
  if (user && id === String(useUserStore().userInfo?.id))
    throw Error('不能给自己分配权限');
  if (!user && !isPlatformUser(useUserStore().userInfo) && !record.tenantId)
    throw Error('公共角色只读');
  const original = clean(record[field]);
  let copySnapshot: RecordData | undefined;
  let next: string[],
    explanation = '',
    plan: ReturnType<typeof pagePlan> | undefined;
  if (kind === 'roles') {
    const source =
      mode === 'copy'
        ? await find('user', str(args.copyFrom), true)
        : undefined;
    copySnapshot = source;
    const role = source ? undefined : await find('role', str(args.value), true);
    if (role?.tenantId && String(role.tenantId) !== String(record.tenantId))
      throw Error('角色和目标用户不属于同一租户');
    if (source && String(source.tenantId) !== String(record.tenantId))
      throw Error('不能跨租户复制角色');
    const codes = source ? clean(source.roleList) : [str(role?.code)];
    next = changeSet(original, codes, remove);
    explanation =
      (source ? '从' + summary(source) + '追加角色' : '角色') +
      codes.join('、');
  } else if (scope) {
    const token = scopeToken(args);
    if (mode === 'set' && !inherited)
      throw Error('只允许对已核实的继承范围改为独立范围');
    next = changeSet(original, [token], remove);
    explanation =
      (args.deny ? '禁止' : '允许') +
      (
        { tenant: '租户', domain: '领域', org: '组织' } as Record<
          string,
          string
        >
      )[kind] +
      ' ' +
      token;
  } else if (kind === 'page') {
    plan = pagePlan(await getTree(), args, original);
    next = plan.values;
    const review=Object.entries(reviewFor(plan.audit.source));
    explanation =
      str(args.page) +
      ' ' +
      str(args.operations) +
      '，必要依赖 ' +
      plan.dependencies.length +
      ' 项，待补 ' +
      plan.missing.length +
      ' 项'+(review.length?'。以下线索需复核，未自动补权：'+review.map(([name,n])=>name+' '+n).join('、'):'');
  } else {
    next = fieldPlan(await getTree(), args, original);
    explanation = [args.resource, args.operation, args.field, args.value]
      .filter(Boolean)
      .join(' · ');
  }
  const added = next.filter((x) => !original.includes(x)),
    removed = original.filter((x) => !next.includes(x));
  if (!added.length && !removed.length)
    throw Error('目标已是所需状态，没有可提交的差异');
  if (added.length + removed.length > 60)
    throw Error('变更范围过大，请拆分操作');
  if (mode === 'set' && !inherited) throw Error('不能覆盖已有授权');
  const destructive =
    inherited ||
    remove ||
    removed.some(
      (x) =>
        !next.some(
          (y) =>
            projectOperationPermission(y) === projectOperationPermission(x),
        ),
    );
  const change = {
    subject,
    id,
    field,
    version: record.optimisticLock,
    values: next,
  };
  const expires = Date.now() + 175000;
  const title = (user ? '用户' : '角色') + summary(record);
  assertCurrent();
  const ticket = await oakBasePost<string>(
    '/AgentAuthorization/prepare',
    change,
    optional,
  );
  if (!ticket) throw Error('未取得受控确认凭据');
  const description = [
    title + ' · ' + explanation,
    inherited ? '将覆盖该项角色继承，未列出的继承范围可能失效。' : '',
    kind === 'roles' ? '原角色 ' + (original.join('、') || '无') : '',
    !user ? '该变更会影响所有拥有本角色的用户。' : '',
    added.length ? '新增 ' + added.join('、') : '',
    removed.length ? '移除 ' + removed.join('、') : '',
    destructive ? '删除类操作需要人工二次确认。' : '',
  ]
    .filter(Boolean)
    .join('\n');
  const read = async () => {
    assertCurrent();
    await guard.require(accessKind);
    const current = await find(subject, id, kind === 'roles');
    if (
      unset &&
      current.optimisticLock === record.optimisticLock &&
      current[field] == null
    )
      current[field] = null;
    requireTarget(current, field);
    return current;
  };
  const check = async () => {
    // 授权保存会触发本会话权限快照重载。只重试读回，绝不重发写入。
    for (const wait of [0, 350, 850, 1600]) {
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      assertCurrent();
      try {
        await waitForSession();
        if (same(clean((await read())[field]), next)) return true;
      } catch (error) {
        if (wait === 1600) throw error;
      }
    }
    return false;
  };
  let humanApproved = false;
  const confirmRemoval = destructive
    ? () =>
        new Promise<boolean>((resolve) => {
          const dialog = Modal.confirm({
            title: '人工确认移除授权',
            content: description,
            okText: '确认移除',
            okType: 'danger',
            cancelText: '取消',
            maskClosable: false,
            onOk: () => {
              humanApproved = true;
              resolve(true);
            },
            onCancel: () => resolve(false),
          });
          const timeout = setTimeout(() => {
            dialog.destroy();
            resolve(false);
          }, 180000);
          dialog.update({ afterClose: () => clearTimeout(timeout) });
        })
    : undefined;
  return {
    description,
    source: '授权管理',
    recheck: check,
    finishAfterVerification: true,
    confirmRemoval,
    async execute() {
      if (destructive && !humanApproved) throw Error('缺少人工确认');
      humanApproved = false;
      if (Date.now() >= expires) throw Error('请重新预览，确认已过期');
      const before = await read();
      if (
        before.optimisticLock !== record.optimisticLock ||
        !same(clean(before[field]), original)
      )
        throw Error('目标已变化，未提交');
      if (copySnapshot) {
        const source = await find('user', String(copySnapshot.id), true);
        if (
          source.optimisticLock !== copySnapshot.optimisticLock ||
          !same(clean(source.roleList), clean(copySnapshot.roleList))
        )
          throw Error('源用户已变化，请重新预览');
      }
      if (plan) {
        const fresh = pagePlan(await getTree(), args, original);
        if (!same(fresh.values, next) || fresh.menuId !== plan.menuId)
          throw Error('菜单或依赖已变化，请重新预览');
      }
      assertCurrent();
      const opts = {
        ...optional,
        headers: {
          'X-Oak-Agent-Approval': ticket,
          'X-Oak-Agent-Version': String(change.version),
        },
      };
      if (kind === 'roles')
        await userService.assignRoles({ id, roleList: next }, opts);
      else
        await api.update(
          {
            id,
            autoForceUpdateField: false,
            forceUpdateFields: [field],
            optimisticLock: record.optimisticLock,
            [field]: next,
          },
          opts,
        );
      let success = await check();
      // 只允许修复本次已确认、原提交明确成功但读回仍缺少的读取依赖。
      // 不重试失败或结果未知的提交。目标版本、权限目录、其他字段任一变化都停止。
      if (!success && plan && !remove && Date.now() < expires) {
        const fresh = await read();
        const observed = clean(fresh.permissionList);
        const absent = missingReadBack(next, observed, plan.missing);
        if (fresh.optimisticLock === change.version + 1 && absent.length) {
          const again = pagePlan(await getTree(), args, observed);
          if (again.menuId !== plan.menuId || !same(again.values, next))
            throw Error('权限目录已变化，停止修复');
          assertCurrent();
          const follow = await oakBasePost<string>(
            '/AgentAuthorization/prepare',
            { ...change, version: fresh.optimisticLock },
            optional,
          );
          assertCurrent();
          if (!follow || Date.now() >= expires) throw Error('确认已过期');
          await roleService.update(
            {
              id,
              autoForceUpdateField: false,
              forceUpdateFields: [field],
              optimisticLock: fresh.optimisticLock,
              [field]: next,
            },
            {
              ...optional,
              headers: {
                'X-Oak-Agent-Approval': follow,
                'X-Oak-Agent-Version': String(fresh.optimisticLock),
              },
            },
          );
          success = await check();
        }
      }
      if (!success) throw Error('写入后回读不一致，不能确认已生效');
      let result =
        title + ' 已保存并回读核验。' + explanation.replace('待补 ', '已补 ');
      if (remove && kind === 'page')
        result += ' 仅移除指定入口，其他来源的资源权限保持原样。';
      const target = user ? id : str(args.verifyUserId);
      if (target) {
        try {
          const groupOp =
            kind === 'group'
              ? projectOperationPermission(added[0] || removed[0] || '')
              : '';
          const valueOp = kind==='values' ? projectOperationPermission(added[0] || removed[0] || '') : '';
          const actual = await probe(
            target,
            plan?.expected ?? (groupOp ? [groupOp] : valueOp ? [valueOp] : []),
            plan && !remove ? plan.menuId : undefined,
            scope
              ? { dimension: kind, value: args.value }
              : groupOp
                ? { group: args.field }
                : {},
          );
          if (kind === 'roles' && !remove) {
            const checks = await scopeChecks(record);
            if (checks['所属租户'] === false || checks['所属组织'] === false)
              result +=
                ' 员工所属租户或组织不在有效数据范围内，请单独核对，尚未扩大范围。';
          }
          if(actual.incompleteValueOperations?.length)
            result += ' 以下接口没有单个角色同时满足全部受控字段值，请分别核对允许值：' + actual.incompleteValueOperations.join('、');
          if (groupOp)
            result += actual.groupAccessible
              ? ' 目标用户拥有该操作下的字段组许可。'
              : ' 目标用户该操作的字段组不可用。';
          if (scope)
            result += actual.inScope
              ? ' 目标用户可访问所选范围。'
              : ' 目标用户不可访问所选范围。';
          const mismatch =
            kind === 'roles'
              ? remove
                ? removed.some((c) => actual.effectiveRoles.includes(c))
                : added.some((c) => !actual.effectiveRoles.includes(c))
              : plan
                ? remove
                  ? actual.missing.length !== plan.expected.length
                  : !actual.menuAccessible || actual.missing.length > 0
                : false;
          if (!actual.enabled || mismatch)
            result +=
              ' 目标用户有效授权与预期不符，请检查其他角色、禁止规则或授权缓存。';
          else if (plan || kind === 'roles')
            result += ' 已核对目标用户有效操作或角色。';
        } catch {
          result += ' 目标用户有效权限未能核验，不重复写入。';
        }
      }
      return result;
    },
  };
}

// 创建与授权分开。仅支持明确的租户、名称和编码，禁止模型附带权限、范围或脚本。
const emptyRole: AgentSkill = {
  id: prefix + 'createRole',
  permission: '新建普通空白角色',
  risk: 'confirm',
  maxRecords: 1,
  writeIntent: [
    '创建角色',
    '新建角色',
    '新增角色',
    '创建空白角色',
    '创建一个角色',
    '新增一个角色',
    '新建一个角色',
  ],
  description:
    '新建租户下的普通空白角色。code 是角色编码，name 是角色名称，tenantId 为目标租户 ID。需确认，不包含任何权限。',
  inputSchema: {
    required: ['code', 'name'],
    properties: {
      code: { ...text, maxLength: 48 },
      name: { ...text, maxLength: 60 },
      tenantId: text,
    },
  },
  sourceBindings: agentServiceBindings(roleService, 'list', 'create'),
  available: () =>
    usePermission().canCall(roleService, 'list') &&
    usePermission().canCall(roleService, 'create'),
  async preview(args) {
    const identity = context();
    const waitForSession = useAuthStore().captureSessionGuard();
    const code = str(args.code),
      name = str(args.name);
    const tenantId =
      agentBusinessScope(args).tenantId || useUserStore().userInfo?.tenantId;
    if (
      !tenantId ||
      !/^[A-Za-z][A-Za-z0-9_-]{2,47}$/.test(code) ||
      !name ||
      /[\r\n]/.test(name)
    )
      throw Error('请指定单一租户、普通角色名称及 3 至 48 位角色编码');
    const until = Date.now() + 175000;
    const guard = () => {
      if (
        context() !== identity ||
        Date.now() >= until ||
        !emptyRole.available?.()
      )
        throw Error('操作人、权限或范围已变化，或确认已过期');
    };
    const read = async () => {
      guard();
      await waitForSession();
      guard();
      const result = (await roleService.list(
        agentGenericRequest({
          tenantId,
          code,
          pageIndex: 1,
          pageSize: 20,
          requireTotals: true,
        }),
        optional,
      )) as { items: RecordData[]; totals?: number };
      guard();
      if (!Array.isArray(result?.items) || Number(result.totals) > 20)
        throw Error('角色目录不完整，请核对编码');
      return result.items.filter((row) => row.code === code);
    };
    if ((await read()).length) throw Error('角色编码已存在，未创建');
    const ticket = await oakBasePost<string>(
      '/AgentAuthorization/prepare',
      {
        subject: 'role',
        id: code,
        version: 0,
        field: 'createEmptyRole',
        values: ['tenant:' + tenantId, 'name:' + name],
      },
      optional,
    );
    guard();
    if (!ticket) throw Error('未取得创建角色确认凭据');
    let created: unknown;
    const recheck = async () => {
      const matches = await read();
      const row = matches[0];
      return (
        matches.length === 1 &&
        !!row?.id &&
        !!created &&
        String(row.id) === String(created) &&
        row.name === name &&
        String(row.tenantId) === String(tenantId)
      );
    };
    return {
      description:
        '创建空白角色「' +
        name +
        '」 · 编码 ' +
        code +
        ' · 租户 ' +
        tenantId +
        '。启用且可编辑，不分配权限、数据范围或用户。',
      source: '授权管理 · 创建角色',
      recheck,
      finishAfterVerification: true,
      async execute() {
        if ((await read()).length) throw Error('角色已变化，停止创建');
        guard();
        created = await roleService.create(
          agentGenericRequest({ code, name, tenantId }),
          { ...optional, headers: { 'X-Oak-Agent-Approval': ticket } },
        );
        if (!(await recheck()))
          throw Error('创建结果未核实，请核对角色目录，勿重复提交');
        return '已创建并核验空白角色 ' + code + '，尚未授权。';
      },
    };
  },
};

export const authorizationSkills: AgentSkill[] = [
  emptyRole,
  {
    id: prefix + 'inspect',
    risk: 'read',
    permission: '授权诊断',
    maxRecords: 1,
    description:
      '查询用户或角色授权摘要。subject=user/role，target 为用户 ID 或角色 ID/编码，page 可填菜单名称核验有效权限和缺失依赖。',
    inputSchema: {
      required: ['subject', 'target'],
      properties: {
        subject: properties.subject,
        target: text,
        page: text,
        operations: text,
      },
    },
    available: () =>
      usePermission().canCall(userService, 'list') ||
      usePermission().canCall(roleService, 'list'),
    async execute(args) {
      const user = args.subject === 'user',
        r = await find(str(args.subject), str(args.target), user);
      const field = user ? 'roleList' : 'permissionList';
      // 列表投影会省略空集合。不能将不可见字段直接当作空授权。
      const empty =
        r[field] == null &&
        (await oakBasePost<boolean>(
          '/AgentAuthorization/inheritance',
          {
            subject: args.subject,
            targetId: r.id,
            version: r.optimisticLock,
            field,
          },
          optional,
        ));
      const grants = clean(empty ? null : r[field]);
      const data: RecordData = { target: summary(r), count: grants.length };
      if (user) data.roles = grants.slice(0, 30);
      if (str(args.page)) {
        const catalog=await getTree();
        const plan = pagePlan(catalog, {...args,mode:'inspect'}, user ? [] : grants);
        data.dependencyCheck=plan.audit.checked
          ? {missingFromCatalog:plan.audit.missing, review:reviewFor(plan.audit.source),
              triggers:operationHints(plan.audit.source,str(args.operations)),
              notice:'触发入口来自静态分析，包含条件调用和共享回调。只核验已登记权限，不能据此自动补权或推断员工已实测。'}
          : {notice:'该页没有唯一的本地依赖声明，仅检查已登记权限。'};
        if (user) {
          const state = await probe(String(r.id), plan.expected, plan.menuId);
          data.menuAccessible = state.menuAccessible;
          data.incompleteValueOperations=state.incompleteValueOperations?.slice(0,12) ?? '服务端未核验';
          data.controlledFields=treeRows(catalog).filter(({node,parents})=>
              node.permissionExpr && plan.expected.includes(node.permissionExpr) &&
              node.dataAttrs?.length && !parents.some(p=>p.nodeType==='Menu'))
            .slice(0,12).map(({node})=>({operation:node.name,fields:node.dataAttrs!.slice(0,12).map(item=>item.name)}));
          data.fieldNotice='受控值需在同一角色内同时满足。仅列出候选字段，不代表全部字段均缺失。';
          data.scopeChecks = await scopeChecks(
            r,
            plan.expected[0]?.split(':')[0],
          );
          data.scopeWarning =
            '操作缺失数仅统计菜单和接口；范围为 false 不能据此断言可读取业务数据。';
          data.checkedOperations = str(args.operations) || '页面基本权限';
          data.checkedCount = plan.expected.length;
          data.missing = state.missing
            .slice(0, 12)
            .map((x) => x.split(':').slice(1).filter(Boolean).join(' / '));
          data.missingCount = state.missing.length;
        } else
          data.missingCount = plan.expected.filter(
            (x) => !grants.map(projectOperationPermission).includes(x),
          ).length;
      }
      return { count: 1, source: '授权诊断', data };
    },
  },
  {
    id: prefix + 'change',
    risk: 'confirm',
    permission: '按原授权入口分配',
    maxRecords: 1,
    description:
      '授权管理。给用户分配角色、角色菜单和操作、字段组、允许值、组织租户领域权限。先查技能参数。禁止自我授权。',
    writeIntent: [
      '授予',
      '授权',
      '分配',
      '添加角色',
      '追加角色',
      '开通',
      '移除',
      '删除',
      '撤销',
      '收回',
      '取消权限',
      '复制',
      '补齐',
      '修复',
      '配置权限',
      '增加权限',
    ],
    inputSchema: {
      required: ['subject', 'target', 'kind', 'mode'],
      properties: {
        ...properties,
        mode: { ...text, enum: ['add', 'remove', 'repair', 'copy', 'set'] },
      },
    },
    available: () =>
      access(userService).canOpen('roles') ||
      access(roleService).canOpen('resources') ||
      access(userService).canOpen('scope') ||
      access(roleService).canOpen('scope'),
    sourceBindings: [
      ...agentServiceBindings(userService, 'assignRoles', 'update'),
      ...agentServiceBindings(roleService, 'update'),
    ],
    preview,
  },
];

function reviewFor(source?:string):Record<string,number>{
  return source?(reviewIndex as Record<string,Record<string,number>>)[source]??{}:{};
}

// 仅提供编译时诊断证据，授权预览与提交始终使用服务端可转授目录。
function operationHints(source: string | undefined, requested: string) {
  const rows = source
    ? (operationIndex as Record<string, { entries: string[]; ref: string; status: string; total: number }[]>)[source] ?? []
    : [];
  const terms = requested.split(/[、,，\s]+/).filter(Boolean);
  const match = (row: (typeof rows)[number]) =>
    terms.some((term) => row.ref.endsWith('/' + term) || row.entries.some((label) => label.includes(term)));
  const ranked = [...rows.filter(match), ...rows.filter((row) => !match(row))];
  return { total: rows.length, items: ranked.slice(0, 12) };
}
