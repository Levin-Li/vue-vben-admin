import type { AgentSkill } from '@levin/admin-framework';
import type {
  ApprovalStep,
  WorkflowBusinessObject,
  WorkflowNotificationChannel,
  WorkflowStateBinding,
  WorkflowTaskGraph,
  WorkflowTaskNode,
} from '@levin/bpm-designer';

import { useUserStore } from '@vben/runtime/stores';
import { agentExactKeys, agentId } from '@levin/admin-framework';
import { useAuthStore } from '@levin/admin-framework/framework-commons/app/store';

import {
  agentBusinessScope,
  agentPermission,
  agentServiceBindings,
} from './agent-business-common';
import { userService } from './api/user-service';
import { workflowDefinitionService as definitions } from './api/workflow-definition-service';
import { workflowDefinitionVersionService as versions } from './api/workflow-definition-version-service';

const source = '流程设计 · 新草稿';
const text = { type: 'string', minLength: 1, maxLength: 128 } as const;
const directory = () => agentPermission(definitions, 'businessObjects');
const readable = () =>
  directory() &&
  agentPermission(versions, 'list') &&
  agentPermission(versions, 'retrieve');
const context = () =>
  JSON.stringify([useUserStore().userInfo?.id, agentBusinessScope({})]);
const channels: WorkflowNotificationChannel[] = [
  'Station',
  'Sms',
  'Email',
  'DingTalkWebhook',
  'FeishuWebhook',
  'WeComWebhook',
];
const fields = [
  'kind',
  'ids',
  'level',
  'copy',
  'notify',
  'deadline',
  'reminder',
  'when',
  'node',
];

function agentObject(value: unknown): Record<string, unknown> {
  if (!value || Array.isArray(value) || typeof value !== 'object')
    throw new Error('请提供结构化流程参数');
  return value as Record<string, unknown>;
}

function minutes(value: unknown) {
  if (!Number.isInteger(value) || Number(value) < 1 || Number(value) > 525600)
    throw new Error('分钟数须为 1 至 525600 的整数');
  return Number(value);
}

async function users(keyword?: string) {
  if (!agentPermission(userService, 'list')) throw new Error('无人员查询权限');
  const page = (await userService.list({
    containsName: keyword,
    enable: true,
    pageIndex: 1,
    pageSize: 200,
  })) as { items: { id: string; name: string }[] };
  if (!agentPermission(userService, 'list')) throw new Error('人员权限已变化');
  return page.items.map(({ id, name }) => ({ id, name }));
}

// 仅使用目录允许判断的字段。数值条件为不低于门槛，其余为相等。
function criteria(
  input: unknown,
  business: WorkflowBusinessObject,
  state: string,
): ApprovalStep['criteria'] {
  if (input === undefined) return;
  const entries = Object.entries(agentObject(input));
  if (!entries.length) throw new Error('条件不能为空');
  return entries.map(([field, value]) => {
    const f = business.fields.find(
      (item) => item.key === field && field !== state && item.conditionAllowed,
    );
    const type = f?.type;
    if (
      !f ||
      (type !== 'decimal' &&
        type !== 'integer' &&
        type !== 'enum' &&
        type !== 'string') ||
      (typeof value !== 'string' && typeof value !== 'number') ||
      (f.options?.length && !f.options.some((o) => o.value === value))
    )
      throw new Error('条件字段或值不可用');
    return { field, type, value };
  });
}

function extras(
  node: WorkflowTaskNode,
  item: Record<string, unknown>,
  people: (ids: unknown) => string[],
) {
  if (item.copy !== undefined) {
    const ids = people(item.copy);
    node.copies = ids.length
      ? [{ event: 'NodeCompleted', candidateUsers: ids, candidateGroups: [] }]
      : [];
  }
  if (item.deadline !== undefined)
    node.deadlineMinutes = minutes(item.deadline);
  if (item.reminder !== undefined)
    node.reminderMinutes = minutes(item.reminder);
  if (
    node.reminderMinutes &&
    (!node.deadlineMinutes || node.reminderMinutes >= node.deadlineMinutes)
  )
    throw new Error('提醒时间必须小于办理时限');
  if (item.notify !== undefined) {
    if (
      !Array.isArray(item.notify) ||
      item.notify.some((c) => !channels.includes(c)) ||
      new Set(item.notify).size !== item.notify.length
    )
      throw new Error('请选择有效且不重复的通知渠道');
    const selected: WorkflowNotificationChannel[] = item.notify;
    const events = [
      'TaskCreated',
      ...(node.reminderMinutes ? ['TaskReminder' as const] : []),
      ...(node.deadlineMinutes ? ['TaskDeadline' as const] : []),
    ] as const;
    node.notifications = selected.length
      ? events.map((event) => ({
          event,
          channels: selected,
          recipient: 'taskCandidates',
          title:
            event === 'TaskCreated'
              ? '待办通知'
              : event === 'TaskReminder'
                ? '待办提醒'
                : '待办到期',
          content: '请进入我的流程查看并办理任务。',
        }))
      : [];
  }
}

