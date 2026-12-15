import type {
  ReportComponent,
  ReportGradient,
  ReportLayoutNode,
  ReportParameter,
  ReportSpacing,
} from '../../api/report-definition-management-service';

import { reactive } from 'vue';

/** 运行页只需要展示元数据，不能包含数据集关联或服务端查询配置。 */
export interface ReportRuntimePage {
  snapshotId?: string;
  global?: boolean;
  background: { color?: string; gradient?: ReportGradient; image?: string; imageFit?: 'COVER' | 'CONTAIN' | 'STRETCH' | 'TILE'; padding?: number; mode?: 'GRADIENT' | 'IMAGE' };
  components: Array<
    Pick<ReportComponent, 'background' | 'heightMode' | 'id' | 'position' | 'title' | 'titleSize' | 'tone' | 'showTable' | 'type' | 'spacing' | 'decoration'> & {
      columns: string[];
      outputRestricted?: boolean;
      serialQuery?: boolean;
      outputFieldIds?: null | string[];
      formats?: Array<{ kind: 'MONEY' | 'PLAIN' | 'QUANTITY'; unit?: null | string }>;
      parameterKeys?: string[];
      localParameters?: ReportParameter[];
      chartSelection?: { multiDimension: boolean; dimensions: Array<{ id: string; title: string; format: { kind: 'MONEY' | 'PLAIN' | 'QUANTITY'; unit?: null | string } }>; metrics: Array<{ id: string; title: string; format: { kind: 'MONEY' | 'PLAIN' | 'QUANTITY'; unit?: null | string } }>; defaultDimensions: string[]; defaultMetrics: string[]; requiredFields?: string[] };
    }
  >;
  layout: 'CANVAS' | 'GRID';
  layoutRows?: ReportLayoutNode[];
  filterLayout?: { label: 'TITLE' | 'PLACEHOLDER'; direction: 'VERTICAL' | 'HORIZONTAL'; flow?: 'WRAP' | 'SCROLL' };
  styleDefaults?: { layout?: ReportSpacing; chart?: ReportSpacing };
  parameters: ReportParameter[];
  title: string;
}

/** 仅裁剪预览的展示结构，保留原始绑定、强制条件、列顺序和组件标识。 */
export function datasetPreviewPage(page: ReportRuntimePage, saved: Pick<ReportComponent, 'id' | 'bindings'>[]): ReportRuntimePage {
  const ids = new Set(saved.map((item) => item.id));
  const components = page.components.filter((item) => ids.has(item.id));
  const visible = new Set(components.map((item) => item.id));
  const keys = new Set(saved.filter((item) => visible.has(item.id)).flatMap((item) => Object.values(item.bindings)));
  for (const item of components) for (const key of item.parameterKeys ?? []) keys.add(key);

  // 只复制仍含目标组件的分组，不在整页布局上原地删除节点。
  function branches(nodes: ReportLayoutNode[]): ReportLayoutNode[] {
    const selected: ReportLayoutNode[] = [];
    for (const node of nodes) {
      if (node.type === 'CHART') {
        if (visible.has(node.componentId)) selected.push(node);
      } else {
        const children = branches(node.children);
        if (children.length) selected.push({ ...node, children });
      }
    }
    return selected;
  }
  return {
    ...page, components,
    layoutRows: page.layoutRows && branches(page.layoutRows),
    // 旧版缺少整页必填标记时保留必填输入，避免旧接口等待无法填写的参数。
    parameters: page.parameters.filter((item) => (item.required && item.requiredForAll !== false) || keys.has(item.key)),
  };
}

export interface ReportRuntimeResult {
  snapshotId?: string;
  outputFieldIds?: null | string[];
  hasMore: boolean;
  rows: unknown[][];
}

export type ReportRuntimeQuery = (
  componentId: string,
  parameters: Readonly<Record<string, string>>,
  selection?: ReportFieldSelection,
) => Promise<ReportRuntimeResult>;

export interface ReportFieldSelection { dimensions: string[]; metrics: string[] }

export interface ReportComponentState {
  error: boolean;
  versionMismatch: boolean;
  loading: boolean;
  missingRequired?: boolean;
  result: null | ReportRuntimeResult;
}

