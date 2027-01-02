import type {
  ReportComponent,
  ReportGradient,
  ReportLayoutNode,
  ReportParameter,
  ReportSpacing,
} from '../../api/report-definition-management-service';

import { computed, reactive, watch } from 'vue';
import { queryInputs } from './report-query-inputs';
import { reportHint } from './report-errors';

/** 运行页只需要展示元数据，不能包含数据集关联或服务端查询配置。 */
export interface ReportRuntimePage {
  agentRestricted?: boolean;
  combinations?: Record<string, import('../report-center/report-combinations').ReportCombination & {restricted?:boolean; database?:boolean}>;
  dashboard?: import('../../api/report-definition-management-service').ReportDashboard;
  printTemplate?:import('./printing/print-types').PrintTemplate;
  snapshotId?: string;
  global?: boolean;
  background: { color?: string; gradient?: ReportGradient; image?: string; imageFit?: 'COVER' | 'CONTAIN' | 'STRETCH' | 'TILE'; padding?: number; mode?: 'GRADIENT' | 'IMAGE' };
  components: Array<
    Pick<ReportComponent, 'visual' | 'queryOnly' | 'printOptions' | 'formatRules' | 'interactions' | 'background' | 'heightMode' | 'heightRem' | 'heightPercent' | 'minHeightRem' | 'maxHeightRem' | 'aspectRatio' | 'treeFields' | 'sheet' | 'referenceLine' | 'plotMode' | 'pieStyle' | 'id' | 'position' | 'title' | 'titleFontScale' | 'tone' | 'showTable' | 'type' | 'spacing' | 'decoration'> & {
      columns: string[];
      /** 仅设计器从已保存草稿标注，不写入报表定义。 */
      unboundPreview?: boolean;
      outputRestricted?: boolean;
      serialQuery?: boolean;
      outputFieldIds?: null | string[];
      sortableFields?: string[];
      formats?: Array<{ kind: 'MONEY' | 'PLAIN' | 'QUANTITY'; unit?: null | string }>;
      parameterKeys?: string[];
      localParameters?: ReportParameter[];
      chartSelection?: { fixedDisplay?: boolean; filterableDimensions?: string[]; allowMetricSelection?:boolean; multiDimension: boolean; dimensions: Array<{ id: string; title: string; format: { kind: 'MONEY' | 'PLAIN' | 'QUANTITY'; unit?: null | string } }>; metrics: Array<{ id: string; title: string; format: { kind: 'MONEY' | 'PLAIN' | 'QUANTITY'; unit?: null | string } }>; defaultDimensions: string[]; defaultMetrics: string[]; requiredFields?: string[] };
    }
  >;
  layout: 'CANVAS' | 'GRID';
  layoutRows?: ReportLayoutNode[];
  filterLayout?: { cascades?:import('../report-center/report-cascade').ReportCascade[]; label: 'TITLE' | 'PLACEHOLDER'; direction: 'VERTICAL' | 'HORIZONTAL'; flow?: 'WRAP' | 'SCROLL'; queryMode?: 'AUTO' | 'MANUAL' };
  styleDefaults?: { chartTheme?: import('./visuals/official-themes').ChartTheme; chartColor?: string; layoutBackground?: ReportComponent['background']; chartBackground?: ReportComponent['background']; layout?: ReportSpacing; chart?: ReportSpacing; hideRestrictedCharts?: boolean };
  parameters: ReportParameter[];
  title: string;
}

/** 仅裁剪预览的展示结构，保留原始绑定、强制条件、列顺序和组件标识。 */
export function datasetPreviewPage(page: ReportRuntimePage, saved: Pick<ReportComponent, 'id' | 'bindings'>[]): ReportRuntimePage {
  const ids = new Set(saved.map((item) => item.id));
  const components = page.components.filter((item) => ids.has(item.id) && !item.queryOnly);
  const visible = new Set(components.map((item) => item.id));
  // 预览保留依赖的筛选元数据，不把来源图表作为展示或查询目标。
  const dependencies=new Set(components.flatMap(c=>queryInputs(page,c).inputs.map(input=>input.id)));
  for(const c of page.components) if(!visible.has(c.id)&&dependencies.has(c.id)) components.push({...c,queryOnly:true});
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
    ...page, components, dashboard: undefined,
    layoutRows: page.layoutRows && branches(page.layoutRows),
    // 旧版缺少整页必填标记时保留必填输入，避免旧接口等待无法填写的参数。
    parameters: page.parameters.filter((item) => (item.required && item.requiredForAll !== false) || keys.has(item.key)),
  };
}