function manualStates(input: unknown, integer: boolean) {
  const raw: unknown = JSON.parse(String(input));
  if (!Array.isArray(raw) || !raw.length || raw.length > 32)
    throw new Error('手动映射需要1至32个状态');
  const used = new Set();
  return raw.map((entry) => {
    const record = agentObject(entry);
    agentExactKeys(record, ['label', 'value']);
    const { label, value } = record;
    if (
      typeof label !== 'string' ||
      !label.trim() ||
      label.length > 128 ||
      used.has(value) ||
      !(integer
        ? typeof value === 'number' && Number.isSafeInteger(value)
        : typeof value === 'string' && value.trim() && value.length <= 128)
    )
      throw new Error('状态值类型不正确、重复或缺少名称');
    used.add(value);
    return { value: value as number | string, label: label.trim() };
  });
}

function summary(
  item: Record<string, unknown>,
  index: number,
  labels: Map<string, string>,
) {
  const names = (values: unknown) =>
    (values as string[])
      .map((id) => labels.get(id) + ' (' + id + ')')
      .join('、');
  const parts: string[] = [];
  if (item.kind === 'manager' || item.kind === 'departmentHead')
    parts.push(
      '第' +
        (item.level ?? 1) +
        '级' +
        (item.kind === 'manager' ? '上级' : '部门负责人'),
    );
  else if (item.ids)
    parts.push(
      (item.kind === 'all' ? '会签' : item.kind === 'any' ? '或签' : '审批人') +
        ' ' +
        names(item.ids),
    );
  if (item.when)
    parts.push(
      '加审条件 ' +
        Object.entries(agentObject(item.when))
          .map(
            ([key, value]) =>
              key + (typeof value === 'number' ? ' ≥ ' : ' = ') + value,
          )
          .join(' 且 '),
    );
  if (item.copy) parts.push('办理后抄送 ' + (names(item.copy) || '清空'));
  if (item.notify)
    parts.push(
      '替换待办通知 ' + ((item.notify as string[]).join('、') || '清空'),
    );
  if (item.deadline) parts.push('时限 ' + item.deadline + ' 分钟');
  if (item.reminder) parts.push('提前 ' + item.reminder + ' 分钟提醒');
  if (!parts.length) throw new Error('没有指定调整内容');
  return (
    (item.node ? '节点 ' + item.node : '第 ' + (index + 1) + ' 步') +
    ' · ' +
    parts.join('，')
  );
}

