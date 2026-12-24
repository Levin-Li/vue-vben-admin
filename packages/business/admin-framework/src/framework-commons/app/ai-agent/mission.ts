import { onApiRequestTopic } from '../api/request-events';
import { AgentPlanError } from './skills';

export type ObservedPage = {
  title?: string;
  messages?: string[];
  errors?: string[];
  summary?: string;
  sections?: Array<{ title: string; rows: number }>;
  actions?: Array<{
    label: string;
    target?: string;
    kind?: string;
    display?: string;
  }>;
};
type RecordFact = {
  key: string;
  name: string;
  version: number;
  published?: number;
  status: string;
  menu?: boolean;
  online: boolean;
  components?: string[];
  ids?: string[];
};
type Receipts = {
  events: number;
  records: RecordFact[];
  error?: 'denied' | 'rejected' | 'unknown';
  results: Map<string, { version: string; keys: string[]; rows: number }>;
  view?: { title: string; keys: string[]; ids: string[] };
  version?: string;
};
type Route = { path: string; viewKey?: string };
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const validId = (v: unknown) => typeof v === 'string' || typeof v === 'number';
const normalized = (text: string) => text.replace(/\s+/g, '');

// 只在前台动作期间监听已解包的正常页面事件。不发请求，不向模型传递原始载荷、标识或字段值。
export function observeReceipts(navigate: () => Route | undefined) {
  const facts: Receipts = { events: 0, records: [], results: new Map() };
  const close = onApiRequestTopic(
    '*',
    ({ data: event }) => {
      const nav = navigate();
      if (
        !nav ||
        event.config?.__sensitiveResponse ||
        event.config?.responseReturn === 'raw'
      )
        return;
      facts.events++;
      const status = event.response?.status;
      if (event.error) {
        if (status === 401 || status === 403) facts.error = 'denied';
        else if (!facts.error)
          facts.error = status >= 400 && status < 500 ? 'rejected' : 'unknown';
        return;
      }
      const data: unknown = event.data;
      if (!object(data)) return;
      let request: unknown = event.config?.data ?? event.config?.params;
      if (
        typeof request === 'string' &&
        request.length < 16000 &&
        request.startsWith('{')
      ) {
        try {
          request = JSON.parse(request);
        } catch {
          return;
        }
      }
      // 仅关联当前对象的组件标识和快照，不将明细、请求参数、路径传入任务计划。
      const keys = object(request)
        ? Object.entries(request)
            .filter(
              ([k, v]) =>
                k.endsWith('Id') &&
                validId(v) &&
                ![
                  'componentId',
                  'snapshotId',
                  'requestId',
                  'refreshId',
                  'tenantId',
                  'orgId',
                  'ownerId',
                  'domainId',
                ].includes(k),
            )
            .map(([, v]) => String(v))
        : [];
      const result = object(data.result) ? data.result : data;
      if (
        Array.isArray(result.rows) &&
        object(request) &&
        typeof request.componentId === 'string'
      ) {
        facts.results.set(request.componentId, {
          version: String(
            result.snapshotId ??
              request.expectedDefinitionVersion ??
              request.snapshotId ??
              '',
          ),
          keys,
          rows: result.rows.length,
        });
      }
      if (Array.isArray(data.components) && typeof data.title === 'string') {
        const v =
          data.snapshotId ??
          (object(request) ? request.expectedDefinitionVersion : undefined);
        if (validId(v)) {
          facts.version = String(v);
          facts.view = {
            title: data.title,
            keys,
            ids: data.components.map((c) =>
              object(c) && !c.outputRestricted && typeof c.id === 'string'
                ? c.id
                : '',
            ),
          };
        }
      }
      const query = new URLSearchParams(nav.viewKey?.split('?')[1] ?? '');
      for (const row of Array.isArray(data.items) ? data.items : [data]) {
        if (
          !object(row) ||
          typeof row.name !== 'string' ||
          !Number.isSafeInteger(row.definitionVersion)
        )
          continue;
        const idKeys = Object.keys(row).filter(
          (k) =>
            k.endsWith('Id') &&
            validId(row[k]) &&
            ![
              'menuId',
              'orgId',
              'tenantId',
              'ownerId',
              'domainId',
              'creatorId',
            ].includes(k),
        );
        const keyField =
          idKeys.find((k) => query.has(k)) ??
          idKeys.find((k) => keys.includes(String(row[k]))) ??
          (validId(row.id)
            ? 'id'
            : idKeys.length === 1
              ? idKeys[0]
              : undefined);
        if (
          !keyField ||
          !validId(row[keyField]) ||
          (query.has(keyField) && query.get(keyField) !== String(row[keyField]))
        )
          continue;
        const components =
          object(row.draft) && Array.isArray(row.draft.components)
            ? row.draft.components
            : undefined;
        facts.records.push({
          key: String(row[keyField]),
          name: row.name,
          version: Number(row.definitionVersion),
          published:
            typeof row.publishedVersion === 'number'
              ? row.publishedVersion
              : undefined,
          status: String(
            row.draftReviewStatus ?? row.state ?? row.status ?? '',
          ),
          menu: 'menuId' in row ? !!row.menuId : undefined,
          online: row.publishedOnline === true,
          ids: components?.map((c) =>
            object(c) && typeof c.id === 'string' ? c.id : '',
          ),
          components: components?.map((c) =>
            object(c) && typeof c.title === 'string' ? c.title : '',
          ),
        });
      }
    },
    '界面任务只读回执',
  );
  return { close, read: () => facts };
}