export interface SliceInput {
  componentId:string; parameters:Readonly<Record<string,string>>; selection?:ReportFieldSelection;
  pageIndex:number; pageSize:number; requestId:string; refreshId?:string; transferId?:string; currentOnly?:boolean; verifyOnly?:boolean; exporting?:boolean; diagnostic?:boolean;
}
export interface SliceResponse {
  result?:ReportRuntimeResult; file?:ReportRuntimeResult & {title:string;columns:string[];formats:NonNullable<ReportRuntimePage['components'][number]['formats']>};
  total:number;pageIndex:number;pageSize:number;elapsedMs:number;reused:boolean;diagnostics:string[];scopeKey?:string;
}
export interface ReportReader {
  verify?:()=>Promise<void>;
  read:(input:SliceInput,signal:AbortSignal)=>Promise<SliceResponse>;
  cancel:(id:string)=>Promise<unknown>;
  diagnostics?:boolean;
}
export function readId(){ return Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join(''); }

export interface ReportRuntimeResult {
  cells?:Record<string,string>[];
  pivot?: import('./report-pivot').PivotData;
  stats?:Omit<SliceResponse,'result'|'file'>;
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

export interface ReportFieldSelection { filterField?: string; filterValue?: string; dimensions: string[]; metrics: string[]; sortBy?: string; sortDirection?: 'ASC' | 'DESC' }
export interface ReportSort { sortBy: string; sortDirection: 'ASC' | 'DESC' }

export interface ReportComponentState {
  restricted?:boolean;
  sortFailed?: boolean;
  cancelled?:boolean;
  error: boolean;
  hint?:string;
  versionMismatch: boolean;
  loading: boolean;
  missingRequired?: boolean;
  result: null | ReportRuntimeResult;
}

/** 运行时状态仅管理展示；权限与参数范围由服务端每次查询检查。 */
export function createReportRuntime(page: ReportRuntimePage, query: ReportRuntimeQuery,reader?:ReportReader) {
  const pending=new Map<string,{requestId:string;controller:AbortController}>();
  const paging=new Map<string,{pageIndex:number;pageSize:number;diagnostic?:boolean}>();
  let refreshId=reader?readId():'';
  function abort(id:string) {
    const work=pending.get(id);
    if(work){pending.delete(id);work.controller.abort();void reader?.cancel(work.requestId).catch(()=>{});}
  }
  const denied = new Set<string>();
  function restrict(id:string){
    denied.add(id);
    const target=state.components[id];if(!target)return;
    revisions.set(id,(revisions.get(id)??0)+1);abort(id);target.result=null;target.loading=false;target.error=true;target.restricted=true;
  }
  function cancel(id:string) {
    const target=state.components[id];
    if(!target?.loading)return;
    revisions.set(id,(revisions.get(id)??0)+1);
    abort(id);target.loading=false;target.cancelled=true;target.result=null;wake();
  }
  async function turn(id:string,pageIndex:number,pageSize:number,diagnostic=false){
    const component=page.components.find(c=>c.id===id);
    if(!reader||disposed||state.missingRequired||!component||component.queryOnly||!Number.isInteger(pageIndex)||pageIndex<1||pageSize<1||pageSize>100)return;
    paging.set(id,{pageIndex,pageSize,diagnostic});
    await replace(component,state.parameters,true);
  }
  type Link = {source:string;detail?:string;label:string;values:{target:string;key:string;previous?:string}[]};
  const state = reactive({
    history: [] as Link[],
    components: {} as Record<string, ReportComponentState>,
    linked: undefined as undefined | { source:string; detail?:string; label:string; values:{target:string;key:string;previous?:string}[] },
    missingRequired: false,
    parameters: {} as Record<string, string>,
    localParameters: {} as Record<string, Record<string, string>>,
    pie: {} as Record<string,number>,
    pivotPages:{} as Record<string,{start:number;size:number;closed:string[]}>,
    pivots: {} as Record<string,import('../../api/report-definition-management-service').PivotAxes>,
    selections: {} as Record<string, ReportFieldSelection>,
    sorting: {} as Record<string, ReportSort>,
  });
  // 撤权和可见列变化均立即清掉旧结果，取消的请求不能恢复过期数据。
  const permissionKey=(component:ReportRuntimePage['components'][number])=>JSON.stringify([
    !!component.outputRestricted,component.outputFieldIds,
    component.chartSelection?.filterableDimensions, component.chartSelection?.dimensions.map(field=>field.id),component.chartSelection?.metrics.map(field=>field.id),
  ]);
  let permissionKeys=new Map(page.components.map(component=>[component.id,permissionKey(component)]));
  const stopPermissionWatch = watch(() => page.components.map(component=>component.id+permissionKey(component)).join('|'), () => {
    for (const component of page.components) if ((component.outputRestricted||permissionKeys.get(component.id)!==permissionKey(component))&&state.components[component.id]) {
      revisions.set(component.id, (revisions.get(component.id) ?? 0) + 1);
      abort(component.id);
      state.components[component.id]!.result = null;
      state.components[component.id]!.loading = false;
      delete state.selections[component.id];
    }
    permissionKeys=new Map(page.components.map(component=>[component.id,permissionKey(component)]));
  },{flush:'sync'});
  const displayComponents = computed(()=>state.components);
  const visible=page.components.filter(c=>!c.queryOnly);
  const plans=new Map(visible.map(c=>[c.id,queryInputs(page,c)]));
  function canQuery(id:string){
    const plan=plans.get(id);
    return !!plan && !plan.error && !state.components[id]?.restricted &&
      !plan.inputs.some(c=>c.outputRestricted || denied.has(c.id));
  }
  const allowed = new Set(page.parameters.map((parameter) => parameter.key));
  const globalKeys = new Set(page.parameters.filter((item) => item.requiredForAll).map((item) => item.key));
  // 查询与导出只提交当前组件使用的值。旧页面缺少依赖清单时继续传递整页输入。
  function componentParameters(component: ReportRuntimePage['components'][number], parameters = state.parameters) {
    const inputs=plans.get(component.id)?.inputs??[];
    const keys=new Set(inputs.flatMap(c=>c.parameterKeys??[]));
    const shared=inputs.some(c=>c.parameterKeys==null)?parameters:Object.fromEntries(Object.entries(parameters)
      .filter(([key])=>globalKeys.has(key)||keys.has(key)));
    return Object.freeze(Object.assign({...shared}, ...inputs.map(c=>state.localParameters[c.id]))) as Readonly<Record<string,string>>;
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
    for(const id of pending.keys())abort(id);
    paging.clear(); if(reader)refreshId=readId();
    state.components = Object.fromEntries(page.components.map(({ id, outputRestricted }) => [id, {...empty(), restricted: !!outputRestricted || denied.has(id)}]));
  };
  const defaults = () => Object.fromEntries(page.components.map((component) => [component.id, Object.fromEntries(
    (component.localParameters || []).filter((item) => item.defaultValue || item.type === 'TIME_GRAIN').map((item) => [
      item.key, item.type === 'DATETIME' && item.defaultValue?.length === 16 ? item.defaultValue + ':00' : item.defaultValue || 'DAY',
    ]),
  )]));
  state.localParameters = defaults();
  const defaultSelections = () => Object.fromEntries(page.components.filter((component) => component.chartSelection).map((component) => [component.id, {
    dimensions: [...component.chartSelection!.defaultDimensions], metrics: [...component.chartSelection!.defaultMetrics],
  }]));

  state.selections=defaultSelections();
  function applyPreset(input?:ReturnType<typeof import('./report-presets').resolvePreset>) {
    if(disposed)return;
    state.history=[]; state.linked=undefined;
    state.localParameters=input?.locals??defaults();
    state.pivots=input?.pivots??{};
    state.selections={...defaultSelections(),...input?.selections};
    const params=input?.shared??Object.fromEntries(page.parameters.filter(p=>p.defaultValue||p.type==='TIME_GRAIN').map(p=>[p.key,p.defaultValue||'DAY']));
    return refresh(params);
  }

  type SortAttempt = { sort?: ReportSort };
  async function load(component: ReportRuntimePage['components'][number], parameters: Readonly<Record<string, string>>, current: number, ticket: number, attempt?: SortAttempt) {
    // 缺少图表必要输出权限时不发起查询，其他组件仍正常运行。
    const target = state.components[component.id];
    if (!target || component.type === 'DECORATION' || component.outputRestricted) return;
    const plan=plans.get(component.id);
    if(!plan)return;
    if(plan.error){target.error=true;target.hint=plan.error;return;}
    const requiredKeys=new Set(plan.inputs.flatMap(c=>c.parameterKeys??[]));
    const missingInputs=[
      ...plan.inputs.flatMap(c=>(c.localParameters??[]).filter(p=>p.required&&!state.localParameters[c.id]?.[p.key])),
      ...page.parameters.filter(p=>p.required&&requiredKeys.has(p.key)&&!parameters[p.key])
    ];
    if(missingInputs.length){
      target.missingRequired=true;
      target.hint='请填写必填条件 '+missingInputs.map(p=>p.title||p.key).join('、');
      return;
    }
    const snapshot = componentParameters(component, parameters);
    target.loading = true;
    const valid = () => !disposed && current === generation && revisions.get(component.id) === ticket;
    try {
      const selection = state.selections[component.id];
      const requested = requestSelection(component.id, attempt);
      const result = await schedule<ReportRuntimeResult>(plan.inputs.some(c=>c.serialQuery), valid, async () => {
        if(!reader)return requested ? query(component.id, snapshot, requested) : query(component.id, snapshot);
        const previous=paging.get(component.id);
        const input = previous
          ? { ...previous, pageIndex: attempt ? 1 : previous.pageIndex }
          : { pageIndex: 1, pageSize: component.type === 'TABLE' && !component.visual?.kind ? 10 : 100 };
        const requestId=readId(),controller=new AbortController();
        pending.set(component.id,{requestId,controller});
        try {
          const {result,file,...stats}=await reader.read({...input,refreshId,requestId,componentId:component.id,parameters:snapshot,selection:requested},controller.signal);
          if(!result || file || stats.pageIndex!==input.pageIndex || stats.pageSize!==input.pageSize || !Number.isSafeInteger(stats.total) || stats.total<0)throw new Error('分页响应无效');
          return {...result,stats};
        } finally {if(pending.get(component.id)?.requestId===requestId)pending.delete(component.id);}
      });
      if (!valid()) return;
      if (!result) throw new Error('报表结果不可用');
      // 页面和查询间字段授权可能变化，列标识不一致时不能按旧标题展示新结果。
      const expectedFields = selection ? [...selection.dimensions, ...selection.metrics] : component.outputFieldIds;
      const fieldsChanged = component.outputFieldIds != null && (!Array.isArray(result.outputFieldIds)
        || JSON.stringify(result.outputFieldIds) !== JSON.stringify(expectedFields)
        || result.rows.some((row) => !Array.isArray(row) || row.length !== result.outputFieldIds!.length));
      if ((page.snapshotId && result.snapshotId !== page.snapshotId) || fieldsChanged) {
        target.result = null;
        target.versionMismatch = true;
        delete state.sorting[component.id];
      }
      else {
        if (attempt) {
          if (attempt.sort) state.sorting[component.id] = attempt.sort;
          else delete state.sorting[component.id];
          const previous = paging.get(component.id);
          if (previous) paging.set(component.id, { ...previous, pageIndex: 1 });
        }
        target.result = result;
      }
    } catch (error) {
      if(valid()){
        const status = (error as any)?.response?.status ?? (error as any)?.status;
        if (attempt && target.result && status !== 401 && status !== 403) {
          target.sortFailed = true;
          return;
        }
        target.result = null;
        if(status===403)restrict(component.id);
        if (status === 400 || status === 401 || status === 403) delete state.sorting[component.id];
        target.error=true;
        const hint=reportHint(error);
        if(hint)target.hint=hint;
      }
    }
    finally { if (valid()) target.loading = false; }
  }
  function replace(component: ReportRuntimePage['components'][number], parameters: Readonly<Record<string, string>>,keepPage=false, attempt?: SortAttempt, animateRefresh=false) {
    if(component.outputRestricted || denied.has(component.id) || plans.get(component.id)?.inputs.some(c=>c.outputRestricted || denied.has(c.id))) {
      restrict(component.id);
      return;
    }
    abort(component.id);
    if(!keepPage)paging.delete(component.id);
    const ticket = (revisions.get(component.id) || 0) + 1;
    revisions.set(component.id, ticket);
    // 仅同一授权上下文、同一筛选的原地刷新复用画面。改筛选、翻页、撤权与失败仍清空。
    const retain = animateRefresh && (component.type !== 'TABLE' || component.visual?.kind)
      && !component.sheet && !component.treeFields && !component.outputRestricted;
    const result = attempt || retain ? state.components[component.id]?.result : null;
    state.components[component.id] = { ...empty(), result: result ?? null };
    wake();
    return load(component, parameters, generation, ticket, attempt);
  }
  function popLinks() {
    const ids = new Set<string>();
    for (const {target,key,previous} of state.linked?.values ?? []) {
      const local=state.localParameters[target]!;
      if(previous===undefined) delete local[key];
      else local[key]=previous;
      ids.add(target);
    }
    state.linked=state.history.pop();
    return ids;
  }
  function restoreLinks() {
    const ids=new Set<string>();
    while(state.linked) for(const id of popLinks()) ids.add(id);
    return ids;
  }
  function previousLevel() {
    if (disposed || !state.linked) return;
    return reloadTargets(popLinks());
  }
  function reloadTargets(ids:Set<string>) {
    if(disposed || state.missingRequired)return;
    return Promise.all(visible.filter(c=>plans.get(c.id)?.inputs.some(input=>ids.has(input.id))).map(c=>replace(c,state.parameters)));
  }
  function clearLinks() {return reloadTargets(restoreLinks());}

  // 先校验整组，再一次性替换每个目标的私有参数。只由用户点击触发，不递归传播。
  function interact(id:string,row:unknown[]) {
    const source=page.components.find(c=>c.id===id);
    const result=displayComponents.value[id]?.result;
    if(disposed || !result || !source?.interactions?.length || source.outputRestricted || state.missingRequired) return false;
    const ids=result.outputFieldIds;
    if(!ids || row.length!==ids.length)return false;
    const updates:{target:string; key:string; value:string}[]=[];
    let detail:string|undefined;
    const labels=new Map<string,string>();
    for(const action of source.interactions) {
      const target=page.components.find(c=>c.id===action.target);
      const param=target?.localParameters?.find(p=>p.key===action.key);
      const index=ids.indexOf(action.fieldId);
      const raw=row[index];
      if(!param || !target || target.queryOnly || target.outputRestricted || target.id===id || index<0 ||
         !['string','number','boolean'].includes(typeof raw) || typeof raw==='number' && !Number.isFinite(raw))return false;
      const value=String(raw);
      if(!value.trim() || value.length>256)return false;
      if(action.mode==='DRILL') {
        if(target.type!=='TABLE' || (detail && detail!==target.id))return false;
        detail=target.id;
      }
      updates.push({target:target.id,key:action.key,value});
      const title=source.chartSelection?.dimensions.find(d=>d.id===action.fieldId)?.title ?? source.columns[index];
      labels.set(action.fieldId,(title||param.title||param.key)+' = '+value);
    }
    const deeper=state.linked?.detail===id && !!detail;
    if(deeper && (state.history.length>=9 || [state.linked!, ...state.history].some(link=>link.source===detail)))return false;
    if(deeper)state.history.push(state.linked!);
    const affected=deeper ? new Set<string>() : restoreLinks();
    const values=updates.map(({target,key,value})=>{
      const local=state.localParameters[target]!;
      const previous=local[key];
      local[key]=value;
      affected.add(target);
      return {target,key,previous};
    });
    state.linked={source:id,detail,label:[...labels.values()].join(' · '),values};
    void reloadTargets(affected);
    return true;
  }
  /** 全页刷新保留同一条件快照、并发上限和过期响应保护。 */
  async function refresh(parameters: Readonly<Record<string, string>>) {
    if (disposed) return;
    restoreLinks(); reset(); const snapshot = sanitize(parameters); state.parameters = { ...snapshot };
    state.missingRequired = missing(snapshot);
    if (state.missingRequired) return;
    await Promise.all(visible.map((component) => replace(component, snapshot)));
  }
  async function applyFilters(changes:Record<string,string>){
    if(disposed)return;
    const keys = Object.keys(changes);
    const touchesLink = [state.linked, ...state.history].some(link => link && (
      link.values.some(v => keys.includes(v.key)) ||
      page.components.some(c => c.id===link.source && keys.some(key =>
        c.localParameters?.some(p => p.key===key) || (allowed.has(key) && (c.parameterKeys==null || c.parameterKeys.includes(key)))))
    ));
    const affected=touchesLink ? restoreLinks() : new Set<string>();
    const shared={...state.parameters};
    let global=false;
    for(const [key,value] of Object.entries(changes)){
      if(allowed.has(key)){
        shared[key]=value;
        if(globalKeys.has(key))global=true;
        for(const c of page.components)if(c.parameterKeys==null||c.parameterKeys.includes(key))affected.add(c.id);
      }else{
        const owner=page.components.find(c=>c.localParameters?.some(p=>p.key===key));
        if(!owner)continue;
        const next={...state.localParameters[owner.id]};
        if(value.trim())next[key]=value;else delete next[key];
        state.localParameters[owner.id]=next;
        affected.add(owner.id);
      }
    }
    const snapshot=sanitize(shared);
    if(global||state.missingRequired||missing(snapshot))return refresh(snapshot);
    state.parameters={...snapshot};
    if(reader)refreshId=readId();
    await reloadTargets(affected);
  }
  /** 仅刷新使用该页面条件的组件；旧版本缺少依赖元数据时安全回退为整页刷新。 */
  async function changeParameter(parameters: Readonly<Record<string, string>>, key: string) {
    if (disposed || !allowed.has(key)) return;
    if(state.linked)return refresh(parameters);
    const snapshot = sanitize(parameters);
    if (globalKeys.has(key) || state.missingRequired || missing(snapshot)
      || page.components.some((item) => item.parameterKeys == null)) return refresh(snapshot);
    state.parameters = { ...snapshot };
    const affected = page.components.filter((item) => item.parameterKeys?.includes(key));
    await reloadTargets(new Set(affected.map(c=>c.id)));
  }
  async function refreshComponent(id: string) {
    const component = page.components.find((item) => item.id === id);
    if (disposed || state.missingRequired || !component || state.components[id]?.loading) return;
    if(reader)refreshId=readId();
    if(!component.queryOnly)await replace(component,state.parameters,true,undefined,true);
  }
  async function changeLocalParameter(id: string, key: string, value: string) {
    const component = page.components.find((item) => item.id === id);
    if (disposed || !component?.localParameters?.some((item) => item.key === key)) return;
    const affected=[state.linked,...state.history].some(link=>link?.source===id||link?.values.some(item=>item.target===id && item.key===key))
      ? restoreLinks() : new Set<string>();
    const next = { ...state.localParameters[id] };
    if (value.trim()) next[key] = value; else delete next[key];
    state.localParameters[id] = next;
    affected.add(id);
    await reloadTargets(affected);
  }
  // 排序状态按组件保存，传输时合并到既有选择协议，导出复用同一快照。
  function requestSelection(id: string, attempt?: SortAttempt): ReportFieldSelection | undefined {
    const selected = state.selections[id], sorting = attempt ? attempt.sort : state.sorting[id];
    return selected || sorting ? {
      dimensions: [...(selected?.dimensions ?? [])], metrics: [...(selected?.metrics ?? [])],
      ...(selected?.filterField ? {filterField: selected.filterField, filterValue: selected.filterValue} : {}),
      ...sorting,
    } : undefined;
  }
  async function changeSort(id: string, sorting?: ReportSort) {
    const component = page.components.find((item) => item.id === id);
    const ids = component?.chartSelection && state.selections[id]
      ? [...state.selections[id]!.dimensions, ...state.selections[id]!.metrics] : component?.outputFieldIds;
    if (disposed || !component || component.outputRestricted || (sorting && (!component.sortableFields?.includes(sorting.sortBy) || !ids?.includes(sorting.sortBy) || !['ASC', 'DESC'].includes(sorting.sortDirection)))) return;
    if (!state.missingRequired) await replace(component, state.parameters, true, { sort: sorting });
  }
  async function changeSelection(id: string, value: ReportFieldSelection) {
    const component = page.components.find((item) => item.id === id); const config = component?.chartSelection;
    if (disposed || !component || !config || !value.dimensions.length || !value.metrics.length
      || (config.fixedDisplay && (JSON.stringify(value.dimensions) !== JSON.stringify(config.defaultDimensions)
        || JSON.stringify(value.metrics) !== JSON.stringify(config.defaultMetrics)))
      || ((value.filterField !== undefined || value.filterValue !== undefined) &&
          (!config.fixedDisplay || !value.filterField || !config.filterableDimensions?.includes(value.filterField)
            || !value.dimensions.includes(value.filterField) || !value.filterValue?.trim() || value.filterValue.length > 256))
      || (config.allowMetricSelection===false && JSON.stringify(value.metrics)!==JSON.stringify(config.defaultMetrics))
      || (!config.multiDimension && value.dimensions.length !== 1) || (component.type === 'PIE' && value.metrics.length !== 1)
      || new Set([...value.dimensions, ...value.metrics]).size !== value.dimensions.length + value.metrics.length
      || config.requiredFields?.some((id) => !value.dimensions.includes(id) && !value.metrics.includes(id))
      || value.dimensions.some((id) => !config.dimensions.some((field) => field.id === id))
      || value.metrics.some((id) => !config.metrics.some((field) => field.id === id))) return;
    if([state.linked,...state.history].some(link=>link?.source===id))void clearLinks();
    state.selections[id] = {
      dimensions: [...value.dimensions], metrics: [...value.metrics],
      ...(value.filterField ? {filterField:value.filterField,filterValue:value.filterValue} : {}),
    };
    const sorted = state.sorting[id];
    if (sorted && ![...value.dimensions, ...value.metrics].includes(sorted.sortBy)) delete state.sorting[id];
    if (!state.missingRequired) await replace(component, state.parameters);
  }
  async function refreshVisible(ids:ReadonlySet<string>) {
    if(disposed || state.linked || state.missingRequired || Object.values(state.components).some(item=>item.loading || item.versionMismatch))return;
    if(reader)refreshId=readId();
    await Promise.all(visible.filter(c=>ids.has(c.id) && !c.outputRestricted && c.type!=='DECORATION').map(c=>replace(c,state.parameters,true,undefined,true)));
  }
  function dispose() { stopPermissionWatch(); state.linked=undefined;state.history=[];reset(); disposed = true; state.parameters = {}; state.localParameters = {}; state.selections = {}; state.sorting = {}; state.missingRequired = false; }
  reset();
  return { state, canQuery, displayComponents, applyFilters, applyPreset, interact, previousLevel, refreshVisible, clearLinks, turn,cancel,restrict,componentParameters, schedule, refresh, changeParameter, refreshComponent, changeLocalParameter, changeSelection, changeSort, requestSelection, dispose };
}