async function prepare(args: Record<string, unknown>, processKey: string) {
  const version = args.versionId
    ? agentId(args.versionId, '流程版本')
    : undefined;
  if (
    !readable() ||
    !agentPermission(versions, 'create') ||
    (!version && !agentPermission(definitions, 'createBound'))
  )
    throw new Error('当前权限不能创建流程草稿');
  const designer = await import('@levin/bpm-designer');
  const previous = version
    ? await versions.retrieve({ id: version })
    : undefined;
  const graph = previous?.lowflowDefinition;
  if (
    version &&
    (previous?.id !== version ||
      !previous.workflowDefinitionId ||
      graph?.schemaVersion !== 5)
  )
    throw new Error('仅支持已保存的第五版任务流程');
  const base = graph?.schemaVersion === 5 ? graph : undefined;
  const entity = base?.businessBinding.businessEntityKey ?? args.entity;
  const state = base?.businessBinding.stateField ?? args.state;
  const business = (await definitions.businessObjects()).find(
    (item) => item.entityKey === entity,
  );
  const field = business?.fields.find((item) => item.key === state);
  if (
    !business ||
    !field ||
    (!base &&
      (!business.selectable ||
        !field.stateFieldAllowed ||
        field.bound ||
        field.boundDefinitionId))
  )
    throw new Error('业务或状态字段不可用，请刷新流程设计目录');
  if (args.mapping !== undefined && (base || !field.manualMappingRequired))
    throw new Error('固定或已有状态映射不能修改');
  const binding: WorkflowStateBinding = base?.businessBinding ?? {
    businessEntityKey: business.entityKey,
    stateField: field.key,
    stateType:
      field.type === 'integer'
        ? 'integer'
        : field.type === 'enum'
          ? 'enum'
          : 'string',
    stateMapping:
      args.mapping !== undefined
        ? manualStates(args.mapping, field.type === 'integer')
        : (field.options ?? []),
  };
  if (!binding.stateMapping.length)
    throw new Error('请先在流程设计页配置业务状态映射');
  const name = base?.name ?? String(args.name ?? '').trim();
  if (!name || name.length > 128 || /[\r\n<>]/.test(name))
    throw new Error('请提供有效流程名称');
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(args.steps));
  } catch {
    throw new Error('步骤须为 JSON 数组字符串');
  }
  if (!Array.isArray(parsed) || !parsed.length || parsed.length > 10)
    throw new Error('请指定 1 至 10 个步骤');
  const items = parsed.map((v) => {
    const item = agentObject(v);
    agentExactKeys(item, fields);
    return item;
  });
  const candidates = items.some(
    (i) => i.ids !== undefined || i.copy !== undefined,
  )
    ? await users()
    : [];
  const labels = new Map<string, string>();
  function people(input: unknown) {
    if (
      !Array.isArray(input) ||
      input.length > 10 ||
      new Set(input).size !== input.length
    )
      throw new Error('指定人员须为不重复的 ID 数组，最多10人');
    return input.map((raw) => {
      const id = agentId(raw, '人员');
      const user = candidates.find((person) => person.id === id);
      if (!user) throw new Error('人员不在当前可选范围内，请在设计器中核对');
      labels.set(id, user.name);
      return id;
    });
  }
  const draft = base
    ? designer.cloneTaskGraph(base)
    : designer.createTaskGraph(binding, processKey, name);
  const patch = items.some((item) => item.node !== undefined);
  let design: WorkflowTaskGraph;
  if (patch) {
    if (
      !base ||
      new Set(items.map((i) => i.node)).size !== items.length ||
      args.approved !== undefined ||
      args.rejected !== undefined
    )
      throw new Error(
        '请指定已有版本和不重复的人工节点，局部调整不能改变结果状态',
      );
    for (const item of items) {
      agentExactKeys(item, [
        'node',
        'ids',
        'copy',
        'notify',
        'deadline',
        'reminder',
      ]);
      const node = draft.nodes.find(
        (n) => n.type === 'userTask' && n.id === item.node,
      );
      if (!node) throw new Error('人工节点不存在');
      if (item.ids !== undefined) {
        const ids = people(item.ids);
        if (
          !ids.length ||
          node.approverResolver ||
          node.candidateGroups?.length ||
          ids.length !== node.candidateUsers?.length
        )
          throw new Error('仅能等量替换指定审批人');
        node.candidateUsers = ids;
      }
      extras(node, item, people);
    }
    design = draft;
  } else {
    const steps = items.map((item): ApprovalStep => {
      const kind = item.kind ?? 'person';
      if (
        kind !== 'manager' &&
        kind !== 'departmentHead' &&
        kind !== 'person' &&
        kind !== 'all' &&
        kind !== 'any'
      )
        throw new Error('不支持的审批人类型');
      const level = item.level;
      if (
        level !== undefined &&
        (typeof level !== 'number' ||
          !['manager', 'departmentHead'].includes(kind))
      )
        throw new Error('仅上级或部门负责人可指定层级');
      return {
        kind,
        level,
        ids: people(item.ids ?? []),
        criteria: criteria(item.when, business, binding.stateField),
      };
    });
    const stateValue = (input: unknown) => {
      if (input === undefined) return;
      const option = binding.stateMapping.find(
        (o) => String(o.value) === input,
      );
      if (!option) throw new Error('结果状态未登记');
      return option.value;
    };
    design = designer.buildApprovalPlan(draft, {
      steps,
      mode:
        args.approved === undefined && args.rejected === undefined
          ? 'linked'
          : 'update',
      approved: stateValue(args.approved),
      rejected: stateValue(args.rejected),
    });
    items.forEach((item, i) =>
      extras(
        design.nodes.find((n) => n.id === 'review_' + (i + 1))!,
        item,
        people,
      ),
    );
  }
  const errors = designer.validateTaskGraph(design);
  if (errors.length) throw new Error(errors.join('；'));
  let versionNo = 1;
  if (previous) {
    for (let pageIndex = 1; ; pageIndex++) {
      const page = await versions.list({
        workflowDefinitionId: previous.workflowDefinitionId,
        pageIndex,
        pageSize: 50,
      });
      if (
        page.items.some(
          (v) => v.workflowDefinitionId !== previous.workflowDefinitionId,
        )
      )
        throw new Error('版本归属错误');
      for (const entry of page.items)
        versionNo = Math.max(versionNo, (entry.versionNo ?? 0) + 1);
      if (page.items.length < 50 || pageIndex * 50 >= (page.totals ?? Infinity))
        break;
    }
  }
  return {
    design,
    versionNo,
    version,
    lock: previous?.optimisticLock,
    definitionId: previous?.workflowDefinitionId,
    summary: items
      .map((item, index) => summary(item, index, labels))
      .join('\n'),
    patch,
  };
}

