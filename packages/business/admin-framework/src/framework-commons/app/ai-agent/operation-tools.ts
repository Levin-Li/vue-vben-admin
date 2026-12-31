import { entrySession } from './route-entries';
import { MenuFailure } from './page';
import { runtimeDirectory, searchMenus } from './runtime-directory';
import { captureEditorOpen } from '../../shared/ui-semantics';
import {structuredDrafts} from './structured-draft';
import {protocolTool} from './tool-protocol';
import { applyOverrides, decodeItems, OperationFailure, operationFailure, validSteps, type FailureStage } from './structured-contract';
import { describeAction, discoverCapabilities, frameReader } from './capability-index';
import { ordinaryAgentConfirmation, recordAgentManualConfirmation, withAgentOperation } from '../../agent-operation-policy';
import { getEnabledFrontendModules } from '../options';
import { createDocumentLookup } from './document-lookup';
import type { TaskAuthorization } from './authorization';
import { h } from 'vue';
import { tool } from '@openai/agents-core';
import { z } from 'zod/v4';
import { operationSession } from '../../shared/page-operations';
import type { Navigation } from './page';
import { exclusive, taskJournal, watchDecision } from './action-task';
import { canOperateCurrent, directory, openSidebar, pageLoading, pageMetadata } from './page';
import {
  receiptKind,
  observeReceipts,
  type ObservedPage,
  type executionGoal,
} from './mission';
import { AgentPlanError } from './skills';

interface Context {
  entries?: ReturnType<typeof entrySession>;
  decisions?:import('./decision-queue').Decisions;
  measure?:(sample:import('./turn-cost').CostSample)=>void;
  authorization?: TaskAuthorization;
  provideContinuity?:(read:()=>unknown,dispose:()=>void)=>void;
  provideObservation?: (observe: () => Promise<string>) => void;
  goal?: ReturnType<typeof executionGoal>;
  generation?: () => number;
  onErrors?: (items: string[]) => void;
  queueImage?: (image: string, verify: () => Promise<void>) => void;
  navigate: () => Navigation | undefined;
  signal: () => AbortSignal | undefined;
  checkpoint: () => Promise<boolean>;
  trace: (
    title: string,
    ok: boolean,
    uncertain?: boolean,
    detail?: string,
  ) => void;
  stop: (reason: string, unknownWrite?: boolean) => void;
  redact: (value: string) => string;
}

// 派发前中断仅返回状态，不把控件闭包和参数交给模型。
class AwaitingDecision extends OperationFailure {
  constructor(readonly result:{status:string;confirmationId?:string}){
    super(result.status==='denied'?'用户已拒绝，禁止以其他方式执行相同操作':result.status==='expired'?'确认已失效，请复查当前对象':'等待本人决定，尚未执行。可继续独立目标。','permission');
  }
}
function ordinaryOperation(resource:string,label:string){
  return !/红冲|冲红|作废|撤销申请|确认开票|退款|付款/.test(label)
    && receiptKind(label)!=='生成菜单' && ordinaryAgentConfirmation(resource,label);
}
async function confirmOperation(
  ctx: Context,
  label: string,
  reason: string,
  image?: string,
  forceManual = false,
  bound?:{binding:string;scope:string},
) {
  const nav = ctx.navigate();
  const resource = nav?.resolve?.(nav.path)?.resource || nav?.path || '';
  try {
    ctx.authorization?.assert(resource, label);
  } catch {
    throw new OperationFailure('当前任务未授权此操作，请核对权限与用户要求','permission');
  }
  const ordinary = !forceManual && !image && ordinaryOperation(resource,label);
  const automatic=ordinary && !!ctx.authorization?.automatic(resource,label);
  // 视觉分享和未知写入复核仍走本人核验专用入口。
  if(ctx.decisions && bound && !image && !forceManual){
    const result=ctx.decisions.check({...bound,resource,label,description:reason,ordinary},automatic);
    if(result.status==='approved'){
      recordAgentManualConfirmation(label+' '+reason,resource);
      return ctx.checkpoint();
    }
    if(result.status!=='automatic')throw new AwaitingDecision(result);
  }
  if (automatic) {
    return ctx.checkpoint();
  }
  const { Modal } = await import('ant-design-vue');
  const signal = ctx.signal();
  signal?.throwIfAborted();
  return new Promise<boolean>((resolve) => {
    let accepted = false;
    let task = false;
    const cancel = () => {
      accepted = false;
      modal.destroy();
      resolve(false);
    };
    const modal = Modal.confirm({
      zIndex: 2147483000,
      title: image ? '仅分享这张图给当前模型？' : '确认操作“' + label + '”？',
      content: image
        ? h('div', [
            h('p', reason),
            h('img', {
              src: image,
              alt: '待分享局部图像',
              style: 'max-width:100%',
            }),
          ])
        : h('div', [h('p', reason), ...(ordinary && ctx.authorization ? [h('label', { style: 'display:flex;gap:.5rem;align-items:center' }, [h('input', { type:'checkbox', onChange: (event: Event) => { task = (event.target as HTMLInputElement).checked; } }), h('span', '\u81ea\u52a8\u6388\u6743\u672c\u4efb\u52a1')])] : [])]),
      okText: image ? '分享一次' : '确认执行',
      cancelText: '取消',
      maskClosable: false,
      onOk: () => {
        accepted = true;
        if (task) ctx.authorization?.grant();
        recordAgentManualConfirmation(label + ' ' + reason, resource);
      },
      onCancel: () => {
        accepted = false;
      },
      afterClose: () => {
        signal?.removeEventListener('abort', cancel);
        if (!accepted) ctx.stop('已取消，没有继续操作');
        resolve(accepted);
      },
    });
    signal?.addEventListener('abort', cancel, { once: true });
  });
}