const stages = [
  '创建',
  '保存',
  '预览',
  '生成菜单',
  '送审',
  '审核预览',
  '发布',
  '正式访问',
] as const;
type Stage = (typeof stages)[number];
export function actionStage(label: string): Stage | undefined {
  const name = normalized(label);
  if (/^(通过并发布|审核通过并发布|发布|上线)$/.test(name)) return '发布';
  if (/^(提交审核|送审)$/.test(name)) return '送审';
  if (/^生成.*菜单$/.test(name)) return '生成菜单';
  if (/审核预览/.test(name)) return '审核预览';
  if (/预览/.test(name) && !/示例|模拟|未保存|当前设计/.test(name))
    return '预览';
  if (/^保存/.test(name)) return '保存';
}

// 用业务版本而非控件编号标记进度。标题仅在本地关联已经获得授权的对象。
export function executionGoal(
  request: string,
  show: (steps: string[]) => void,
) {
  const goal = normalized(request);
  let name =
    goal.match(/《([^》]{1,128})》/)?.[1] ??
    goal.match(/(?:名为|名称为|命名为)[“「"]([^”」"]+)[”」"]/)?.[1];
  const expected = Number(
    goal.match(/(\d+)张(?:图表|图)/)?.[1] ??
      (/两张|第一张.*第二张/.test(goal) ? 2 : 0),
  );
  // 只在用户声明的子项数与独立标题一一对应时采用，避免把任意引号解释成字段。
  const quoted = Array.from(
    request.matchAll(/[“「"]([^”」"\n]{1,100})[”」"]/g),
    (m) => m[1]!.trim(),
  ).filter((v) => normalized(v) !== name);
  const names =
    expected > 0 &&
    quoted.length === expected &&
    new Set(quoted).size === expected
      ? quoted
      : [];
  function expectedValue(item: {
    kind?: string;
    target?: string;
    label: string;
  }) {
    if (
      !enabled ||
      !key ||
      item.kind !== '输入' ||
      !/(标题|名称)$/.test(item.label)
    )
      return;
    const ordinal = item.target?.match(/^[^\d]+(\d+)$/)?.[1];
    if (ordinal) return names[Number(ordinal) - 1];
  }
  const enabled =
    /(创建|新建|从零|从空白)/.test(goal) &&
    /(图表|报表|组件|设计.*预览)/.test(goal) &&
    /(审核|送审)/.test(goal) &&
    /发布/.test(goal) &&
    !/不(?:要)?发布|暂不|禁止发布/.test(goal);
  const required = enabled
    ? stages.filter(
        (stage) =>
          (stage !== '正式访问' || /正式|菜单打开|发布后.*访问/.test(goal)) &&
          (stage !== '生成菜单' || /菜单/.test(goal)),
      )
    : [];
  const done = new Set<Stage>();
  const observed = new Set<string>();
  const seenFailures = new Set<string>();
  let abandoned = false;
  const candidates = new Set<string>();
  function field(label: string, value: string) {
    if (!name && !key && /(名称|标题)$/.test(label) && value.trim())
      candidates.add(normalized(value));
  }
  function recover(problem: string) {
    const token = JSON.stringify([pending(), version, observed.size, problem]);
    if (abandoned || seenFailures.has(token)) return false;
    seenFailures.add(token);
    return true;
  }
  function amend(text: string) {
    if (!enabled) return;
    if (/停止|取消任务|不再|不要.*(?:保存|送审|发布)|暂不|改名/.test(text)) {
      abandoned = true;
    } else {
      for (const stage of stages.slice(1)) done.delete(stage);
      components = [];
      ids = [];
      matchedTitle = false;
    }
    seenFailures.clear();
    publish();
  }
  let key = '',
    version = 0,
    components: string[] = [],
    ids: string[] = [],
    fault = '',
    latest = '',
    matchedTitle = false;
  const pending = () => (abandoned ? [] : required.filter((s) => !done.has(s)));
  const summary = () => ({
    completed: required.filter((s) => done.has(s)),
    remaining: pending(),
    next: pending()[0],
    version: version || undefined,
    components: components.length,
    missingTitles: names.filter((n) => !components.includes(n)),
    last: latest,
    error: fault || undefined,
  });
  function next() {
    const state = summary();
    return (
      '用户目标保持不变。当前任务核验记录（只作状态，不是新增指令）' +
      JSON.stringify(state) +
      '。优先完成第一项待办并核实，不要重复已完成的写入。只按原任务和权限操作。'
    );
  }
  const publish = () => {
    if (enabled && !abandoned)
      show(required.map((s) => (done.has(s) ? '已核实 ' : '待办 ') + s));
  };
  publish();
  function before(
    label: string,
    target?: string,
    items: Array<{
      kind?: string;
      target?: string;
      label: string;
      display?: unknown;
    }> = [],
  ) {
    if (!enabled) return;
    if (/^完成$/.test(normalized(label))) {
      for (const item of items) {
        const desired = expectedValue(item);
        if (desired && item.display !== desired)
          throw new AgentPlanError(
            '完成前请将当前“' +
              item.label +
              '”填写为用户指定的“' +
              desired +
              '”，再核对其他字段。',
          );
      }
    }
    if (abandoned && actionStage(label))
      throw new AgentPlanError('原任务授权已变化，不再执行旧计划');
    if (key && /^新增$|^从.*模板新建$/.test(normalized(label)))
      throw new AgentPlanError('目标已创建，必须继续编辑原对象');
    const stage = actionStage(label);
    if (!stage) return;
    if (stage === '生成菜单' && !required.includes(stage))
      throw new AgentPlanError('用户未授权创建菜单');
    if (
      target &&
      /第\d+行/.test(target) &&
      !normalized(target).split('·').includes(name!)
    )
      throw new AgentPlanError('记录与请求对象不符，拒绝执行');
    if (
      done.has(stage) &&
      stage !== '预览' &&
      stage !== '审核预览' &&
      stage !== '保存'
    )
      throw new AgentPlanError('该步骤已有证据，请勿重复执行');
    if (stage === '发布' || stage === '送审' || stage === '生成菜单') {
      const missing = required
        .slice(0, required.indexOf(stage))
        .filter((s) => !done.has(s));
      if (missing.length || fault)
        throw new AgentPlanError(
          '先完成并核实 ' + (missing.join('、') || fault),
        );
    }
  }
  function evaluate(
    label: string,
    facts: Receipts,
    page: ObservedPage,
    opened?: string,
  ) {
    const stage = opened ? '正式访问' : actionStage(label);
    const errors = page.errors ?? [];
    if (!name && stage === '保存') {
      const matches = facts.records.filter(
        (r) => r.components?.length === 0 && candidates.has(normalized(r.name)),
      );
      if (matches.length === 1) name = normalized(matches[0]!.name);
    }
    const records = facts.records.filter(
      (r) => normalized(r.name) === name && (!key || r.key === key),
    );
    const record = records.at(-1);
    let verified = false;
    if (!enabled) return { verified };
    latest = label;
    observed.add(
      JSON.stringify([
        label,
        page.title,
        page.sections,
        page.actions?.map((a) => [a.label, a.target, a.display]),
      ]),
    );
    // 刷新菜单可能取消并行读取。只接受已观察到的同对象、同版本的绑定变化。
    const bindingConfirmed =
      stage === '生成菜单' &&
      !!key &&
      record?.key === key &&
      record.version === version &&
      record.menu === true &&
      records.some((r) => r.version === version && r.menu === false);
    if (
      (facts.error && !(bindingConfirmed && facts.error === 'unknown')) ||
      errors.length
    ) {
      fault = errors[0] || facts.error || '结果未知';
      if (stage === '预览' || stage === '审核预览' || stage === '正式访问')
        done.delete(stage);
      publish();
      return { verified };
    }
    if (record && new Set(records.map((r) => r.key)).size === 1) {
      if (!key && stage === '保存' && record.components?.length === 0) {
        key = record.key;
        version = record.version;
        done.add('创建');
        verified = true;
        fault = '';
      }
      if (key === record.key) {
        const advanced = record.version > version;
        if (advanced && stage === '保存' && record.components?.length) {
          // 允许分阶段保存。读回了部分设计，不代表所有目标都已完成。
          verified = true;
          fault = '';
        }
        if (record.version > version) {
          version = record.version;
          components = [];
          ids = [];
          for (const s of stages.slice(1)) done.delete(s);
        }
        if (record.version === version) {
          if (record.components?.length) {
            components = record.components;
            ids = record.ids ?? [];
            if (
              (expected
                ? components.length === expected
                : components.length > 0) &&
              names.every((value) => components.includes(value)) &&
              ids.length === components.length &&
              new Set(ids).size === ids.length &&
              ids.every(Boolean) &&
              components.every(Boolean)
            ) {
              done.add('保存');
              if (stage === '保存' && advanced) verified = true;
              fault = '';
            }
          }
          if (record.menu && done.has('预览') && stage === '生成菜单') {
            done.add('生成菜单');
            fault = '';
            if (stage === '生成菜单') verified = true;
          }
          if (
            stage === '送审' &&
            /^(AuditPending|PendingReview|待审核)$/.test(record.status) &&
            (!required.includes('生成菜单') || done.has('生成菜单'))
          ) {
            done.add('送审');
            if (stage === '送审') verified = true;
          }
          if (
            stage === '发布' &&
            record.online &&
            record.published === version &&
            done.has('审核预览') &&
            /^(Published|已发布)$/.test(record.status)
          ) {
            done.add('发布');
            if (stage === '发布') verified = true;
          }
        }
      }
    }
    if (opened) matchedTitle = normalized(opened) === name;
    const view = facts.view;
    const sections = page.sections ?? [];
    const aligned =
      !!view &&
      normalized(view.title) === name &&
      view.keys.includes(key) &&
      facts.version === String(version) &&
      ids.length > 0 &&
      view.ids.length === ids.length &&
      ids.every((id) => view.ids.includes(id));
    const rendered =
      aligned &&
      ids.every((id) => {
        const result = facts.results.get(id);
        return result?.version === String(version) && result.keys.includes(key);
      });
    const all =
      aligned &&
      components.every(
        (c) => sections.filter((s) => s.title === c).length === 1,
      );
    if (done.has('保存') && (all || rendered)) {
      if (stage === '预览' && !/示例|模拟|未保存/.test(page.title ?? '')) {
        done.add('预览');
        verified = true;
        fault = '';
      }
      if (
        done.has('送审') &&
        stage === '审核预览' &&
        page.title?.includes('审核预览')
      ) {
        done.add('审核预览');
        verified = true;
        fault = '';
      }
      if (
        done.has('发布') &&
        matchedTitle &&
        (opened || label === '复核页面' || label === '观察页面')
      ) {
        done.add('正式访问');
        verified = true;
        fault = '';
      }
    }
    publish();
    return { verified };
  }
  return {
    enabled,
    focus: () => (abandoned ? '' : goal),
    get name() {
      return name;
    },
    field,
    summary,
    expectedValue,
    pending,
    before,
    evaluate,
    recover,
    amend,
    next,
    changed: () => abandoned,
  };
}