/** 运行时状态仅管理展示；权限与参数范围由服务端每次查询检查。 */
export function createReportRuntime(page: ReportRuntimePage, query: ReportRuntimeQuery) {
  const state = reactive({
    components: {} as Record<string, ReportComponentState>,
    missingRequired: false,
    parameters: {} as Record<string, string>,
    localParameters: {} as Record<string, Record<string, string>>,
    selections: {} as Record<string, ReportFieldSelection>,
  });
  const allowed = new Set(page.parameters.map((parameter) => parameter.key));
  const globalKeys = new Set(page.parameters.filter((item) => item.requiredForAll).map((item) => item.key));
  // 查询与导出只提交当前组件使用的值。旧页面缺少依赖清单时继续传递整页输入。
  function componentParameters(component: ReportRuntimePage['components'][number], parameters = state.parameters) {
    const keys = component.parameterKeys;
    const shared = keys == null ? parameters : Object.fromEntries(Object.entries(parameters)
      .filter(([key]) => globalKeys.has(key) || keys.includes(key)));
    return Object.freeze({ ...shared, ...state.localParameters[component.id] });
  }
  const revisions = new Map<string, number>();
  let generation = 0, active = 0, disposed = false;
  let waiters: Array<() => void> = [];
  const wake = () => { const pending = waiters; waiters = []; pending.forEach((resolve) => resolve()); };
  // 同页需要目录的组件共用一个执行位置。等待期间不占用本地查询的并发额度。
  let serialActive = false;
  async function schedule<T>(serial: boolean, valid: () => boolean, work: () => Promise<T>): Promise<T | undefined> {
    while (!disposed && valid() && (active >= 4 || (serial && serialActive))) {
      await new Promise<void>((resolve) => waiters.push(resolve));
    }
    if (disposed || !valid()) return;
    active += 1;
    if (serial) serialActive = true;
    try { return await work(); }
    finally {
      active -= 1;
      if (serial) serialActive = false;
      wake();
    }
  }
  const empty = (): ReportComponentState => ({ error: false, versionMismatch: false, loading: false, result: null });
  const sanitize = (parameters: Readonly<Record<string, string>>) => Object.fromEntries(Object.entries(parameters)
    .filter(([key, value]) => allowed.has(key) && typeof value === 'string' && value.trim() !== ''));
  // 旧接口没有组件依赖元数据时，保留整页必填检查。
  const missing = (parameters: Record<string, string>) => page.parameters.some((item) => item.required
    && (item.requiredForAll || page.components.some((component) => component.parameterKeys == null)) && !parameters[item.key]);
  const reset = () => {
    generation += 1; wake(); revisions.clear();
    state.components = Object.fromEntries(page.components.map(({ id }) => [id, empty()]));
  };
  const defaults = () => Object.fromEntries(page.components.map((component) => [component.id, Object.fromEntries(
    (component.localParameters || []).filter((item) => item.defaultValue || item.type === 'TIME_GRAIN').map((item) => [
      item.key, item.type === 'DATETIME' && item.defaultValue?.length === 16 ? item.defaultValue + ':00' : item.defaultValue || 'DAY',
    ]),
  )]));
  state.localParameters = defaults();
  state.selections = Object.fromEntries(page.components.filter((component) => component.chartSelection).map((component) => [component.id, {
    dimensions: [...component.chartSelection!.defaultDimensions], metrics: [...component.chartSelection!.defaultMetrics],
  }]));

  async function load(component: ReportRuntimePage['components'][number], parameters: Readonly<Record<string, string>>, current: number, ticket: number) {
    // 缺少图表必要输出权限时不发起查询，其他组件仍正常运行。
    const target = state.components[component.id];
    if (!target || component.type === 'DECORATION' || component.outputRestricted) return;
    const own = state.localParameters[component.id] || {};
    if ((component.localParameters || []).some((item) => item.required && !own[item.key])
      || page.parameters.some((item) => item.required && component.parameterKeys?.includes(item.key) && !parameters[item.key])) {
      target.missingRequired = true; return;
    }
    const snapshot = componentParameters(component, parameters);
    target.loading = true;
    const valid = () => !disposed && current === generation && revisions.get(component.id) === ticket;
    try {
      const selection = state.selections[component.id];
      const result = await schedule(component.serialQuery === true, valid, () => selection
        ? query(component.id, snapshot, { dimensions: [...selection.dimensions], metrics: [...selection.metrics] })
        : query(component.id, snapshot));
      if (!valid()) return;
      if (!result) throw new Error('报表结果不可用');
      // 页面和查询间字段授权可能变化，列标识不一致时不能按旧标题展示新结果。
      const expectedFields = selection ? [...selection.dimensions, ...selection.metrics] : component.outputFieldIds;
      const fieldsChanged = component.outputFieldIds != null && (!Array.isArray(result.outputFieldIds)
        || JSON.stringify(result.outputFieldIds) !== JSON.stringify(expectedFields)
        || result.rows.some((row) => !Array.isArray(row) || row.length !== result.outputFieldIds!.length));
      if ((page.snapshotId && result.snapshotId !== page.snapshotId) || fieldsChanged) target.versionMismatch = true;
      else target.result = result;
    } catch { if (valid()) target.error = true; }
    finally { if (valid()) target.loading = false; }
  }
  function replace(component: ReportRuntimePage['components'][number], parameters: Readonly<Record<string, string>>) {
    const ticket = (revisions.get(component.id) || 0) + 1;
    revisions.set(component.id, ticket); state.components[component.id] = empty(); wake();
    return load(component, parameters, generation, ticket);
  }
  /** 全页刷新保留同一条件快照、并发上限和过期响应保护。 */
  async function refresh(parameters: Readonly<Record<string, string>>) {
    if (disposed) return;
    reset(); const snapshot = sanitize(parameters); state.parameters = { ...snapshot };
    state.missingRequired = missing(snapshot);
    if (state.missingRequired) return;
    await Promise.all(page.components.map((component) => replace(component, snapshot)));
  }
  /** 仅刷新使用该页面条件的组件；旧版本缺少依赖元数据时安全回退为整页刷新。 */
  async function changeParameter(parameters: Readonly<Record<string, string>>, key: string) {
    if (disposed || !allowed.has(key)) return;
    const snapshot = sanitize(parameters);
    if (globalKeys.has(key) || state.missingRequired || missing(snapshot)
      || page.components.some((item) => item.parameterKeys == null)) return refresh(snapshot);
    state.parameters = { ...snapshot };
    const affected = page.components.filter((item) => item.parameterKeys?.includes(key));
    await Promise.all(affected.map((component) => replace(component, snapshot)));
  }
  async function refreshComponent(id: string) {
    const component = page.components.find((item) => item.id === id);
    if (disposed || state.missingRequired || !component || state.components[id]?.loading) return;
    await replace(component, state.parameters);
  }
  async function changeLocalParameter(id: string, key: string, value: string) {
    const component = page.components.find((item) => item.id === id);
    if (disposed || !component?.localParameters?.some((item) => item.key === key)) return;
    const next = { ...state.localParameters[id] };
    if (value.trim()) next[key] = value; else delete next[key];
    state.localParameters[id] = next;
    if (!state.missingRequired) await replace(component, state.parameters);
  }
  async function changeSelection(id: string, value: ReportFieldSelection) {
    const component = page.components.find((item) => item.id === id); const config = component?.chartSelection;
    if (disposed || !component || !config || !value.dimensions.length || !value.metrics.length
      || (!config.multiDimension && value.dimensions.length !== 1) || (component.type === 'PIE' && value.metrics.length !== 1)
      || new Set([...value.dimensions, ...value.metrics]).size !== value.dimensions.length + value.metrics.length
      || config.requiredFields?.some((id) => !value.dimensions.includes(id) && !value.metrics.includes(id))
      || value.dimensions.some((id) => !config.dimensions.some((field) => field.id === id))
      || value.metrics.some((id) => !config.metrics.some((field) => field.id === id))) return;
    state.selections[id] = { dimensions: [...value.dimensions], metrics: [...value.metrics] };
    if (!state.missingRequired) await replace(component, state.parameters);
  }
  function dispose() { reset(); disposed = true; state.parameters = {}; state.localParameters = {}; state.selections = {}; state.missingRequired = false; }
  reset();
  return { state, componentParameters, schedule, refresh, changeParameter, refreshComponent, changeLocalParameter, changeSelection, dispose };
}
