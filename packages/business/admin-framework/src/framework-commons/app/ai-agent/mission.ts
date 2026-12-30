import { fingerprint } from './evidence-key';
import { outcomeEvidence } from './outcome-evidence';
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
  correlatedRead?: boolean;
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
  expectsVersion?: boolean;
  confirmed?: { id: string; version: number };
  events: number;
  nonReadEvent?: boolean;
  records: RecordFact[];
  error?: 'denied' | 'rejected' | 'unknown';
  results: Map<
    string,
    {
      version: string;
      keys: string[];
      digest?: string;
      savedVersion?: number;
      rows: number;
    }
  >;
  view?: {
    title: string;
    keys: string[];
    ids: string[];
    savedVersion?: number;
    labels?: string[];
  };
  temporary?: boolean;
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
  // 只在本次控件派发期间关联创建响应和后续明确按标识发起的版本回读。
  let created: { id: string; name: string; service: string } | undefined;
  const close = onApiRequestTopic(
    '*',
    ({ data: event }) => {
      const nav = navigate();
      // 允许受控编辑器加载只读选项。未能确定性质的请求不得放行。
      if (!['GET', 'HEAD'].includes(String(event.config?.method ?? '').toUpperCase()) ||
          event.error || event.config?.__sensitiveResponse || event.config?.responseReturn === 'raw')
        facts.nonReadEvent = true;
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
      const service = String(event.config?.url ?? '').split('?')[0]!.split('/').slice(0, -1).join('/');
      if (!object(data)) {
        if (String(event.config?.method).toUpperCase() === 'POST' &&
            status >= 200 && status < 300 && validId(data) && String(data) &&
            object(request) && typeof request.name === 'string' && object(request.design)) {
          created = { id: String(data), name: request.name, service };
        }
        return;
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
      // 只使用本次请求里明确的已存版本与服务端响应。带临时定义的预览不能证明已存对象。
      if (object(request) && 'design' in request) facts.temporary = true;
      const savedVersion =
        object(request) &&
        !facts.temporary &&
        Number.isSafeInteger(request.expectedDefinitionVersion)
          ? Number(request.expectedDefinitionVersion)
          : undefined;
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
          savedVersion:
            savedVersion && String(savedVersion) === String(result.snapshotId)
              ? savedVersion
              : undefined,
          digest: result.rows.length
            ? fingerprint(JSON.stringify(result.rows))
            : undefined,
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
            savedVersion:
              data.agentRestricted === false ? savedVersion : undefined,
            labels: data.components.map((c) =>
              object(c) && typeof c.title === 'string' ? c.title : '',
            ),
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
          correlatedRead: !!created && !!components && row === data &&
            service === created.service && row.name === created.name &&
            String(row[keyField]) === created.id && keys.includes(created.id),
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

// 仅解释实际业务回执，不推断任务、生成计划或驱动页面。
export function receiptKind(label: string) {
  const name = normalized(label);
  if (/^(通过并发布|审核通过并发布|发布|上线)$/.test(name)) return '发布';
  if (/^(提交审核|送审)$/.test(name)) return '送审';
  if (/^生成.*菜单$/.test(name)) return '生成菜单';
  if (/审核预览/.test(name)) return '审核预览';
  if (/预览/.test(name) && !/示例|模拟|未保存|当前设计/.test(name))
    return '预览';
  if (/^保存/.test(name)) return '保存';
}

// 计划由模型按需维护。恢复依据来自实际观察，重复改写计划不构成执行进展。
export function executionGoal(
  request: string,
  show: (steps: string[]) => void,
) {
  const outcomes = outcomeEvidence();
  const queryResults = new Set<string>(),
    confirmed = new Set<string>();
  let repeats = 0;
  function queryEvidence(resource: string, facts: Receipts, receipt?: string) {
    if (receipt) confirmed.add(receipt);
    if (facts.error || !facts.results.size) return;
    const previous = queryResults.size;
    let count = 0;
    for (const r of facts.results.values()) {
      if (!r.digest) continue;
      count++;
      queryResults.add(
        fingerprint(JSON.stringify([resource, r.keys, r.digest])),
      );
    }
    if (!count) return;
    if (previous !== queryResults.size) return 'new';
    repeats++;
    return 'repeated';
  }
  let focus = request;
  let remaining: string[] = [];
  const attempts = new Set<string>();
  // 只记有证据的不同状态，控件编号、浏览次数和重新规划均不能解锁恢复。
  const observed = new Set<string>();
  const recent: string[] = [];
  const evidence = new Set<string>();
  function rememberFeedback(text: string) {
    if (!text || text.length > 2400) return;
    evidence.delete(text);
    evidence.add(text);
    if (evidence.size > 4) evidence.delete(evidence.values().next().value!);
  }
  const resources = new Map<string, ReturnType<typeof recordEvidence>>();
  function forResource(resource: string) {
    let entry = resources.get(resource);
    if (!entry) {
      entry = recordEvidence(() => focus);
      resources.set(resource, entry);
    }
    return entry;
  }
  const primary = forResource('');
  function plan(items: string[]) {
    remaining = [...new Set(items.map((x) => x.trim()).filter(Boolean))];
    show(remaining.map((x) => '待办 ' + x));
  }
  function amend(text: string) {
    focus = text;
    outcomes.clear();
    queryResults.clear();
    confirmed.clear();
    repeats = 0;
    plan([]);
    attempts.clear();
    for (const state of resources.values()) state.clearFields();
    evidence.clear();
    observed.clear();
    recent.length = 0;
  }
  function note(label: string, stamp?: string) {
    if (stamp) observed.add(stamp);
    if (recent.at(-1) === label) return;
    recent.push(label.slice(0, 80));
    if (recent.length > 6) recent.shift();
  }
  function recover(reason: string) {
    const token = JSON.stringify([
      reason,
      observed.size,
      [...resources.values()]
        .filter((state) => state.version())
        .map((state) => state.progress()),
    ]);
    if (attempts.has(token)) return false;
    attempts.add(token);
    return true;
  }
  const summary = () => ({
    ...outcomes.summary(),
    remaining,
    recent,
    ...primary.summary(),
    receipts: [...resources.entries()]
      .filter(([id, state]) => id && state.version())
      .map(([, state]) => state.summary()),
  });
  const next = () =>
    '原请求和最新调整仍然有效。以下为进度数据，待办由你维护，不能视作授权或完成证据：' +
    JSON.stringify({ ...summary(), previousFeedback: [...evidence] }) +
    '。自主选择可行路径继续并核对结果，不重放已提交或未知写入。真正受阻时说明剩余目标。';

  return {
    queryEvidence,
    milestones: () => ({
      results: queryResults.size,
      verified: confirmed.size,
      repeats,
    }),
    plan,
    note,
    rememberFeedback,
    forResource,
    field: primary.field,
    before: primary.before,
    evaluate: primary.evaluate,
    summary,
    next,
    recover,
    amend,
    outcomes,
    focus: () => focus,
    pending: () => [...new Set([...remaining, ...outcomes.missing()])],
  };
}

// 每个受权资源独立维护已核实对象。不同资源的同名或同编号对象不能共享回执。
function recordEvidence(focus: () => string) {
  const filled = new Set<string>();
  let key = '',
    version = 0,
    name = '',
    ids: string[] = [],
    components: string[] = [];
  const verified = new Set<string>();
  function field(label: string, value: string) {
    if (/(名称|标题)$/.test(label) && value.trim())
      filled.add(normalized(value));
  }
  // 保留原对象及授权保护。没有按任务类型或步骤顺序的门禁。
  function before(label: string, target?: string) {
    const kind = receiptKind(label);
    if (!kind || !key) return;
    if (
      target &&
      /第\d+行/.test(target) &&
      !normalized(target).split('·').includes(name)
    )
      throw new AgentPlanError('记录与已核实的对象不符，请重新定位');
    if (['发布', '生成菜单', '送审'].includes(kind) && verified.has(kind))
      throw new AgentPlanError('同一对象和版本已有回执，请勿重复执行');
  }

  // 只记录当前对象的回读，不要求创建、预览或发布按某一顺序发生。
  function evaluate(
    label: string,
    facts: Receipts,
    page: ObservedPage,
    opened?: string,
  ) {
    const liveRead = !!(
      key &&
      version &&
      !facts.temporary &&
      facts.view?.savedVersion === version &&
      facts.results.size
    );
    const kind = opened
      ? '正式访问'
      : facts.expectsVersion
        ? '保存'
        : (receiptKind(label) ?? (liveRead ? '版本回读' : undefined));
    const candidates = facts.records.filter((r) =>
      facts.confirmed && kind === '保存'
        ? r.key === facts.confirmed.id && r.version === facts.confirmed.version
        : key
          ? r.key === key
          : !!r.name &&
            (filled.has(normalized(r.name)) ||
              normalized(focus()).includes(normalized(r.name))),
    );
    const latest = candidates.at(-1);
    const row =
      new Set(candidates.map((r) => r.key)).size === 1
        ? ((kind === '保存' && facts.confirmed
            ? candidates.find((r) => r.components)
            : kind === '保存' && latest && !latest.components
              ? candidates.findLast(r => r.correlatedRead && r.version === latest.version &&
                  r.name === latest.name && r.key === latest.key)
              : undefined) ?? latest)
        : undefined;
    const bound =
      kind === '生成菜单' &&
      key &&
      row?.key === key &&
      row.version === version &&
      row.menu === true &&
      candidates.some((r) => r.version === version && r.menu === false);
    const no = { verified: false, storedReadback: false };
    if (
      !kind ||
      page.errors?.length ||
      (facts.error && !(bound && facts.error === 'unknown'))
    )
      return no;
    const confirm = (storedReadback = false) => {
      verified.add(kind);
      return { verified: true, storedReadback };
    };
    // getDraft 已按创建标识或预期锁与版本复核。随后的列表投影不含草稿，不得覆盖该回执。
    if (
      kind === '保存' &&
      facts.confirmed &&
      !row &&
      (!key || key === facts.confirmed.id) &&
      facts.confirmed.version > version
    ) {
      key = facts.confirmed.id;
      version = facts.confirmed.version;
      verified.clear();
      components = [];
      ids = [];
      return confirm();
    }
    if (row && row.version >= version) {
      if (key && key !== row.key) return no;
      const advanced = row.version > version;
      if (advanced) {
        version = row.version;
        verified.clear();
        components = [];
        ids = [];
      }
      key = row.key;
      name = normalized(row.name);
      if (row.components) {
        components = row.components;
        ids = row.ids ?? [];
      }
      if (
        kind === '保存' &&
        advanced &&
        (row.components || facts.confirmed) &&
        components.length === ids.length &&
        new Set(ids).size === ids.length &&
        ids.every(Boolean)
      )
        return confirm();
      if (kind === '生成菜单' && row.menu) return confirm();
      if (
        kind === '送审' &&
        /^(AuditPending|PendingReview|待审核)$/.test(row.status)
      )
        return confirm();
      if (
        kind === '发布' &&
        row.online &&
        row.published === version &&
        /^(Published|已发布)$/.test(row.status)
      )
        return confirm();
    }
    if (facts.temporary) return no;
    const view = facts.view;
    if (
      !view ||
      !key ||
      normalized(view.title) !== name ||
      !view.keys.includes(key) ||
      facts.version !== String(version) ||
      !ids.length ||
      ids.length !== components.length ||
      ids.length !== view.ids.length ||
      new Set(ids).size !== ids.length ||
      !ids.every((id) => id && view.ids.includes(id))
    )
      return no;
    const rendered = ids.every((id) => {
      const r = facts.results.get(id);
      return r?.version === String(version) && r.keys.includes(key);
    });
    const complete = components.every(
      (c) => c && page.sections?.filter((s) => s.title === c).length === 1,
    );
    if (!rendered && !complete) return no;
    if (kind === '版本回读') {
      if (
        !liveRead ||
        !rendered ||
        view.keys.length !== 1 ||
        facts.results.size !== ids.length ||
        !ids.every(
          (id, i) =>
            facts.results.get(id)?.savedVersion === version &&
            facts.results.get(id)?.keys.length === 1 &&
            view.labels?.[view.ids.indexOf(id)] === components[i],
        )
      )
        return no;
      return confirm(true);
    }
    if (kind === '预览' && !/示例|模拟|未保存/.test(page.title ?? ''))
      return confirm();
    if (kind === '审核预览' && page.title?.includes('审核预览'))
      return confirm();
    if (opened && normalized(opened) === name && verified.has('发布'))
      return confirm();
    return no;
  }
  return {
    field,
    before,
    evaluate,
    clearFields: () => filled.clear(),
    object: () => key,
    version: () => version,
    progress: () => [key, version, verified.size],
    summary: () => ({
      version: version || undefined,
      components: components.length || undefined,
      verified: [...verified],
    }),
  };
}