const properties = {
  versionId: text,
  name: text,
  entity: { ...text, maxLength: 512 },
  state: text,
  mapping: { ...text, maxLength: 2000 },
  approved: text,
  rejected: text,
  steps: { ...text, maxLength: 3500 },
};
const available = () => readable() && agentPermission(versions, 'create');
const access = () =>
  [context(), available(), agentPermission(definitions, 'createBound')].join(
    '|',
  );

export const workflowDesignSkills: AgentSkill[] = [
  {
    id: 'com.levin.oak.base.workflow.designCatalog',
    nextSkill: 'com.levin.oak.base.workflow.designDraft',
    subject: '工作流设计',
    permission: '流程设计查询',
    sourceBindings: [
      ...agentServiceBindings(definitions, 'businessObjects'),
      ...agentServiceBindings(versions, 'list', 'retrieve'),
      ...agentServiceBindings(userService, 'list'),
    ],
    available: directory,
    risk: 'read',
    maxRecords: 20,
    description:
      '每次只查一类：空参数查业务对象，entity 查状态和条件字段，people=true 仅查审批人。definitionId 查版本列表；按保存回执中的 versionId 查实际版本、节点、可见审批人及可还原的审批条件，不得用业务对象标识替代。page从1开始。',
    inputSchema: {
      required: [],
      properties: {
        entity: { ...text, maxLength: 512 },
        people: { type: 'boolean' },
        definitionId: text,
        versionId: text,
        page: { type: 'integer', minimum: 1, maximum: 500 },
      },
    },
    async execute(args) {
      agentExactKeys(args, [
        'entity',
        'people',
        'definitionId',
        'versionId',
        'page',
      ]);
      const ctx = context();
      const page = Number(args.page ?? 1);
      if (!directory() || !Number.isInteger(page) || page < 1 || page > 500)
        throw new Error('无目录权限或页码无效');
      let items: unknown[];
      if (args.people) items = await users();
      else if (args.definitionId || args.versionId) {
        if (!readable()) throw new Error('无版本查询权限');
        if (args.versionId) {
          const versionId = agentId(args.versionId, '版本');
          const version = await versions.retrieve({ id: versionId });
          if (
            version.id !== versionId ||
            !version.workflowDefinitionId ||
            (args.definitionId &&
              version.workflowDefinitionId !== args.definitionId)
          )
            throw new Error('版本归属错误');
          const graph = version.lowflowDefinition;
          if (graph?.schemaVersion !== 5)
            throw new Error('仅支持第五版任务流程');
          const { quickApprovalSettings, approvalRouteCriteria } =
            await import('@levin/bpm-designer');
          const plan = quickApprovalSettings(graph);
          // 只返回当前人员目录中可见的候选人，不将流程全图或用户其他属性传给模型。
          const visible = agentPermission(userService, 'list')
            ? await users()
            : [];
          const labels = new Map(visible.map((u) => [u.id, u.name]));
          items = graph.nodes
            .filter((n) => n.type === 'userTask')
            .map((node, index) => ({
              definitionId: version.workflowDefinitionId,
              versionId,
              versionNo: version.versionNo,
              lifecycle: version.lifecycle,
              entity: graph.businessBinding.businessEntityKey,
              state: graph.businessBinding.stateField,
              id: node.id,
              name: node.name,
              step: plan ? index + 1 : undefined,
              approvers: (node.candidateUsers ?? [])
                .filter((id) => labels.has(id))
                .map((id) => ({ id, name: labels.get(id) })),
              candidateCount: node.candidateUsers?.length ?? 0,
              criteria: approvalRouteCriteria(graph, node.id),
              deadlineMinutes: node.deadlineMinutes,
              reminderMinutes: node.reminderMinutes,
              channels: node.notifications?.map((n) => n.channels),
            }));
        } else {
          const list = await versions.list({
            workflowDefinitionId: agentId(args.definitionId, '定义'),
            pageIndex: page,
            pageSize: 20,
          });
          if (
            list.items.some(
              (item) => item.workflowDefinitionId !== args.definitionId,
            )
          )
            throw new Error('版本归属错误');
          items = list.items.map(({ id, lifecycle, versionNo }) => ({
            definitionId: args.definitionId,
            versionId: id,
            id,
            lifecycle,
            versionNo,
          }));
        }
        if (!readable()) throw new Error('版本权限已变化');
      } else {
        const directory = await definitions.businessObjects();
        items = args.entity
          ? (directory
              .find((b) => b.entityKey === args.entity)
              ?.fields.filter((f) => f.stateFieldAllowed || f.conditionAllowed)
              .map((f) => ({
                key: f.key,
                title: f.title,
                type: f.type,
                condition: f.conditionAllowed,
                state: f.stateFieldAllowed,
                manualMappingRequired: f.manualMappingRequired,
                bound: f.boundDefinitionId,
                options: f.stateFieldAllowed
                  ? f.options?.slice(0, 20)
                  : undefined,
              })) ?? [])
          : directory.map(({ entityKey, title, selectable }) => ({
              entityKey,
              title,
              selectable,
            }));
      }
      if (!directory() || ctx !== context())
        throw new Error('流程授权范围已变化');
      const data =
        args.definitionId && !args.versionId && !args.people
          ? items.slice(0, 20)
          : items.slice(20 * (page - 1), 20 * page);
      const category = args.people
        ? '审批候选人'
        : args.versionId
          ? '人工节点'
          : args.definitionId
            ? '流程版本'
            : args.entity
              ? '业务字段'
              : '业务对象';
      return { source: '流程目录 · ' + category, count: data.length, data };
    },
  },
  {
    id: 'com.levin.oak.base.workflow.designDraft',
    subject: '工作流设计',
    permission: '创建流程草稿',
    available,
    risk: 'confirm',
    writeKey: (args) =>
      JSON.stringify([args.entity, args.state, args.name, args.versionId]),
    taskWrite: () => true,
    maxRecords: 1,
    sourceBindings: [
      ...agentServiceBindings(definitions, 'businessObjects', 'createBound'),
      ...agentServiceBindings(versions, 'create', 'list', 'retrieve'),
      ...agentServiceBindings(userService, 'list'),
    ],
    description:
      '先用 designCatalog 分别查业务对象、字段和审批人，不得猜测 ID。新建流程传name、entity、state，禁止给固定状态传 mapping；仅手动状态需mapping为[{"label":"通过","value":1}]的JSON字符串。可传approved和rejected状态值。steps为JSON数组字符串，如[{"kind":"manager"},{"ids":["人员ID"],"when":{"amount":100},"copy":["抄送ID"],"notify":["Station"],"deadline":60,"reminder":10}]。kind可选person/all/any/manager/departmentHead。第2步起when数字≥或文本相等。修改已有版本传versionId，steps每项用node指定人工节点，按需替换ids/copy/notify/时限，另存草稿。空白版本可生成完整审批。',
    writeIntent: [
      '流程',
      '审批',
      '草稿',
      '设计',
      '调整',
      '修改',
      '配置',
      '创建',
      '新增',
    ],
    inputSchema: { required: ['steps'], properties },
    async preview(args) {
      agentExactKeys(args, Object.keys(properties));
      const input = { ...args };
      const before = access();
      const processKey =
        'workflow-' +
        (globalThis.crypto?.randomUUID?.() ??
          Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
      const plan = await prepare(input, processKey);
      if (before !== access()) throw new Error('流程授权范围已变化');
      const { design, versionNo } = plan;
      const binding = design.businessBinding;
      const verify = async () =>
        before === access() &&
        JSON.stringify(await prepare(input, processKey)) ===
          JSON.stringify(plan) &&
        before === access();
      const { definitionFingerprint } = await import('@levin/bpm-designer');
      let saved: string | undefined;
      let workflowDefinitionId = plan.definitionId;
      let expectedDesign: string | undefined;
      // 第一次提交和结果不明后的复查必须使用同一套判据，不能只看返回 ID。
      async function recheck() {
        if (
          !saved ||
          !workflowDefinitionId ||
          !expectedDesign ||
          before !== access()
        )
          return false;
        const actual = await versions.retrieve({ id: saved });
        return (
          before === access() &&
          actual.id === saved &&
          actual.workflowDefinitionId === workflowDefinitionId &&
          actual.versionNo === versionNo &&
          actual.lifecycle === 'Draft' &&
          !actual.flowableDeploymentId &&
          actual.lowflowDefinition?.schemaVersion === 5 &&
          definitionFingerprint(actual.lowflowDefinition) === expectedDesign
        );
      }
      return {
        source,
        finishAfterVerification: true,
        description:
          '将' +
          (plan.definitionId ? '从版本 ' + plan.version + ' 另存' : '新建') +
          '《' +
          design.name +
          '》第 ' +
          versionNo +
          ' 版草稿，业务 ' +
          binding.businessEntityKey +
          ' / ' +
          binding.stateField +
          '。\n' +
          (plan.patch
            ? '仅替换指定节点的对应字段。'
            : args.approved === undefined
              ? '仅记录审批结果。'
              : '通过写入 ' +
                args.approved +
                '，驳回写入 ' +
                args.rejected +
                '。') +
          (args.mapping
            ? '状态映射 ' +
              binding.stateMapping
                .map((o) => o.label + '=' + o.value)
                .join('、')
            : '') +
          '\n' +
          plan.summary +
          '\n原版本保留，需进入流程设计核对、试跑并另行发布。',
        recheck,
        async execute() {
          if (!(await verify()))
            throw new Error('流程、版本、人员或权限已变化，请重新预览');

          if (!workflowDefinitionId) {
            const wait = useAuthStore().captureSessionGuard();
            const created = await definitions.createBound({
              name: design.name,
              businessEntityKey: binding.businessEntityKey,
              stateField: binding.stateField,
              stateMapping: binding.stateMapping,
              processKey,
            });
            workflowDefinitionId = created.id;
            await wait();
            const actual =
              created.genericBusinessContract?.bindingSnapshot ??
              created.bindingSnapshot;
            if (
              !workflowDefinitionId ||
              created.processKey !== processKey ||
              !actual ||
              actual.businessEntityKey !== binding.businessEntityKey ||
              actual.stateField !== binding.stateField ||
              actual.stateMapping.length !== binding.stateMapping.length ||
              actual.stateMapping.some(
                (o, i) =>
                  o.value !== binding.stateMapping[i]?.value ||
                  o.label !== binding.stateMapping[i]?.label,
              )
            )
              throw new Error(
                '已创建定义，绑定需在流程设计中核实，请勿重复创建',
              );
            design.businessBinding = actual;
          }
          if (!available() || before !== access())
            throw new Error('授权已变化，请核对流程设计列表');
          try {
            expectedDesign = definitionFingerprint(design);
            saved = await versions.create({
              workflowDefinitionId,
              versionNo,
              lowflowDefinition: design,
            });
            if (!(await recheck())) throw new Error('请核实版本');
          } catch {
            throw new Error(
              '流程定义已存在，草稿创建结果待核实。请到流程设计查看版本，请勿重复提交。',
            );
          }
          return (
            '已核实《' +
            design.name +
            '》第 ' +
            versionNo +
            ' 版草稿。已按版本读回，状态 Draft，无部署标识，业务绑定、节点及连线与提交设计一致。' +
            '\ndefinitionId=' +
            workflowDefinitionId +
            '，versionId=' +
            saved +
            '。如需查询节点与条件，请用此 versionId。'
          );
        },
      };
    },
  },
];
