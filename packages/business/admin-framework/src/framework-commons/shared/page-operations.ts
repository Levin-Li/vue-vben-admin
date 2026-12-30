import { nextTick, onBeforeUnmount } from 'vue';
import { isSensitiveField, protectedFieldMetadata } from './agent-field-policy';
import { isAgentTenant } from '../agent-operation-policy';

/** 已经按当前页面、对象和权限过滤的操作。key 和 revision 只留在浏览器内。 */
export interface PageOperation {
  element?: HTMLElement;
  key: string;
  label: string;
  target?: string;
  readOnly?: boolean;
  confirm?: string;
  kind?: '输入' | '选择';
  options?: string[];
  /** 仅本地复核完整候选；不能将模型参数当作当前可选范围。 */
  accepts?: (value: string) => boolean;
  display?: string;
  format?: string;
  maxLength?: number;
  required?: boolean;
  missing?: boolean;
  invalid?: boolean;
  validation?: string;
  guidance?: string;
  informationOnly?: boolean;
  formFields?: string[];
  resultRegion?: string;
  structured?: boolean;
  /** 公共组件明确支持的本地编辑或只读查询，可逐项组合，不包含持久化写入。 */
  composable?: boolean;
  /** 结构化引用的对象、版本及权限边界，仅保留在浏览器内。 */
  structuredScope?: string;
  /** 公共组件提供的同对象、版本及权限范围，仅限只读或本地工作副本。 */
  referenceScope?: string;
  run: (value?: string, check?: () => void) => unknown;
}
export interface ListObservation {
  page:number;pageSize:number;records:number;sample:number;total:number|null;hasNext:boolean|null;mode:'cursor'|'page';
}
export interface OperationSurface {
  list?:ListObservation;
  purpose?: 'page-display-settings';
  path: string;
  title: string;
  revision: string;
  dialog?: boolean;
  controls?: boolean;
  /** 来源于已加载的版本化记录，仅用于加强回执检查，不授予操作权限。 */
  versioned?: boolean;
  /** 当前授权页面允许分享的操作反馈，与临时控件引用分开。 */
  feedback?: string;
  summary?: string;
  actions: PageOperation[];
}
type Provider = () => OperationSurface | undefined;
type Navigation = {
  resolve?: (path: string) => { resource?: string } | undefined;
  scope?: () => string;
  path: string;
  viewKey?: string;
  captureSessionGuard?: () => () => Promise<void>;
};
const surfaces = new Set<Provider>();
export function registerOperationSurface(provider: Provider) {
  surfaces.add(provider);
  return () => {
    surfaces.delete(provider);
  };
}
export function usePageOperations(provider: Provider) {
  onBeforeUnmount(registerOperationSurface(provider));
}

function active(path: string) {
  const all = Array.from(surfaces, (provider) => ({
    provider,
    view: provider(),
  })).filter((item) => item.view?.path === path);
  const dialogs = all.filter((item) => item.view?.dialog);
  const current = dialogs.length ? dialogs : all;
  const owners = current.filter((item) => !item.view?.controls);
  if (owners.length > 1 || !current.length) return;
  const primary = owners[0] ?? current[0]!;
  const view = primary.view!;
  const rest = current.filter((item) => item !== primary);
  if (!rest.length) return { provider: primary.provider, view };
  return {
    provider: primary.provider,
    view: {
      ...view,
      summary: current
        .map((item) => item.view?.summary)
        .filter(Boolean)
        .join('\n'),
      revision: JSON.stringify(current.map((item) => item.view!.revision)),
      actions: [...view.actions, ...rest.flatMap((item) => item.view!.actions)],
    },
  };
}

export function activePageOperationPurpose(path: string) {
  return active(path)?.view.purpose;
}

interface OperationObservation {
  list?:ListObservation;
  feedback?: string;
  title: string;
  purpose?: 'page-display-settings';
  surface?: string;
  summary?: string;
  actionCount?: number;
  ambiguous?: number;
  next?: number;
  actions: Array<{ id: string; kind: string; label: string; target?: string; options?: string[]; display?: string; format?: string; confirmation?: boolean }>;
}