export function operationTools(ctx: Context) {
  const goal = ctx.goal;
  const entrances = ctx.entries ?? entrySession(ctx.navigate);
  const drafts = structuredDrafts(ctx.redact);
  // 引用只记录重验所需的本地绑定；不通过缓存提供过期字段或写入句柄。
  const fields = new Map<string, { label: string; stamp: string; offset: number }>();
  const docs = new Set<string>();
  const draftTargets = new Map<string, string>();
  function clearTemporary() {
    fallback?.restorePanel();
    entrances.clear();
    fields.clear();
    docs.clear();
    drafts.clear();
    draftTargets.clear();
    configurations.clear();
    cursors.clear();
  }
  ctx.signal()?.addEventListener('abort', clearTemporary, { once: true });
  let receipts: ReturnType<typeof observeReceipts> | undefined;
  const versioned = new Set<string>();
  let lastVerified: ReturnType<NonNullable<Context['goal']>['forResource']> | undefined;
  let surface = '';
  let editRevision = 0,
    visit = 0;
  const blockedWrites = new Set<string>();
  let dispatched = false;
  const dialogs = new WeakMap<Element, number>();
  let serial = 0;
  function interactionKey(item: Item, ref: string) {
    if (/^返回(?!.*(?:保存|提交|删除|发布|审核|并))/.test(item.label))
      return visit;
    if (receiptKind(item.label) === '保存') return editRevision;
    if (/^(?:＋|\+)\s*/.test(item.label)) return editRevision;
    const el = (
      ref.startsWith('ui') ? fallback?.binding(ref) : session.binding(ref)
    )?.element;
    const dialog = el?.closest('[role=dialog],.ant-modal,.ant-drawer-content');
    if (!dialog || receiptKind(item.label)) return;
    if (!dialogs.has(dialog)) dialogs.set(dialog, ++serial);
    return dialogs.get(dialog);
  }
  let valid = true;
  const journal = taskJournal();
  let decision: ReturnType<typeof watchDecision> | undefined;
  let signature = '';
  let editorOpen: ReturnType<typeof captureEditorOpen>;
  const start = (write: boolean, element?: HTMLElement) => {
    if (!valid || ctx.signal()?.aborted || !authorized())
      throw new OperationFailure('页面授权失效','permission');
    editorOpen = write ? captureEditorOpen(element) : undefined;
    if (write) journal.begin(signature, element);
    dispatched = true;
    decision = watchDecision();
  };
  const scope = ctx.navigate()?.scope?.();
  function authorized() {
    const nav = ctx.navigate();
    if (nav && scope === nav.scope?.() && canOperateCurrent(nav)) return nav;
  }
  let approvalTarget:{binding:string;scope:string}|undefined;
  const localIds=new WeakMap<object,number>();
  function localId(obj:unknown){
    if(!obj || !['object','function'].includes(typeof obj))return;
    if(!localIds.has(obj as object))localIds.set(obj as object,++serial);
    return localIds.get(obj as object);
  }
  const session = operationSession(
    () => (valid && !ctx.signal()?.aborted ? authorized() : undefined),
    async (label, target, reason) => {
      if (
        !(await confirmOperation(
          ctx,
          label,
          [target, reason].filter(Boolean).join(' · '),undefined,false,approvalTarget,
        ))
      )
        return false;
      valid = await ctx.checkpoint();
      return valid;
    },
    (a) => start(!a.readOnly || !!a.confirm, a.element),
  );
  let fallback:
    | ReturnType<typeof import('./interface-fallback').interfaceSession>
    | undefined;
  async function observer() {
    const { interfaceSession } = await import('./interface-fallback');
    return (fallback ??= interfaceSession({
      navigate: authorized,
      covered: session.covered,
      beforeRun: (kind,readOnly) => start(!readOnly && !['输入', '选择'].includes(kind)),
      ready: async () => !ctx.signal()?.aborted && (await ctx.checkpoint()),
      confirm: (name, reason) => confirmOperation(ctx, name, reason,undefined,false,approvalTarget),
      shareText: (text) => confirmOperation(ctx, '分享本地识字结果', text, undefined, true),
      share: (uri) =>
        confirmOperation(
          ctx,
          '',
          '请检查整张图，确认没有凭据或敏感信息。仅支持能够接收图片的模型。',
          uri,
        ),
      send: ctx.queueImage ? (value,check)=>{ctx.measure?.({kind:'image'});ctx.queueImage?.(value,check)}:undefined,
    }));
  }
  type Item = {
    id: string;
    label: string;
    kind: string;
    target?: string;
    confirmation?: boolean;
    [key: string]: unknown;
  };
  const prefix = crypto.randomUUID().slice(0, 8) + '-';
  const references = new Map<string, string>();
  let current: Item[] = [];
  let reusable: Array<{id:string;stamp:string;provider:unknown;key:string;element?:HTMLElement}> = [];
  let generation = ctx.generation?.();
  let previous = '',
    revision = 0,
    lastView: string | undefined,
    lastPath: string | undefined;
  const fail: (reason:string, stage?:FailureStage)=>never = (reason,stage) => {
    throw new OperationFailure(reason,stage);
  };
  async function checkpoint() {
    ctx.signal()?.throwIfAborted();
    valid = await ctx.checkpoint();
    if (generation !== ctx.generation?.()) {
      current = [];
      reusable = [];
      clearTemporary();lastRegions=undefined;
      generation = ctx.generation?.();
      previous = '';
      readFrame=frameReader();
    }
    if (!valid || !ctx.navigate() || ctx.navigate()?.scope?.() !== scope) {
      ctx.decisions?.invalidate();clearTemporary();
      current = [];
      fail('指令或授权已变化，请按最新要求重新观察','permission');
    }
  }
  let lastAction = '',
    dialogTitle = '',
    pageTitle = '',
    actions: string[] = [];
  function describe(title: string) {
    const nav = ctx.navigate();
    const page =
      nav &&
      (directory(nav, true).get(nav.path) ?? nav.resolve?.(nav.path)?.title);
    if (title.startsWith('打开菜单 · ')) return title;
    const same = nav && lastView === nav.viewKey;
    const location = page || (same && pageTitle);
    return [
      location && safeLabel(location),
      same && dialogTitle && safeLabel(dialogTitle),
      title,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  function safeLabel(label: string) {
    return /密码|凭据|令牌|签名|验证码|密钥|token|password|secret|Bearer |sk-|@|\d{9}|https?:|[<>]/i.test(
      label,
    )
      ? '受保护控件'
      : label.slice(0, 70);
  }
  let toolQueue:Promise<unknown>=Promise.resolve();
  function guarded(title:string,work:()=>Promise<unknown>){
    const result=toolQueue.then(()=>guardedNow(title,work));
    toolQueue=result.catch(()=>undefined);
    return result;
  }
  function failureMessage(stage: FailureStage, message: string) {
    const event = operationFailure(stage,dispatched);
    ctx.measure?.(event);
    return '['+event.stage+':'+event.code+'] '+message;
  }
  async function guardedNow(title: string, work: () => Promise<unknown>) {
    dispatched = false;
    approvalTarget=undefined;
    const nav = ctx.navigate();
    const started=performance.now();
    let failed=false;
    try{
    return await withAgentOperation(() => guardedOperation(title,async()=>{
      try{return await work()}catch(e){failed=true;throw e}
    }), nav?.resolve?.(nav.path)?.resource || nav?.path, ctx.signal(), evidence=>{
      if(receipts)receipts.read().confirmed=evidence;
    }, () => {
      if (receipts) receipts.read().expectsVersion = true;
    });
    }catch(e){
      failed=true;
      ctx.signal()?.throwIfAborted();
      const reason=e instanceof Error?ctx.redact(e.message):'操作上下文暂未就绪，请重新观察';
      ctx.trace(describe(title),false,false,reason);
      return failureMessage('control',reason);
    }finally{ctx.measure?.({kind:'tool',failed,ms:Math.round(performance.now()-started)})}
  }
  async function guardedOperation(title: string, work: () => Promise<unknown>) {
    const origin = describe(title);
    let executing = false;
    try {
      return await exclusive(async () => {
        try {
          await checkpoint();
          if(title!=='操作页面'&&title!=='观察页面')readFrame=frameReader();
          lastAction = '';
          actions = [];
          executing = true;
          receipts = observeReceipts(ctx.navigate);
          const value = await work();
          await checkpoint();
          const action =
            title === '操作页面'
              ? lastAction
              : title === '观察页面' || title === '复核页面'
                ? describe(title)
                : '';
          const note =
            actions.length > 1
              ? actions.join(' → ')
              : actions.length === 1
                ? value &&
                  typeof value === 'object' &&
                  'result' in value &&
                  value.result === '已核实本次业务回读'
                  ? '已核实本次业务回读'
                  : '已触发原控件并重新观察'
                : value && typeof value === 'object' && 'menus' in value && 'total' in value
                  ? '授权菜单命中 ' + value.total + ' 项'
                : title === '打开授权页面' ? '已核对到达页面'
                : title.startsWith('打开菜单')
                  ? '已点击侧栏并核对页面'
                  : '已读取当前页面状态';
          ctx.trace(action || origin, true, false, note);

          return ctx.redact(JSON.stringify(value));
        } catch (error) {
          // 定位失败没有触发控件，保留仍然有效的本轮选项。执行时仍逐项校验。
          readFrame=frameReader();
          if (lastAction || !(error instanceof AgentPlanError)) { current = []; reusable=[]; }
          if (journal.unknown())
            ctx.stop('操作结果尚未核实，请先核对原页面，禁止重复提交。', true);
          throw error;
        } finally {
          receipts?.close();
          receipts = undefined;
          decision?.close();
          decision = undefined;
        }
      });
    } catch (error) {
      ctx.trace(
        (executing && lastAction) || origin,
        false,
        executing && journal.unknown(),
        error instanceof AgentPlanError
          ? safeLabel(error.message)
          : '请核对页面、权限或当前目标',
      );
      ctx.signal()?.throwIfAborted();
      if (error instanceof MenuFailure && !journal.unknown()) {
        ctx.measure?.({kind:'diagnostic',stage:'control',code:error.code});
        return JSON.stringify({success:false,error:error.code,reason:error.message,arrived:error.code === 'page_not_ready' ? true : undefined});
      }
      if(error instanceof AwaitingDecision && !journal.unknown()){
        return ctx.redact(JSON.stringify({success:false,executed:false,...error.result,reason:error.message,
          completed:actions.slice(0,-1),retryAllowed:false,otherActionsAllowed:true}));
      }
      if(!(error instanceof AgentPlanError))ctx.decisions?.invalidateApprovals();
      const stage = journal.unknown() ? 'write'
        : error instanceof OperationFailure ? error.stage
        : dispatched ? 'control' : 'target';
      if(error instanceof ProtocolFailure && title!=='填写结构化配置' && !journal.unknown()){
        ctx.measure?.(operationFailure(stage,dispatched));
        return ctx.redact(JSON.stringify({success:false,executed:dispatched,reason:error.message,...error.details}));
      }
      return failureMessage(stage, error instanceof AgentPlanError
        ? ctx.redact(error.message)
        : '页面、记录或权限变化，请核对结果，不要重复操作');
    }
  }
  const pause = async (ms: number) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    await checkpoint();
  };
  async function settle() {
    await pause(350);
    const until = Date.now() + 15000;
    for (;;) {
      while (decision?.waiting()) await pause(150);
      if (decision?.cancelled()) {
        journal.finish();
        ctx.stop('原页面确认已取消或未能核实，任务已停止。');
        fail('确认取消');
      }
      if (journal.interrupted()) fail('连接中断，结果未知');
      const busy = [
        ...document.querySelectorAll(
          '.ant-spin-spinning,.ant-btn-loading,[aria-busy=true]',
        ),
      ].some(
        (el) =>
          el.getClientRects().length &&
          !el.closest('.agent-panel,.agent-floating-window'),
      );
      if (!busy) {
        await pause(180);
        if (decision?.waiting() || decision?.cancelled()) continue;
        break;
      }
      if (Date.now() > until) fail('页面仍在处理，结果未知');
      await pause(150);
    }
  }
  const identity = (item: Item) =>
    JSON.stringify([
      item.label,
      item.kind,
      item.target,
      item.image,
      item.leftPercent,
      item.topPercent,
    ]);
  let readFrame=frameReader();
  function frameScope(nav:Navigation,offset:number) {
    return JSON.stringify([nav.path,nav.viewKey,generation,surface,offset]);
  }
  let lastOffset=0;
  let lastRegions:unknown;
  // 确认类控件仅允许本次详情读取关联新编号，旧编号不得用于派发。
  const detailIds=new Map<string,string>();
  async function snapshot(offset = 0, delta = false, partial=false) {

    const ui = await observer();
    const nav = authorized() ?? fail('当前页未授权，请从菜单进入','permission');
    const deadline = Date.now() + 12000;
    while (pageLoading(nav.path)) {
      if (Date.now() > deadline) throw new MenuFailure('page_not_ready');
      await pause(100);
      const live = authorized();
      if (live?.path !== nav.path || live.viewKey !== nav.viewKey)
        fail('页面已切换，请重新观察');
    }
    if(lastPath!==undefined&&(lastView!==nav.viewKey||lastPath!==nav.path))ctx.decisions?.invalidateApprovals();
    if (lastView !== nav.viewKey) visit++;
    lastView = nav.viewKey;
    lastPath = nav.path;
    detailIds.clear();
    lastOffset=offset;
    let page = session.inspect(offset, goal?.focus());
    let dom = ui.inspect(offset);
    // 多层窗口只消费当前前景实际命中的 DOM，不混入后台操作面或摘要。
    if (dom.dialogCount > 1 || (dom.dialogCount && !page.surface)) {
      page = { title: '前景对话框', surface: '弹窗', actions: [] };
    }
    dialogTitle = page.surface === '弹窗' ? page.title : '';
    pageTitle = dialogTitle || !page.surface ? '' : page.title;
    surface = JSON.stringify([page.title, page.surface]);
    if (dom.panelObstruction && !dom.panelMoved && !dom.controls.length && !page.actions.length &&
        !offset && !ui.blocked() && ui.uncover()) {
      dom = ui.inspect(offset);
    }
    ctx.measure?.({kind:'dom'});
    if(page.actions.length)ctx.measure?.({kind:'metadata'});
    ctx.onErrors?.(dom.errors);
    lastRegions=undefined;
    if(ui.blocked?.()){
      readFrame=frameReader();previous="";current=[];references.clear();reusable=[];
      return {revision,title:'当前前景不可安全操作',actions:[],messages:undefined,summary:undefined,errors:undefined,sections:undefined,feedback:undefined,pending:journal.pending(),scopeNotice:'请处理当前确认层或重新观察，不能穿透操作背景界面。'};
    }
    const overlay=ui.overlayRoot?.();
    const knowledge = !overlay && dom.dialogCount < 2
      ? pageMetadata(nav, ui.foreground(), offset)
      : undefined;
    if (knowledge) ctx.measure?.({kind:'metadata'});
    const items: Item[] = page.actions.filter(item=>!overlay || !!session.binding(item.id)?.element && overlay.contains(session.binding(item.id)!.element!));
    // 展开的候选项属于原选择器，单独点击会因确认框抢焦点导致候选关闭。
    const activeSelect = items.find(
      (item) =>
        item.kind === '选择' &&
        Array.isArray(item.options) &&
        session.binding(item.id)?.element?.getAttribute('aria-expanded') ===
          'true',
    );
    const extras = (dom.controls as Item[]).filter(
      (item) => !activeSelect || item.kind === '滚动',
    );
    if (activeSelect && activeSelect.options instanceof Array) {
      activeSelect.instruction =
        '用这个选择框的 id 传完整选项名称。列表经过虚拟化，可直接传目标名称搜索。';
    }
    const counts = new Map<string, number>();
    for (const item of extras)
      counts.set(identity(item), (counts.get(identity(item)) ?? 0) + 1);
    for (const item of extras) {
      if (counts.get(identity(item)) !== 1 || session.hasLabel(item.label))
        continue;
      items.push({ ...item, confirmation: item.kind !== '滚动' && item.readOnly !== true });
    }
    references.clear();
    // 归属选择会加载租户对象。遵循原租户对象禁区，当前可信范围由服务端提供。
    const allowedItems = items.filter(item => {
      if (/^(?:请选择|选择|所属|目标)?租户(?:名称)?$/.test(item.label.trim()))return false;
      if(item.confirmation){
        try{ctx.authorization?.assert(nav.resolve?.(nav.path)?.resource||nav.path,item.label)}catch{return false}
      }
      return true;
    });
    const previousReferences = reusable;
    reusable = [];
    current = allowedItems.map((item) => {
      const dom=item.id.startsWith('ui');
      const operation=dom?undefined:session.binding(item.id);
      const target=dom?fallback?.binding(item.id):operation;
      const key = target?.element?.closest('[data-crud-form-field]')?.getAttribute('data-crud-form-field');
      if (key && knowledge && (['输入','选择'].includes(item.kind) || (item.kind === '点击' && target?.element?.matches('input,[role=combobox]')))) {
        const matches = knowledge.fields.filter(f => f.rendered && f.key === key);
        const field = matches.length === 1 ? matches[0] : undefined;
        if (field) {
          item = { ...item, field: key, display: field.display ?? item.display,
            required: field.required ?? item.required, missing: field.missing,
            guidance: field.guidance ?? item.guidance, options: item.options ?? field.options,
            moreOptions: field.moreOptions, maxLength: field.maxLength ?? item.maxLength };
        }
      }
      const {id:internal,...metadata}=item;
      // 详情仍读取实时控件。无跨轮契约的只读控件仅在同一版本的局部重读期间保持编号。
      const stable=operation?.referenceScope;
      const stamp=target ? JSON.stringify([nav.path,nav.viewKey,generation,surface,stable,stable?undefined:operation?.revision,operation?.structuredScope,metadata]) : undefined;
      const old=stamp && (stable||partial) && previousReferences.find(ref=>ref.stamp===stamp && ref.provider===target?.provider && ref.key===target?.key && ref.element===target?.element);
      const safe=!item.confirmation || (dom && ['输入','选择'].includes(item.kind));
      const id = old && safe ? old.id : (prefix + item.id + ' ' + safeLabel(item.label).replace(/[^\p{L}\p{N} _-]/gu, '').slice(0,40)).trim();
      if(old && partial)detailIds.set(old.id,id);
      references.set(id, item.id);
      if(stamp && target)reusable.push({id,stamp,provider:target.provider,key:target.key,element:target.element});
      const policy=item.confirmation
        ? item.kind!=='图像' && ordinaryOperation(nav.resolve?.(nav.path)?.resource||nav.path,item.label)?'check_on_dispatch':'manual'
        : operation?'declared_read_only':item.readOnly?'local':'check_on_dispatch';
      return { ...item, id, policy, ...(stable?{reusable:true}:{}) };
    });
    const regions=dom.regions?.length?dom.regions:undefined;
    lastRegions={list:page.list,regions,moreControls:page.next!=null||dom.next!=null};
    const data = {
      ...page,
      title: page.surface ? page.title : directory(nav, true).get(nav.path) || page.title,
      openDialogs: dom.dialogCount || undefined,
      knowledge,
      passiveFields: dom.passiveFields?.length ? dom.passiveFields : undefined,
      obstruction: dom.panelObstruction
        ? dom.panelMoved
          ? '浮窗已移过。对照两次结果，只有目标确实在另一侧时再用 uncover，勿来回移动查找相同内容。'
          : '助手浮窗遮住部分控件。需要时用 observe({uncover:true}) 将浮窗移到另一侧后重新观察。'
        : undefined,
      regions,
      work:workStatus(),
      actions: current,
      groups: {
        fields:current.flatMap((a,i)=>['输入','选择'].includes(a.kind)?[i]:[]),
        buttons:current.flatMap((a,i)=>['按钮','点击'].includes(a.kind)?[i]:[]),
        additional:current.flatMap((a,i)=>!['输入','选择','按钮','点击'].includes(a.kind)?[i]:[]),
      },
      scopeNotice: allowedItems.length !== items.length ? '当前身份范围已生效。租户选择与本任务未授权的动作不可操作，请使用已授权范围。' : undefined,
      actionCount: current.length,
      messages: dom.messages,
      sections: dom.sections.length ? dom.sections : undefined,
      errors: dom.errors.length ? dom.errors : undefined,
      visibleChoices: dom.choices.length ? dom.choices : undefined,
      visibleFieldLabels: dom.fields.length ? dom.fields : undefined,
      next: [page.next, dom.next, dom.passiveNext, knowledge?.next]
        .filter((n): n is number => typeof n === 'number' && n > offset)
        .sort((a,b) => a-b)[0],
      pending: journal.pending(),
    };
    const normalized = JSON.stringify({
      ...data,
      pending: undefined, work:undefined,
      actions: current.map(({ id, ...rest }) => rest),
      view: [nav.path,nav.viewKey,offset,generation],
    });
    const unchanged = normalized === previous;
    if (!unchanged) revision++;
    if (data.feedback) goal?.rememberFeedback(ctx.redact(data.feedback));
    previous = normalized;
    if (delta && unchanged)
      return {
        revision,
        unchanged: true,
        sections: data.sections,
        summary: undefined,
        feedback: data.feedback,
        errors: data.errors,
        ids: current.map((a) => a.id),
        pending: data.pending,
      };
    return { revision, ...data };
  }
  async function perform(
    item: Item,
    value: string,
  ): Promise<{ result: string; effect: string; queryEvidence?:string; execution:{success:boolean;executed:boolean;control?:string;newMessages?:string[];inputMatches?:boolean;nowAvailable?:string[]}; receipt?:string; proofKind?:string; evidence?: string[]; version?:number; page: Awaited<ReturnType<typeof snapshot>> }> {
    const nav = authorized() ?? fail('当前页面已变化','target');
    if (lastPath !== nav.path || lastView !== nav.viewKey || journal.pending())
      fail('页面已改变或存在未核实操作，请先 verify',journal.pending()?'write':'target');
    if([...document.querySelectorAll('.ant-modal-confirm,.ant-popconfirm,[role="alertdialog"]')].some(el=>el.getClientRects().length&&!el.closest('.agent-panel,.agent-floating-window')))
      fail('请处理原页面确认，不能穿透操作背景控件','permission');
    const limit=typeof item.maxLength==='number'?item.maxLength:500;
    if(value.length>limit)fail('该控件输入上限为'+limit+'字符');
    if(item.structured===true && item.kind==='输入' && !item.confirmation){
      // 字符串校验后原样交给原控件，避免重写有效的历史配置。
      decodeItems(value);
    }
    const toggle = binding(item.id)?.element;
    const expanded = toggle?.getAttribute('aria-expanded');
    const row =
      item.target?.match(/第\d+(行|组)/)?.[0] ??
      (item.target?.startsWith('⠿')
        ? safeLabel(item.target.slice(1).trim())
        : undefined);
    lastAction = describe(
      [
        row,
        item.kind === '输入' ? '填写' : item.kind === '选择' ? '选择' : '',
        safeLabel(item.label),
      ]
        .filter(Boolean)
        .join(' '),
    );
    actions.push(lastAction);
    // 路由仅用于隔离不同资源，不能以页面名决定核验流程。
    const resource = nav.resolve?.(nav.path)?.resource || nav.path;
    const record = goal?.forResource(resource);
    if (session.versioned()) versioned.add(resource);
    // 有些模型会把按钮原文也填入 value。只能在引用已定位且文案完全一致时按空值处理。
    if ((item.kind === '按钮' || item.kind === '点击') && value === item.label)
      value = '';
    const ref = references.get(item.id) ?? fail('目标已过期','target');
    signature = JSON.stringify([
      nav.viewKey,
      nav.path,
      identity(item),
      value,
      interactionKey(item, ref),
    ]);
    const origin=binding(item.id);
    const recheck = session.binding(ref)?.recheck;
    const {id:temporary,...metadata}=item;
    const destination=item.kind==='拖拽'?binding(value):undefined;
    approvalTarget=origin?{
      binding:JSON.stringify([localId(origin.provider),localId(origin.element),ref.startsWith('ui')?undefined:origin.key]),
      scope:JSON.stringify([generation,nav.path,nav.viewKey,surface,origin.key,origin.revision,origin.structuredScope,origin.referenceScope,metadata,value,destination?.key,localId(destination?.element)]),
    }:undefined;
    if(ctx.decisions && item.confirmation && !approvalTarget)fail('当前目标失效','target');
    if(approvalTarget && ctx.decisions?.refused(resource,approvalTarget.binding,item.label))
      throw new AwaitingDecision({status:'denied'});
    record?.before(item.label, item.target);
    if (item.confirmation) {
      try {
        journal.check(signature, origin?.element);
      } catch (error) {
        if (blockedWrites.has(signature)) ctx.stop('相同写入已被阻止，请复核后再操作。');
        blockedWrites.add(signature);
        throw error;
      }
    }
    current = [];
    const before = previous;
    if (item.kind === '按钮' && value)
      fail('按钮只能传空字符串，请重新观察后按最新 id 点击');
    const argument =
      item.kind === '拖拽'
        ? (references.get(value) ?? fail('目标已过期','target'))
        : value;
    const result = ref.startsWith('ui')
      ? await (await observer()).act(ref, argument)
      : await session.execute(ref, item.kind === '按钮' ? undefined : value);
    if(item.informationOnly===true){
      actions.pop();lastAction='';
      return {result,effect:'information',execution:{executed:false,success:true},page:await snapshot()};
    }
    if (
      result.includes('未确认') &&
      !item.confirmation &&
      ['输入', '选择'].includes(item.kind)
    ) {
      if (item.kind === '选择') {
        const after = await snapshot();
        const options =
          'actions' in after
            ? after.actions?.find((a) => identity(a) === identity(item))
                ?.options
            : undefined;
        const reason = '未选中，请改用可见候选的完整名称，不能重复相同选择。';
        fail(reason + (Array.isArray(options) ? JSON.stringify(options) : ''),'control');
      }
      if (item.structured) {
        const latest=await snapshot();
        if(latest.feedback)fail('字段未完成：'+ctx.redact(latest.feedback),'control');
      }
      fail('未能读回字段，请重新观察当前候选项或校验提示。不要重复提交。','control');
    }
    if (item.composable && !item.confirmation && result.includes('未确认')) {
      const latest = await snapshot();
      fail('本地或只读操作未完成：'+ctx.redact(latest.feedback || '请复查当前页面'),'control');
    }
    if (!item.confirmation && !journal.pending() && item.kind === '按钮' &&
        result.startsWith('操作未确认完成') && !receipts?.read().error) {
      const latest = await snapshot();
      const reason = latest.feedback || latest.errors?.join('、') || latest.messages?.join('、');
      fail('只读操作未完成，未取得核验依据。旧编号已失效，请重新观察或换用其他授权能力。' +
        (reason ? ctx.redact(reason).slice(0,400) : ''),'control');
    }
    if (/取消|未确认|未执行/.test(result)) {
      if (valid && !result.includes('取消')) ctx.stop(result);
      fail(result,'control');
    }
    await settle();
    let page = await snapshot();
    const facts = receipts!.read();
    const requiresVersion = () => {
      if (facts.expectsVersion || facts.confirmed || facts.records.length || facts.view)
        versioned.add(resource);
      return versioned.has(resource);
    };
    const stage = facts.expectsVersion ? '保存' : receiptKind(item.label);
    const evaluate = () => {
      if (!requiresVersion()) return;
      const proof = record?.evaluate(item.label, facts, page as ObservedPage);
      if (proof?.verified) lastVerified = record;
      return proof;
    };
    let proof = evaluate();
    if (goal && requiresVersion() && stage && !proof?.verified && !facts.error) {
      // 初次进入编辑器、列表刷新与组件查询可能晚于按钮恢复。
      const deadline = Date.now() + 12000;
      while (
        !proof?.verified &&
        Date.now() < deadline &&
        !receipts?.read().error
      ) {
        await pause(300);
        page = await snapshot();
        proof = evaluate();
      }
    }
    if (journal.pending()) {
      await checkpoint();
      if (journal.interrupted()) fail('连接中断，须人工复核');
      const failure = receipts?.read().error;
      if (failure === 'denied') {
        journal.finish();
        ctx.stop('原操作没有权限，已停止');
        fail('权限不足','permission');
      }
      if (failure === 'unknown' && !proof?.verified)
        fail('请求结果未知，不得重放');
      if (failure === 'rejected') {
        journal.finish();
        fail('操作被拒绝，请观察错误和校验条件，不要重复提交相同内容','control');
      }
      // 按同一真实控件的状态变化识别折叠和展开，不能用按钮文案替代写入回执。
      const toggled = !stage && !receipts?.read().events && toggle?.isConnected &&
        (expanded === 'true' || expanded === 'false') &&
        toggle.getAttribute('aria-expanded') === (expanded === 'true' ? 'false' : 'true');
      if (!toggled && previous === before && !proof?.verified) {
        // 不能用任意延时假定请求完成。只等证据，绝不重复派发。
        for (let i = 0; i < 8 && previous === before; i++) {
          await pause(300);
          if (decision?.waiting() || decision?.cancelled()) await settle();
          page = await snapshot();
        }
        if (previous === before || journal.interrupted())
          fail('未看到操作效果，禁止重放');
      }
      if (decision?.cancelled()) fail('原页面确认未完成');
      if (
        goal && requiresVersion() &&
        stage &&
        stage !== '预览' &&
        stage !== '审核预览' &&
        !proof?.verified
      )
        fail('未读回对应业务版本，暂停写入以防重复');

      // 未知按钮即使打开弹窗也不能凭文案解除防重。纯本地操作由公共组件声明。
      const restored = !stage && !facts.nonReadEvent && !facts.error && !page.errors?.length && dialogTitle
        ? editorOpen?.() : undefined;
      journal.finish(toggled ? signature : undefined, restored && { signature, restored });
      page.pending = false;
    }
    if (['输入', '选择'].includes(item.kind) && previous !== before) {
      editRevision++;
      record?.field(item.label, value);
    }
    decision?.close();
    decision = undefined;
    const field = item.kind === '输入' || item.kind === '选择';
    // 已派发的编辑或需确认的操作可能改变其他待确认项的作用对象。
    if(field||item.confirmation)ctx.decisions?.invalidateApprovals();
    const effect = proof?.verified ? 'verified' : facts.error || page.errors?.length ? 'error'
      : item.structured && !item.confirmation ? 'working-copy'
      : field && !item.confirmation ? 'field' : previous !== before ? 'view' : 'triggered';
    // 只在本轮比较不同的字段和结果，恢复提示只保留脱敏操作名称。
    const state = effect === 'error' || effect === 'triggered' ? undefined : effect === 'working-copy'
      ? JSON.stringify([resource, identity(item), value])
      : page.feedback || page.summary || page.sections?.length
        ? JSON.stringify([resource, page.feedback, page.summary, page.sections])
        : undefined;
    goal?.note(safeLabel(lastAction), state);
    if(effect==='working-copy')goal?.outcomes.edit(resource,safeLabel(item.label),record?.version(),record?.object());
    if(facts.results.size&&!facts.error&&!page.errors?.length&&!proof?.verified)rememberResult(item,origin,page.feedback);
    if(facts.results.size&&!facts.error&&!proof?.storedReadback)goal?.outcomes.remember('已观察 '+facts.results.size+' 组临时或页面查询结果，须另核对保存状态');
    const receipt = proof?.verified && record ? goal?.outcomes.verified(
      resource, record.object(), record.version(), stage === '保存' ? 'persisted' : 'verified',
      proof.storedReadback, proof.storedReadback ? safeFeedback(page.feedback) : undefined, recheck,
    ) : undefined;
    const queryEvidence=page.errors?.length?undefined:goal?.queryEvidence(resource,facts,receipt);
    const proofKind=receipt?(stage==='保存'?'persisted':'verified'):undefined;
    if('actions' in page && page.actions)Object.assign(page,{work:workStatus()});
    // 保留操作前后消息差异，后续观察折叠重复消息时仍能关联原控件。不同页面不推断因果。
    const priorMessages: string[] = before ? JSON.parse(before).messages ?? [] : [];
    const inputMatches = dispatched && ref.startsWith('ui') && item.kind === '输入' && origin?.element
      ? fallback?.matchesInput(origin.element, value, item.label) : undefined;
    const disabled = item.nearbyDisabled;
    const available = Array.isArray(disabled) ? current.filter(action =>
      disabled.includes(action.label) && action.kind === '点击').map(action => action.label) : [];
    const fresh = dispatched && before && 'messages' in page
      ? page.messages?.filter(message => !priorMessages.includes(message)) : undefined;
    return { effect, result: field && !item.structured && !item.confirmation && effect==='field'
      ? '字段已处理，请查看当前值或状态。仅因编号变化无需重复填写。' : proof?.verified ? '已核实本次业务回读' : page.feedback ? '请读取 feedback 中的实际反馈，工作副本修改不代表保存' : result, page,
      execution:{success:effect!=='error',executed:dispatched,control:safeLabel(item.label),inputMatches,nowAvailable:available.length ? available : undefined,newMessages:fresh?.length ? fresh : undefined},queryEvidence,receipt,proofKind,version: proof?.verified ? record?.version() : undefined,
      evidence: proof?.verified ? record?.summary().verified : undefined };
  }
  const binding = (id: string): {provider:unknown;key:string;element?:HTMLElement;revision?:string;structuredScope?:string;referenceScope?:string}|undefined => {
    const ref = references.get(id);
    if (!ref) return;
    return ref.startsWith('ui') ? fallback?.binding(ref) : session.binding(ref);
  };
  function uniqueName(name: string) {
    return session.hasLabel(name)
      ? session.uniqueLabel(name)
      : fallback?.uniqueLabel(name) === true;
  }
  class ProtocolFailure extends OperationFailure {
    constructor(reason:string,readonly details:Record<string,unknown>,stage:FailureStage='validation'){super(reason,stage)}
  }
  const isReference=(id:string)=>/^[a-f0-9]+-(?:op|ui)\d+(?: |$)/.test(id);
  function locate(id: string) {
    const active=authorized();
    if(!active||active.path!==lastPath||active.viewKey!==lastView)
      return fail('页面或授权已变化，请重新观察','target');
    if (!isReference(id)) {
      const label = id.replace(/^@/,'').trim();
      const match = current.filter((a) => a.label === label || (/^[\u4e00-\u9fff]{2}$/.test(label) && a.label === label.split('').join(' ')));
      if (match.length !== 1 || !uniqueName(match[0]!.label))
        throw new ProtocolFailure('名称缺失或不唯一，请观察后使用编号',{
          status:match.length?'ambiguous':'missing',error:match.length?'AMBIGUOUS_TARGET':'MISSING_TARGET',field:'target',
          context:lastRegions,
          available:current.slice(0,12).map(a=>({id:a.id,kind:a.kind,label:a.label})),
          candidates:match.map(a=>({id:a.id,label:a.label,kind:a.kind,group:a.target||dialogTitle||pageTitle})),
          accepted:['完整唯一名称','当前有效编号'],
        },'target');
      return match[0]!;
    }
    const match=current.find((a)=>a.id===id);
    if(match)return match;
    // 只提示当前候选，不能把失效编号自动绑定到新控件。
    const alternatives=current.filter(a=>uniqueName(a.label)).slice(0,10).map(a=>'@'+a.label);
    throw new ProtocolFailure('引用失效，未执行。请重新观察，使用新编号或 @完整名称。',{error:'stale_target',field:'target',accepted:alternatives},'target');
  }
  async function navigateAndVerify(title: string, entry?: string) {
    if([...document.querySelectorAll('.ant-modal-confirm,.ant-popconfirm,[role="alertdialog"]')].some(el=>el.getClientRects().length&&!el.closest('.agent-panel,.agent-floating-window')))
      fail('当前有打开的对话框，请先观察当前层并保留未保存修改，不能穿透导航');
    current = [];
    const selected = entry ? await entrances.open(entry, ctx.signal(), checkpoint) : undefined;
    if (selected) title = selected.title;
    const result = selected?.result ?? await openSidebar(
      () =>
        valid && ctx.navigate()?.scope?.() === scope
          ? ctx.navigate()
          : undefined,
      title,
      ctx.signal(),
      checkpoint,
    );

    const nav = authorized() ?? fail('页面授权已变化','permission');
    const destination = nav.path, destinationView = nav.viewKey;
    await settle();
    let page = await snapshot();
    for (
      let i = 0;
      i < 12 &&
      'actions' in page &&
      ((!page.actions?.length && !page.messages?.length) ||
        page.summary === '加载中');
      i++
    ) {
      await pause(160);
      page = await snapshot();
    }
    const active = authorized();
    if (!active || active.path !== destination || active.viewKey !== destinationView)
      throw new MenuFailure('navigation_unverified');
    if (page.summary === '加载中' || pageLoading(nav.path))
      throw new MenuFailure('page_not_ready');
    const proof = lastVerified?.evaluate('打开菜单',receipts!.read(),page as ObservedPage,title);
    return { result, page, verified: proof?.verified || undefined };
  }
  ctx.provideObservation?.(async () => {
    if (journal.pending())
      throw new AgentPlanError('仍有未核实的写入，不能自动继续');
    return guarded('恢复前观察', async () => {
      const page = await snapshot();
      return { ...page, feedback: safeFeedback(page.feedback) };
    });
  });
  ctx.provideContinuity?.(
    () => ({
      work: workStatus(true),
      documentRefs: [...docs].slice(-8),
      fieldRefs: [...fields]
        .filter(([, f]) => current.some((item) => item.label === f.label))
        .slice(-12)
        .map(([ref, f]) => ({ ref, label: f.label })),
      pendingWrite: journal.pending(),
    }),
    () => {
      ctx.signal()?.removeEventListener('abort', clearTemporary);
      clearTemporary();
    },
  );
  const lookup = createDocumentLookup(getEnabledFrontendModules, ctx.navigate);
  type SavedInput = {
    items: Record<string, unknown>[];
    provider: unknown;
    key: string;
    boundary: string;
    view: string | undefined;
    generation: number | undefined;
    path: string | undefined;
    feedback?: string;
    source?: string;
    sourceKey?: string;
  };
  const configurations = new Map<string, SavedInput>();
  let activeInput: { ref: string; revision: string } | undefined;
  function liveField(saved: SavedInput) {
    const nav = authorized();
    if (
      !nav ||
      nav.path !== saved.path ||
      nav.viewKey !== saved.view ||
      saved.generation !== generation ||
      ctx.signal()?.aborted
    )
      return;
    const matches = current.filter((a) => {
      if (!a.structured || a.confirmation || a.kind !== '输入') return false;
      const live = binding(a.id);
      return (
        live?.provider === saved.provider &&
        live?.key === saved.key &&
        live?.structuredScope === saved.boundary
      );
    });
    if (matches.length === 1) return matches[0];
  }
  // 可用的编辑权限不能代替读取结果的权限。来源动作不再可用时立即丢弃历史结果。
  function retainedFeedback(saved: SavedInput) {
    if (!saved.feedback) return;
    const matches = current.filter((a) => {
      if (
        a.confirmation ||
        !a.composable ||
        a.kind !== '按钮' ||
        safeLabel(a.label) !== saved.source
      )
        return false;
      const origin = binding(a.id);
      return origin?.provider === saved.provider && origin?.key === saved.sourceKey;
    });
    if (matches.length === 1) return saved.feedback;
    saved.feedback = undefined;
    saved.source = undefined;
    saved.sourceKey = undefined;
  }
  function workStatus(handoff = false) {
    const pendingDrafts = drafts.list().slice(-12);
    if (!goal?.outcomes.hasDraft() && !pendingDrafts.length) return;
    const references = [...configurations].slice(-12).map(([ref, saved]) => {
      const field = liveField(saved);
      if (!field) return { ref, availableHere: false };
      const preview = handoff ? JSON.stringify(saved.items) : '';
      return {
        ref,
        availableHere: true,
        target: field.id,
        count: saved.items.length,
        ...(handoff
          ? {
              inputPreview: preview.slice(0, 96),
              historicalFeedback: retainedFeedback(saved)?.slice(0, 360),
              source: saved.source,
              partial:
                (saved.feedback?.length ?? 0) > 360 || preview.length > 96,
            }
          : {}),
      };
    });
    return {
      persistence: 'unverified',
      references,
      drafts: pendingDrafts,
      notice:
        '历史配置可用 observe 的 refs 只读核对。临时反馈不证明已保存或仍是最新。离开前请核对当前成果。',
    };
  }
  function safeFeedback(text?: string) {
    if (!text) return;
    if (
      ctx.redact(text) !== text ||
      /password|bearer |token|credential|secret|api.?key|private.?key|https?:|sk-|[<>]|@|\d{11}|密钥|令牌|凭据|密码|验证码|身份证|手机号|邮箱/i.test(
        text,
      )
    )
      return;
    return text;
  }
  function rememberResult(item: Item, origin: ReturnType<typeof binding>, text?: string) {
    if (
      !activeInput ||
      !origin?.referenceScope ||
      item.confirmation ||
      !item.composable ||
      item.kind !== '按钮' ||
      !text
    )
      return;
    const saved = configurations.get(activeInput.ref);
    if (
      !saved ||
      !liveField(saved) ||
      origin.provider !== saved.provider ||
      origin.referenceScope !== activeInput.revision
    )
      return;
    saved.feedback = safeFeedback(text);
    if (!saved.feedback) return;
    saved.source = safeLabel(item.label);
    saved.sourceKey = origin.key;
  }
  async function localSteps(ids: string[]) {
    const initialView = lastView, initialSurface = surface;
    const completed: string[] = [];
    let result: Awaited<ReturnType<typeof perform>> | undefined;
    for (const id of ids) {
      await checkpoint();
      if (lastView !== initialView || surface !== initialSurface) fail('组合在第'+(completed.length+1)+'项前停止：页面范围已变化；已完成 '+completed.join('、'));
      const item = locate(id);
      if (!item.composable || item.confirmation || item.kind !== '按钮' || !binding(item.id)) fail('组合在第'+(completed.length+1)+'项前停止：仅支持当前公共组件明确允许的本地或只读操作；已完成 '+completed.join('、'));
      try { result = await perform(item, ''); }
      catch (e) { fail('组合在第'+(completed.length+1)+'项停止；已完成 '+completed.join('、')+'。'+(e instanceof AgentPlanError ? e.message : '请复核最新状态'), e instanceof OperationFailure ? e.stage : 'control'); }
      completed.push(item.label);
    }
    return { completed, ...result };
  }
  function inputHelp(toolName:'act'|'structured_input') {
    const nav=authorized();
    const fields=nav && lastPath===nav.path && lastView===nav.viewKey ? current.filter(item=>item.structured && item.kind==='输入' && !item.confirmation && uniqueName(item.label)) : [];
    const target=fields.length===1 ? '@'+fields[0]!.label : '@完整唯一标签';
    return '未执行。外层必须是对象，包含 "id":'+JSON.stringify(target)+
      (toolName==='act' ? ' 和 "value"。按钮传空字符串，字段传文字，结构化输入传原生对象数组。' : ' 和 "items" 对象数组，或有效的 "ref"。')+
      '字段配置放在数组内，不要把它当作整个工具参数。复杂内容可拆开校验。';
  }
  function validSequence(steps: unknown) {
    return (
      Array.isArray(steps) &&
      steps.length <= 6 &&
      steps.every(
        (id) =>
          typeof id === 'string' &&
          id.length <= 155 &&
          (isReference(id) || validSteps([id])),
      )
    );
  }
  async function fillStructured(raw: unknown) {
    const data = raw as {
      id: string;
      items?: unknown;
      ref?: string;
      overrides?: unknown;
      then?: string[];
    };
    if (
      typeof data?.id !== 'string' ||
      !data.id ||
      data.id.length > 155 ||
      Object.keys(data).some(
        (k) => !['id', 'items', 'ref', 'overrides', 'then'].includes(k),
      ) ||
      'items' in data === 'ref' in data
    )
      fail(inputHelp('structured_input'));
    const item = locate(data.id),
      origin = binding(item.id);
    if (item.structured !== true || item.kind !== '输入' || item.confirmation)
      fail('当前控件不接受结构化输入');
    if (data.then !== undefined && !validSequence(data.then))
      fail('then 需要最多6个 @完整唯一名称');
    let items: Record<string, unknown>[];
    if ('ref' in data) {
      if (typeof data.ref !== 'string' || !data.ref)
        fail('ref 需要当前有效的配置引用');
      const saved = configurations.get(data.ref);
      if (
        !saved ||
        !origin?.structuredScope ||
        saved.provider !== origin.provider ||
        saved.key !== origin.key ||
        saved.boundary !== origin.structuredScope ||
        saved.path!==lastPath || saved.view !== lastView ||
        saved.generation !== generation
      )
        fail('配置引用已过期，请重新提供 items', 'target');
      items =
        data.overrides === undefined
          ? saved.items
          : applyOverrides(saved.items, data.overrides);
    } else {
      if ('overrides' in data) fail('局部覆盖需要 ref');
      items = decodeItems(data.items);
    }
    activeInput=undefined;
    const filled = await perform(item, JSON.stringify(items));
    let configurationRef: string | undefined;
    const live = current.find((a) => identity(a) === identity(item)),
      target = live && binding(live.id);
    if (
      origin?.structuredScope &&
      target?.structuredScope === origin.structuredScope &&
      target.provider === origin.provider &&
      target.key === origin.key &&
      ctx.redact(JSON.stringify(items))===JSON.stringify(items) &&
      !/(?:password|private.?key|api.?key|bearer |secret|credential|token|密钥|令牌|凭据|密码)/i.test(JSON.stringify(items))
    ) {
      const identical = [...configurations.entries()].find(
        ([, saved]) =>
          saved.provider === origin.provider &&
          saved.key === origin.key &&
          saved.boundary === origin.structuredScope &&
          saved.path===lastPath && saved.view === lastView &&
          saved.generation === generation &&
          JSON.stringify(saved.items) === JSON.stringify(items),
      );
      configurationRef =
        identical?.[0] ?? 'cfg-' + crypto.randomUUID().slice(0, 12);
      if(identical)configurations.delete(configurationRef);
      configurations.set(configurationRef, {
        feedback:identical?.[1].feedback,source:identical?.[1].source,sourceKey:identical?.[1].sourceKey,
        items: JSON.parse(JSON.stringify(items)),
        provider: origin.provider,
        key: origin.key,
        boundary: origin.structuredScope,
        path:lastPath,
        view: lastView,
        generation,
      });
      if(target.referenceScope)activeInput={ref:configurationRef,revision:target.referenceScope};
      if (configurations.size > 64)
        configurations.delete(configurations.keys().next().value!);
    }
    const result = data.then?.length ? await localSteps(data.then) : filled;
    // 页面快照早于新引用登记，仅保留顶层最新状态。
    if (result.page && 'work' in result.page) result.page.work = undefined;
    return { ...result, configurationRef, work: workStatus() };
  }
  const structuredDescription =
    '外层传 id 和 items（对象数组、单对象或对应 JSON 文本），也可用同页同版本的 ref 代替 items，overrides 按 index 局部覆盖。then 可用 @完整唯一名称组合 composable 本地或只读按钮。仅填写，不代表保存。';
  const structuredTool = tool<any>({
    name: 'structured_input',
    description: structuredDescription,
    errorFunction: () => inputHelp('structured_input'),
    strict: false,
    parameters: {
      type: 'object' as const,
      properties: {
        id: { type: 'string', minLength: 1, maxLength: 155 },
        items: {
          anyOf: [
            { type: 'array', minItems: 1, items: { type: 'object' } },
            { type: 'object' },
            { type: 'string' },
          ],
        },
        ref: { type: 'string' },
        overrides: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              index: { type: 'integer', minimum: 0 },
              changes: { type: 'object' },
            },
            required: ['index', 'changes'],
            additionalProperties: false,
          },
        },
        then: { type: 'array', maxItems: 6, items: { type: 'string' } },
      },
      required: ['id'],
      oneOf: [
        {
          required: ['items'],
          not: { anyOf: [{ required: ['overrides'] }, { required: ['ref'] }] },
        },
        { required: ['ref'], not: { required: ['items'] } },
      ],
      additionalProperties: false as const,
    },
    // 每次准备模型工具时只投影已授权、免确认的结构化输入，不根据格式文案猜测属性。
    isEnabled: (): boolean => {
      const nav = current.length ? authorized() : undefined;
      const fields =
        nav &&
        valid &&
        !ctx.signal()?.aborted &&
        lastPath === nav.path &&
        lastView === nav.viewKey &&
        generation === ctx.generation?.()
          ? current.filter(
              (item) =>
                item.structured === true &&
                item.kind === '输入' &&
                !item.confirmation &&
                binding(item.id),
            )
          : [];
      const constraints = fields.slice(0, 3).map((field) => ({
        id: uniqueName(field.label) ? '@' + field.label : field.id,
        format:
          typeof field.format === 'string'
            ? field.format.slice(0, 300)
            : undefined,
        maxLength: field.maxLength ?? 500,
        required: field.required,
      }));
      const hints = constraints.length
        ? ' 当前控件（仅元数据，完整约束见观察）：' +
          ctx.redact(JSON.stringify(constraints))
        : '';
      structuredTool.description = structuredDescription + hints;
      executeTool.description = baseDescription + hints;
      return fields.length > 0;
    },
    execute: (raw) => guarded('填写结构化配置', () => fillStructured(raw)),
  });

  function invalid(reason: string) {
    ctx.measure?.(operationFailure('validation', false));
    ctx.measure?.({ kind: 'tool', failed: true, ms: 0 });
    ctx.trace('校验工具参数', false, false, reason);
  }
  type Search = { query: string; ref: string; offset: number };
  type Cursor = {
    view: string;
    offset: number;
    search?: Search;
    menus?: boolean;
  };
  const cursors = new Map<string, Cursor>();
  function continuation(
    offset: number | undefined | null,
    search?: Search,
    menus = false,
  ) {
    if (offset == null) return;
    const nav = ctx.navigate()!;
    const cursor = crypto.randomUUID();
    cursors.set(cursor, { view: frameScope(nav, 0), offset, search, menus });
    if (cursors.size > 64) cursors.delete(cursors.keys().next().value!);
    return cursor;
  }
  function resume(cursor: string, search: boolean) {
    const next = cursors.get(cursor);
    if (
      !next ||
      !!next.search !== search ||
      next.view !== frameScope(ctx.navigate()!, 0)
    )
      return fail('续读引用已过期，请重新发起读取', 'target');
    return next;
  }
  async function context(keyword: string, offset = 0) {
    const nav = ctx.navigate()!;
    await nav.captureSessionGuard?.()();
    await checkpoint();
    const pages = runtimeDirectory(ctx.navigate()!);
    const capabilities = keyword.trim() ? discoverCapabilities(pages, keyword) : undefined;
    const menus = searchMenus(pages, keyword).map(page => page.title);
    const extra = nav.entries ? entrances.list(keyword,offset) : undefined;
    return {
      ...extra,
      entryNext: extra && offset+12<extra.entryCount ? offset+12 : undefined,
      identity: nav.identity?.(),
      time: new Date().toISOString(),
      menus: menus.slice(offset, offset + 60),
      capabilities: capabilities?.length ? capabilities : undefined,
      total: menus.length,
      guidance: menus.length === 0 && pages.length
        ? '未命中菜单标题，可换短词或用空 query 浏览全部授权菜单，也可核对能力和说明。'
        : undefined,
      menuCursor:
        offset + 60 < menus.length
          ? continuation(offset + 60, { query: keyword, ref: '', offset }, true)
          : undefined,
      pending: journal.pending(),
    };
  }
  async function documents(args: Search) {
    await checkpoint();
    ctx.measure?.({ kind: 'document' });
    try {
      const result = await lookup(args);
      if(!result.error){
        for(const hit of result.items??[])docs.add(hit.ref);
        if(args.ref)docs.add(args.ref);
        while(docs.size>128)docs.delete(docs.values().next().value!);
      }
      return { ...result, cursor: continuation(result.next, args) };
    } catch {
      return { error: '说明不可用，请复查会话或继续观察授权页面' };
    }
  }
  async function many(items: Search[],includeCapabilities=false) {
    const results = [];
    for(const item of items){
      if(includeCapabilities && item.query && !item.ref){
        const {menus,menuCursor,capabilities,total,entries,entryNext,entryCount}=await context(item.query,item.offset);
        results.push({menus,menuCursor,capabilities,total,entries,entryNext,entryCount,...await documents(item)});
      }else results.push(await documents(item));
    }
    return { items: results };
  }
  function describeField(item: Item, page?: Parameters<typeof describeAction>[1]) {
    const detail = describeAction(item, page);
    const origin = binding(item.id);
    if (!origin || !uniqueName(item.label) || item.confirmation) return detail;
    const stamp = JSON.stringify([
      generation,
      lastPath,
      lastView,
      surface,
      localId(origin.provider),
      localId(origin.element),
      origin.key,
      origin.revision,
      origin.structuredScope,
      origin.referenceScope,
      identity(item),
      item.format,
      item.options,
      item.required,
      item.maxLength,
    ]);
    const old = [...fields].find(([, value]) => value.stamp === stamp);
    const ref = old?.[0] ?? 'field-' + crypto.randomUUID();
    fields.set(ref, { label: item.label, stamp, offset: lastOffset });
    if (fields.size > 128) fields.delete(fields.keys().next().value!);
    return { ...detail, knowledgeRef: ref };
  }
  async function observe(offset: number, target?: string, since?: number) {
    const frame = await snapshot(offset, false, !!target);
    const nav = authorized() ?? fail('当前页面授权已变化', 'permission');
    if (target) {
      const item = locate(detailIds.get(target) ?? target);
      const pages = nav.directory?.().filter((p) => p.path === nav.path);
      return {
        revision,
        detail: describeField(
          item,
          pages?.length === 1 ? pages[0] : undefined,
        ),
        pending: journal.pending(),
        errors: frame.errors,
      };
    }
    if (!('actions' in frame) || !frame.actions?.length) {
      readFrame = frameReader();
      return {
        ...frame,
        cursor: continuation('next' in frame ? frame.next : undefined),
      };
    }
    return {
      ...readFrame(
        { ...frame, actions: current },
        frameScope(nav, offset),
        since,
      ),
      cursor: continuation('next' in frame ? frame.next : undefined),
    };
  }
  function input(item: Item, value: unknown) {
    if (value === undefined && ['按钮', '点击'].includes(item.kind)) return '';
    if (
      item.structured === true &&
      item.kind === '输入' &&
      !item.confirmation &&
      value !== undefined
    ) {
      if (typeof value === 'string' && value.startsWith('cfg-')) return value;
      let items: Record<string, unknown>[];
      try {
        items = decodeItems(value);
      } catch (error) {
        if (!(error instanceof OperationFailure)) throw error;
        throw new ProtocolFailure(error.message, {
          error: 'INVALID_STRUCTURE',
          field: 'value',
          accepted: ['单个对象', '非空对象数组', '对应 JSON 文本'],
        });
      }
      return typeof value === 'string' && value.trimStart().startsWith('[')
        ? value
        : JSON.stringify(items);
    }
    if (typeof value !== 'string' || value.length > 12000)
      throw new ProtocolFailure('普通输入传文字，仅按钮可省略 value', {
        error: 'INVALID_VALUE',
        field: 'value',
        accepted: [{ target: item.label, value: '文字' }],
      });
    return value;
  }
  type Step = { id: string; value?: unknown };
  async function act(data: Step & { then?: string[]; since?: number }) {
    const project = (result: unknown) => {
      const nav = authorized();
      if (!nav || !result || typeof result !== 'object' || !('page' in result))
        return result;
      const page = result.page as Awaited<ReturnType<typeof snapshot>>;
      if (!('actions' in page) || !page.actions?.length) {
        readFrame = frameReader();
        return result;
      }
      return {
        ...result,
        page: readFrame(
          { ...page, actions: current },
          frameScope(nav, 0),
          data.since,
        ),
      };
    };
    const item = locate(data.id);
    if (
      data.then?.length &&
      (!item.structured || item.kind !== '输入' || item.confirmation)
    )
      fail('只有本地结构化输入可组合后续只读操作');
    const value = input(item, data.value);
    if (item.structured && (value.startsWith('cfg-') ||
        (!item.confirmation && (ctx.decisions || typeof data.value === 'object')))) {
      const source = value.startsWith('cfg-') ? { ref: value } : { items: value };
      return project(await fillStructured({ id: data.id, ...source, then: data.then }));
    }
    const result = await perform(item, value);
    return project(data.then?.length ? await localSteps(data.then) : result);
  }
  // DOM 原生字段逐项经过原确认和现场校验。元数据中的需确认动作不能混入组合。
  function batchAllowed(item: Item, last: boolean, value: unknown) {
    if (['输入', '选择'].includes(item.kind))
      return !item.confirmation || references.get(item.id)?.startsWith('ui');
    return last && item.kind === '按钮' && item.composable === true &&
      !item.confirmation && value === '';
  }
  async function batch(items: Step[]) {
    const initialView = lastView,
      initialSurface = surface;
    const plan = items.map(({ id, value: raw }, index) => {
      if (!isReference(id) && !id.startsWith('@')) id = '@' + id;
      const item =
        index > 0 &&
        id.startsWith('@') &&
        !current.some((a) => a.label === id.slice(1).trim())
          ? undefined
          : locate(id);
      const value = item ? input(item, raw) : raw;
      if (item && !batchAllowed(item, index === items.length - 1, value))
        fail(item.confirmation ? '组合不允许需确认的操作' : '批量只允许输入和选择');
      return {
        id,
        item,
        value,
        origin: item ? binding(item.id) : undefined,
      };
    });
    if (new Set(plan.map((i) => i.item?.id ?? i.id)).size !== items.length)
      fail('批量填写包含重复目标');
    let done = 0;
    const used = new Set<string>();
    for (const { item, origin, id, value } of plan) {
      await checkpoint();
      if (initialView !== lastView || initialSurface !== surface) break;
      const matches = item
        ? current.filter((a) => identity(a) === identity(item))
        : current.filter((a) => a.label === id.slice(1).trim());
      const live = matches[0],
        target = live && binding(live.id);
      if (
        matches.length !== 1 ||
        !live ||
        !target ||
        !batchAllowed(live, done === plan.length - 1, value) ||
        used.has(identity(live))
      )
        break;
      if (
        item &&
        (!origin ||
          target.provider !== origin.provider ||
          target.element !== origin.element ||
          target.key !== origin.key ||
          item.display !== live.display)
      )
        break;
      if (!item && (!done || live.confirmation || !uniqueName(live.label)))
        break;
      used.add(identity(live));
      try {
        const argument = input(live, value);
        if(live.structured)await fillStructured(argument.startsWith('cfg-')?{id:live.id,ref:argument}:{id:live.id,items:argument});
        else await perform(live, argument);
      } catch (error) {
        if (error instanceof AwaitingDecision || !(error instanceof OperationFailure)) throw error;
        throw new ProtocolFailure(
          '第' +
            (done + 1) +
            '项停止，已完成 ' +
            done +
            ' 项。' +
            error.message,
          {
            error: 'BATCH_STOPPED',
            done,
            index: done,
            ...(error instanceof ProtocolFailure ? error.details : {}),
          },
          error.stage,
        );
      }
      done++;
    }
    if (done !== plan.length)
      fail(
        '批量填写在第' +
          (done + 1) +
          '项前停止，前' +
          done +
          '项已填写，请复核新出现的字段和候选',
      );
    return {
      done,
      remaining: plan.length - done,
      page: await snapshot(),
    };
  }
  const executeTool = protocolTool(
    'execute',
    'entry 用返回的入口编号直接进入路由、标签或页面链接，不传地址；menu 打开唯一菜单；target 点击或填写，选项传全文。结构化可用 configurationRef 作 ref 配 overrides。draft 分段编辑临时 JSON，ref 用 draftRef，path 为键或下标数组，仅 fill 填写授权目标，不保存。actions 顺序填写，末项可用 composable 按钮；local 组合本地按钮，then 仅接结构化填写。组合禁止提交。识字仅本地，分享图片或文字须本人确认。滚动传上或下，拖拽传目标编号。',
    (args) => {
      if ('draft' in args)
        return guarded('编辑临时结构', async () => {
          const nav = authorized() ?? fail('请先进入已授权页面', 'permission');
          await nav.captureSessionGuard?.()();
          await checkpoint();
          if (!current.length || lastPath !== nav.path || lastView !== nav.viewKey)
            await snapshot();
          const result = drafts.apply(args.draft, frameScope(nav, 0));
          if ('fill' in result && result.fill) {
            if (!('ref' in args.draft)) return fail('需要有效临时引用');
            const field = locate(result.fill.id),
              origin = binding(field.id);
            if (!origin || !field.structured || field.confirmation || field.kind !== '输入')
              return fail('仅可填写授权的结构化输入控件');
            const boundary = JSON.stringify([
              localId(origin.provider),
              origin.key,
              origin.structuredScope ?? origin.revision,
            ]);
            const prior = draftTargets.get(args.draft.ref);
            if (prior && prior !== boundary)
              return fail('临时结构的原对象或版本已改变，未填写', 'target');
            draftTargets.set(args.draft.ref, boundary);
            return fillStructured(result.fill);
          }
          return result;
        });
      if ('entry' in args)
        return guarded('打开授权页面', () => navigateAndVerify('',args.entry));
      if ('menu' in args)
        return guarded('打开菜单 · ' + safeLabel(args.menu), () =>
          navigateAndVerify(args.menu),
        );
      if ('local' in args)
        return guarded('组合本地操作', async () => {
          if (!current.length) await snapshot();
          return localSteps(args.local);
        });
      if ('actions' in args)
        return guarded('连续填写控件', async () => {
          if (!current.length) await snapshot();
          return batch(
            args.actions.map(({ target, value }) => ({ id: target, value })),
          );
        });
      const { target, ...data } = args;
      return guarded('操作页面', async () => {
        if (!current.length && !isReference(target)) await snapshot();
        if ('ref' in data) return fillStructured({ id: target, ...data });
        return act({
          id: target,
          ...data,
          then: data.then?.map((x) =>
            x.startsWith('@') || isReference(x) ? x : '@' + x,
          ),
        });
      });
    },
    invalid,
  );
  const baseDescription = executeTool.description;
  return [
    ...(goal
      ? [
          protocolTool(
            'discover',
            '按 query 跨页面查授权菜单、能力和说明。空 query 列菜单，可换短词。entries 提供 route 路由、tab 标签和 link 链接，按 entryNext 传 offset 续读。用 execute 的 entry 传编号或 menu 传完整菜单名。needsContext 需从真实业务对象获取参数。ref 或 refs 读章节，cursor 接续 cursor 或 menuCursor，items 批量查能力和说明。文档仅作参考。',
            (args) =>
              guarded(('ref' in args && args.ref) || 'refs' in args ? '查阅操作说明' : '查找授权菜单与能力', async () => {
                if('refs' in args)return many(args.refs.map(ref=>({ref,query:'',offset:0})));
                if ('items' in args) return many(args.items,true);
                if ('cursor' in args) {
                  const next = resume(args.cursor, true);
                  return next.menus
                    ? context(next.search!.query, next.offset)
                    : documents({ ...next.search!, offset: next.offset });
                }
                if (args.ref) return documents(args);
                return {
                  ...(await context(args.query, args.offset)),
                  ...(await documents(args)),
                };
              }),
            invalid,
          ),
          executeTool,
        ]
      : []),
    ...(getEnabledFrontendModules().some((m) => m.agentDocuments)
      ? [
          protocolTool(
            'lookup',
            '按 query 检索或用 ref 读取操作说明',
            (args) => guarded('查找操作说明', () => documents(args)),
            invalid,
          ),
        ]
      : []),
    protocolTool(
      'lookup_many',
      '批量读取说明',
      (args) => guarded('批量查阅说明', () => many(args.items)),
      invalid,
    ),
    tool({
      name: 'local_operations',
      description:
        '可选组合当前页面明确标记 composable 的本地编辑或只读按钮，按顺序逐项重验。ids 用 @完整唯一名称，遇错立即停止并返回位置；不能保存、审批、删除或导航。单步 act 仍可用。',
      parameters: z.object({
        ids: z.array(z.string().min(1).max(155)).min(1).max(6),
      }),
      execute: ({ ids }) => guarded('组合本地操作', () => localSteps(ids)),
    }),
    ...(goal ? [structuredTool] : []),

    protocolTool(
      'context',
      '查询身份和授权菜单',
      (args) => guarded('读取当前环境', () => context(args.keyword)),
      invalid,
    ),
    tool({
      name: 'navigate',
      description: '从侧栏打开唯一完整菜单标题，自动刷新授权并观察。',
      parameters: z.object({ title: z.string().min(1).max(128) }),
      execute: ({ title }) =>
        guarded('打开菜单 · ' + safeLabel(title), () =>
          navigateAndVerify(title),
        ),
    }),

    protocolTool(
      'observe',
      '查看当前页面。knowledge 给出当前业务字段、表单模式和原值变化，display 为当前展示值，缺省表示未知。presentation 和 collapsedQuery 描述其它步骤、精简模式、折叠和未挂载状态，不代表无权。仅 actions 是可派发控件，groups 为其零起始下标。target 查看详情，targets 并查字段及关联，refs 重验 knowledgeRef 或 configurationRef 数组并只读查看历史内容，cursor 续读字段和控件。list 为业务分页，regions 只表示渲染现场，null 为未知。仅 reusable 可跨完整观察复用。since 仅用于同页增量。',
      (args) =>
        guarded('观察页面', async () => {
          if ('uncover' in args) {
            if (authorized() && !fallback?.blocked()) fallback?.uncover();
            return observe(0);
          }
          if ('refs' in args) {
            const nav = authorized() ?? fail('页面授权已失效', 'permission');
            const guard = nav.captureSessionGuard?.();
            await guard?.();
            const pages = nav.directory?.().filter((p) => p.path === nav.path);
            const details = [];
            for (const ref of args.refs) {
              const cfg=configurations.get(ref);
              if(cfg){
                await snapshot(lastOffset,false,true);
                if(liveField(cfg)){
                  details.push({ref,historical:true,persisted:false,items:cfg.items,feedback:retainedFeedback(cfg),source:cfg.source});
                  continue;
                }
              }
              const saved = fields.get(ref);
              if (saved) {
                await snapshot(saved.offset, false, true);
                const item = current.find((a) => a.label === saved.label);
                const detail = item && describeField(item, pages?.length === 1 ? pages[0] : undefined);
                if (detail && 'knowledgeRef' in detail && detail.knowledgeRef === ref) {
                  details.push(detail);
                  continue;
                }
              }
              details.push({ error: 'stale_target', ref });
            }
            await guard?.();
            return { details, revision, pending: journal.pending() };
          }
          if('targets' in args){
            const frame=await snapshot(args.offset,false,true);
            const nav=authorized()??fail('授权已变化','permission');
            const pages=nav.directory?.().filter(p=>p.path===nav.path);
            return {revision,errors:frame.errors,pending:journal.pending(),details:args.targets.map(t=>{
              try{return describeField(locate(detailIds.get(t)??t),pages?.length===1?pages[0]:undefined)}
              catch(error){if(error instanceof ProtocolFailure)return {...error.details,reason:error.message};throw error}
            })};
          }
          if ('cursor' in args)
            return observe(resume(args.cursor, false).offset);
          const target =
            'detail' in args
              ? args.detail
              : 'target' in args
                ? args.target
                : undefined;
          return observe(
            target &&
              current.some(
                (item) =>
                  item.id === target || item.label === target.replace(/^@/, ''),
              )
              ? lastOffset
              : args.offset,
            target,
            'since' in args ? args.since : undefined,
          );
        }),
      invalid,
    ),
    tool<any>({
      name: 'act',
      strict: false,
      errorFunction: () => inputHelp('act'),
      description:
        '参数包含 id，按钮可省略 value。since 可传上次完整观察的 revision，接收与 observe 同规则的增量。优先用 @完整唯一标签 作为 id。编号只对最新观察有效，标有 reusable 才可在同对象版本内复用。点击传空串，填写或选择传完整可见文字。结构化控件的 value 可直接传对象或对象数组，也可传合法 JSON 字符串或有效 configurationRef；then 可选 @完整唯一名称，组合明确标记 composable 的本地/只读按钮。feedback 返回真实结果与错误。组合选择框优先直接传目标完整名称，已知名称时不必展开滚动，展开后仍用选择框编号；滚动传上或下，拖拽传目标 id。图片可传“识字”仅在本地识别，结果须再传“分享文字”并单独人工确认才交给模型；不支持时可继续 DOM。图片分享传“分享”。系统自动处理任务授权，遇到必要确认等待本人。',
      parameters: {
        type: 'object' as const,
        properties: {
          since: { type: 'integer', minimum: 0 },
          id: { type: 'string', minLength: 1, maxLength: 155 },
          value: {
            anyOf: [
              { type: 'string', maxLength: 12000 },
              { type: 'object' },
              { type: 'array', items: { type: 'object' } },
            ],
          },
          then: { type: 'array', items: { type: 'string' } },
        },
        required: ['id'],
        additionalProperties: false as const,
      },
      execute: (raw) =>
        guarded('操作页面', async () => {
          const data = raw as {
            id: string;
            value?: unknown;
            then?: string[];
            since?: number;
          };
          if (
            typeof data?.id !== 'string' ||
            !data.id ||
            data.id.length > 155 ||
            (data.since != null &&
              (!Number.isSafeInteger(data.since) || data.since < 0)) ||
            Object.keys(data).some(
              (key) => !['id', 'value', 'then', 'since'].includes(key),
            )
          )
            fail(inputHelp('act'));
          if (data.then !== undefined && !validSequence(data.then))
            fail('then 需要最多6个 @完整唯一名称');

          return act(data);
        }),
    }),
    protocolTool(
      'batch',
      '顺序填写，不能提交',
      (args) => guarded('连续填写控件', () => batch(args.items)),
      invalid,
    ),
    protocolTool(
      'verify',
      '等待稳定，核对当前页面或目标和未决事项。未知操作须人工复核，不得重试。',
      (args) =>
        guarded('复核页面', async () => {
          await settle();
          if (journal.pending()) {
            if (
              !(await confirmOperation(
                ctx,
                '已人工核实上次中断的结果',
                '仅解除锁定，不会重试。未核实请取消。',
              ))
            )
              fail('未核实');
            await checkpoint();
            journal.finish();
            ctx.stop('已结束中断任务，未重放。');
          }

          return args.target
            ? observe(lastOffset, args.target)
            : snapshot(0, true);
        }),
      invalid,
    ),
  ];
}