type Confirm = (
  label: string,
  target: string,
  reason: string,
) => Promise<boolean>;
const changed = () => new Error('页面、对象、权限或可用操作已变化，请重新查看');
/** 每轮独立持有引用，不接受调用者传入函数、URL、对象 ID 或权限。 */
export function operationSession(
  navigate: () => Navigation | undefined,
  confirm: Confirm,
  beforeRun?: (action: PageOperation) => void,
) {
  let versioned = false;
  let sequence = 0,
    busy = false;
  const pending = new Map<string, (value?: string) => Promise<string>>();
  const bindings = new Map<
    string,
    { provider: Provider; revision:string; key: string; element?: HTMLElement; structuredScope?: string; referenceScope?: string; recheck?: () => Promise<void> }
  >();
  const labels = new Map<string, number>();
  const covered = new Set<HTMLElement>();
  const signature = (a: PageOperation) =>
    JSON.stringify([
      a.kind ?? '按钮',
      a.label.slice(0, 100),
      a.target?.slice(0, 140) ?? '',
    ]);
  function unique(actions: PageOperation[]) {
    const seen = new Map<string, number>();
    for (const item of actions)
      seen.set(signature(item), (seen.get(signature(item)) ?? 0) + 1);
    return actions.filter(item => seen.get(signature(item)) === 1 &&
      (!item.kind || (!protectedFieldMetadata(item) && !isSensitiveField(item.key, item.label))));
  }
  function inspect(offset = 0, request = ''): OperationObservation {
    pending.clear();
    bindings.clear();
    versioned = false;
    covered.clear();
    labels.clear();
    const nav = navigate();
    if (nav && isAgentTenant(nav.resolve?.(nav.path)?.resource || nav.path))
      return { title: '租户对象禁止 AI 操作', actions: [] };
    const current = nav && active(nav.path);
    if (!nav || !current || !nav.captureSessionGuard)
      return { title: '暂无可用页面操作', actions: [] };
    const { provider, view } = current;
    versioned = view.versioned === true;
    const scope = nav.scope?.();
    for (const a of view.actions) {
      const name = a.label.slice(0, 100);
      labels.set(name, (labels.get(name) ?? 0) + 1);
      if (a.element) covered.add(a.element);
    }
    const available = unique(view.actions);
    if (request && view.dialog) {
      const rank = (a: PageOperation) => {
        if (a.kind) return 3;
        if (!a.element?.hasAttribute('aria-expanded')) {
          const field = a.target?.match(/^⠿\s*(\S+)/u)?.[1];
          return field && field.length > 1 && request.includes(field)
            ? request.includes(a.label)
              ? 2.5
              : 1
            : 0;
        }
        return a.label
          .split(/[^\p{L}\p{N}]+/u)
          .some((word) => word.length > 1 && request.includes(word))
          ? 2
          : 0;
      };
      available.sort((a, b) => rank(b) - rank(a));
    }
    const guard = nav.captureSessionGuard();
    const path = nav.path,
      route = nav.viewKey;
    const start = Number.isSafeInteger(offset) && offset >= 0 ? offset : 0;
    const actions = available.slice(start, start + 32).map((action) => {
      const id = 'op' + ++sequence;
      const { key, label, target, readOnly, confirm: reason } = action;
      const resolve = () => {
        const now = navigate();
        if (
          !now ||
          now.scope?.() !== scope ||
          now.path !== path ||
          now.viewKey !== route
        )
          throw changed();
        const next = active(path);
        if (
          !next ||
          next.provider !== provider ||
          next.view.purpose !== view.purpose ||
          next.view.versioned !== view.versioned ||
          next.view.revision !== view.revision
        )
          throw changed();
        const matches = unique(next.view.actions).filter((a) => a.key === key);
        const found = matches[0];
        if (
          matches.length !== 1 ||
          !found ||
          found.label !== label ||
          found.target !== target ||
          found.readOnly !== readOnly ||
          found.confirm !== reason ||
          found.element !== action.element ||
          JSON.stringify(found.options) !== JSON.stringify(action.options) ||
          found.format !== action.format ||
          found.maxLength !== action.maxLength ||
          found.required !== action.required ||
          found.missing !== action.missing ||
          found.invalid !== action.invalid ||
          found.validation !== action.validation ||
          found.guidance !== action.guidance ||
          found.informationOnly!==action.informationOnly ||
          found.resultRegion !== action.resultRegion ||
          JSON.stringify(found.formFields) !== JSON.stringify(action.formFields) ||
          found.structured !== action.structured ||
          found.composable !== action.composable ||
          found.structuredScope !== action.structuredScope ||
          found.referenceScope !== action.referenceScope ||
          found.display !== action.display
        )
          throw changed();
        return found;
      };
      // 历史反馈只复用原绑定的只读校验，不持有派发入口。
      const recheck = readOnly && !reason && action.composable && action.referenceScope
        ? async () => { await guard(); resolve(); } : undefined;
      bindings.set(id, { provider, recheck, revision:view.revision, key, element: action.element, structuredScope: action.structuredScope, referenceScope: readOnly && !reason ? action.referenceScope : undefined });
      pending.set(id, async (value) => {
        if (Boolean(action.kind) !== (value !== undefined)) throw changed();
        await guard();
        const initial = resolve();
        if (initial.accepts && !initial.accepts(value ?? '')) throw changed();
        if (
          (!readOnly || reason) &&
          !(await confirm(
            label,
            target || view.title,
            [reason, value].filter(Boolean).join(' '),
          ))
        )
          return '用户取消，未执行，停止该操作';
        await guard();
        const live = resolve();
        if (live.accepts && !live.accepts(value ?? '')) throw changed();
        if(live.informationOnly)return live.guidance||'说明不可用';
        beforeRun?.(live);
        const result = await live.run(value, () => {
          const now = navigate();
          if (
            !now ||
            now.path !== path ||
            now.viewKey !== route ||
            now.scope?.() !== scope
          )
            throw changed();
        });
        await nextTick();
        await guard();
        if (!navigate()) throw changed();

        return result === false
          ? '操作未确认完成，先检查当前状态，不要重复提交'
          : '已触发界面操作，须以最新状态核验结果';
      });
      return {
        id,
        kind: action.kind ?? '按钮',
        options: action.options,
        display: action.display,
        format: action.format,
        maxLength: action.maxLength,
        required: action.required,
        missing: action.missing,
        invalid: action.invalid,
        validation: action.validation,
        guidance: action.guidance,
        informationOnly:action.informationOnly,
        formFields: action.formFields,
        resultRegion: action.resultRegion,
        structured: action.structured,
        composable: action.composable === true && readOnly === true && !reason,
        label: label.slice(0, 100),
        target: target?.slice(0, 140),
        confirmation: !readOnly || !!reason,
      };
    });
    return {
      title: view.title,
      list:view.list,
      ...(view.purpose ? { purpose: view.purpose } : {}),
      surface: view.dialog ? '弹窗' : '当前页面',
      ...(view.feedback ? {feedback:view.feedback.length<=2400?view.feedback:'结果过长，未完整展示，需缩小范围后复查'}:{}),
      summary:
        view.summary && view.summary.length > 3200
          ? view.summary.slice(0, 3000) + '…（截断，不能据此核对末尾数据）'
          : view.summary,
      actions,
      ambiguous: view.actions.length - available.length || undefined,
      actionCount: available.length,
      next:
        start + actions.length < available.length
          ? start + actions.length
          : undefined,
    };
  }
  async function execute(id: string, value?: string) {
    const perform = pending.get(id);
    if (!perform || busy) throw changed();
    pending.clear();
    busy = true;
    try {
      return await perform(value);
    } finally {
      busy = false;
    }
  }
  return {
    inspect,
    versioned: () => versioned,
    execute,
    binding: (id: string) => bindings.get(id),
    covered: (el: HTMLElement) => covered.has(el),
    hasLabel: (label: string) => labels.has(label),
    uniqueLabel: (name: string) => labels.get(name) === 1,
  };
}