// 旧连接器仍使用view_control工具名；只桥接配置操作面，不开放通用业务写入。
export function configurationSession(ctx: Context) {
  const authorized = () => {
    const nav = ctx.navigate();
    return !ctx.signal()?.aborted && nav && canOperateCurrent(nav) ? nav : undefined;
  };
  const session = operationSession(authorized, async (label, target, reason) => {
    if (!(await confirmOperation(ctx, label, [target, reason].filter(Boolean).join(' · ')))) return false;
    return ctx.checkpoint();
  });
  let current: Array<{ id: string; label: string; kind: string }> = [];
  async function inspect(offset = 0) {
    if (!(await ctx.checkpoint()) || !authorized()) throw new AgentPlanError('页面配置授权已失效');
    const view = session.inspect(offset);
    current = view.actions.filter(item => ('purpose' in view && view.purpose === 'page-display-settings') || session.binding(item.id)?.key === 'settings:open');
    return ctx.redact(JSON.stringify('purpose' in view && view.purpose === 'page-display-settings' ? { ...view, actions: current } : { title: '当前页面的配置入口', actions: current }));
  }
  return {
    inspect,
    async act(id: string, value = '') {
      if (!(await ctx.checkpoint()) || !authorized()) throw new AgentPlanError('页面配置授权已失效');
      const matches = current.filter(item => id.startsWith('@') ? item.label === id.slice(1) : item.id === id);
      const target = matches.length === 1 ? matches[0] : undefined;
      if (!target) throw new AgentPlanError('配置目标未观察、已过期或不唯一');
      current = [];
      try {
        const result = await withAgentOperation(() => session.execute(target.id, target.kind === '按钮' ? undefined : value), ctx.navigate()?.resolve?.(ctx.navigate()!.path)?.resource || ctx.navigate()?.path, ctx.signal());
        ctx.trace(target.label, true);
        return JSON.stringify({ result, configuration: JSON.parse(await inspect()) });
      } catch (error) {
        ctx.trace(target.label, false, true);
        throw error;
      }
    },
  };
}
