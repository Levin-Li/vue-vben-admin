import { activationsIn } from '../../shared/activation';
import { widgets,widgetState,widgetStamp } from './rendered-widget';
import { safeControlText } from '../../shared/control-state';
import { fieldHints, ordinaryDisplay, restrictedField } from '../../shared/control-state';
import { describeRenderedControls } from '../../shared/control-metadata';
import { point } from './control-hit';
import { browserValue } from '../../shared/control-value';
import { AgentPlanError } from './skills';
import { imageRegions } from './image-regions';
import { localText } from './local-text';
import {isLocalUiControl} from '../../shared/ui-semantics';
import { isSensitiveField, protectedInput } from '../../shared/agent-field-policy';
import type { Navigation } from './page';

const deny =
  '[data-sensitive=true],[data-encrypted=true],[data-agent-exclude],.agent-panel,.agent-floating-window,.vben-draggable-floating-panel,[inert],[hidden],[aria-disabled=true],[aria-hidden=true],[aria-busy=true],:disabled,[contenteditable],.ant-modal-confirm,.ant-popconfirm,[role=alertdialog],a[href],.ant-select-disabled,.ant-select-item-option-disabled,.ant-tree-treenode-disabled,.ant-select-tree-treenode-disabled,.ant-cascader-menu-item-disabled,.ant-picker-cell-disabled';
const sensitive =
  /密码|口令|密钥|令牌|验证码|验证挑战|签名|银行卡|身份证|手机号|邮箱|password|passcode|captcha|token|secret|api.?key|credential|private.?key|authorization|cookie|session|one-time-code|cc-number|bearer |sk-[a-z0-9]|[\w-]{32}|\d{11}|@/i;
const short = (value?: string | null) => {
  const s = value?.trim().replace(/\s+/g, ' ') ?? '';
  return !s || s.length > 180 || sensitive.test(s) ? '' : s;
};
const localDisclosure = (el:HTMLElement) =>
  isLocalUiControl(el) &&
  el.matches('button,[role=button],input[type=checkbox],input[type=radio],[role=checkbox],[role=radio]') &&
  !el.matches('button[type=submit]');
const stale = () =>
  new AgentPlanError('当前目标、画面或权限已变化，请重新观察。');
const passiveDeny = deny.split(',').filter(s => ![':disabled','[aria-disabled=true]'].includes(s)).join(',');
function visible(el: HTMLElement, passive = false, tooltipChild = false) {
  if (!el.isConnected || el.closest(passive ? passiveDeny : deny) || !el.getClientRects().length)
    return false;
  const rect = el.getBoundingClientRect();
  if (rect.width < 3 || rect.height < 3) {
    if (!el.matches('path[role=button],line[role=button],polyline[role=button]') || Math.max(rect.width,rect.height)<3) return false;
  }
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const style = getComputedStyle(n);
    if (
      style.visibility !== 'visible' ||
      style.display === 'none' ||
      (n === el && !tooltipChild && style.pointerEvents === 'none') ||
      (style.opacity === '0' && !(n===el && localDisclosure(el) && el.matches('input[type=checkbox],input[type=radio]')))
    )
      return false;
  }
  return true;
}
const dialogSelector =
  'dialog[open],[role=dialog],.ant-modal,.ant-drawer-content';
function rootOf(doc: Document, main: HTMLElement | null, onStack?: (count: number) => void) {
  const shown = (s: string) =>
    [...doc.querySelectorAll<HTMLElement>(s)].filter(
      (el) =>
        el.getClientRects().length &&
        getComputedStyle(el).visibility === 'visible',
    );
  if (shown('.ant-modal-confirm,.ant-popconfirm,[role=alertdialog]').length)
    return null;
  const dialogs = shown(dialogSelector).filter(
    (el) => !el.closest('.agent-floating-window'),
  );
  // 排除前景也要挡住其下层页面和门户候选，不能只过滤弹窗内部元素。
  if (dialogs.some(el => el.closest('[data-agent-exclude]'))) return null;
  const top = dialogs.filter(
    (el) => !dialogs.some((other) => other !== el && el.contains(other)),
  );
  if (top.length < 2) return top[0] ?? main;
  // DOM 顺序和 z-index 均不能证明前景。只认重叠区域中浏览器实际命中的唯一窗口。
  onStack?.(top.length);
  if (doc !== document) return null;
  const rects = top.map(el => el.getBoundingClientRect());
  const left = Math.max(0, ...rects.map(r => r.left));
  const right = Math.min(innerWidth, ...rects.map(r => r.right));
  const upper = Math.max(0, ...rects.map(r => r.top));
  const lower = Math.min(innerHeight, ...rects.map(r => r.bottom));
  if (right <= left || lower <= upper) return null;
  const hit = doc.elementFromPoint((left + right) / 2, (upper + lower) / 2);
  return top.find(el => el.contains(hit)) ?? null;
}
type Area = { root: HTMLElement; frame?: HTMLIFrameElement };
function areas() {
  const root = rootOf(
    document,
    document.querySelector<HTMLElement>('#__vben_main_content') ??
      document.querySelector('main'),
  );
  if (!root) return [];
  const popups = [
    ...document.querySelectorAll<HTMLElement>(
      '.ant-select-dropdown,.ant-select-tree-dropdown,.ant-cascader-dropdown,.ant-picker-dropdown,.ant-popover',
    ),
  ].filter((el) => visible(el) && !el.closest('.agent-panel'));
  if (popups.length) return popups.length === 1 ? [{ root: popups[0]! }] : [];
  const result: Area[] = [{ root }];
  for (const frame of root.querySelectorAll('iframe')) {
    if (!visible(frame)) continue;
    try {
      const doc = frame.contentDocument;
      if (!doc?.body || doc.defaultView?.origin !== location.origin) continue;
      const child = rootOf(doc, doc.body);
      if (child) result.push({ root: child, frame });
    } catch {
      /* 不可读的跨域内容不降级为坐标点击。 */
    }
  }
  return result;
}
function label(el: HTMLElement) {
  const doc = el.ownerDocument;
  const by = el
    .getAttribute('aria-labelledby')
    ?.split(/\s+/)
    .map((id) => doc.getElementById(id)?.textContent)
    .join(' ');
  const owner = (el as HTMLInputElement).labels?.[0];
  const own =
    owner &&
    [...owner.childNodes]
      .map((n) =>
        n === el
          ? ''
          : n.nodeType === Node.TEXT_NODE
            ? n.textContent
            : (n as HTMLElement).innerText,
      )
      .join(' ')
      .trim();
  const raw = (el.matches('.ant-tree-switcher,.ant-select-tree-switcher')
      ? '展开或折叠 ' +
        (el.parentElement?.querySelector('.ant-tree-title,.ant-select-tree-title')?.textContent ?? '')
      : '') ||
      el.getAttribute('aria-label') ||
      by ||
      own ||
      el.closest('[role=group]')?.getAttribute('aria-label') ||
      el.closest('.ant-form-item')?.querySelector('label')?.textContent ||
      fieldHints(el)?.fieldLabel ||
      el.getAttribute('placeholder') ||
      el.closest('.ant-select-auto-complete')?.querySelector('.ant-select-selection-placeholder')?.textContent ||
      (el.matches('button,[role=button]') ? el.innerText?.trim() : '') ||
      el.getAttribute('title') ||
      (el.tagName === 'INPUT' ? '' : el.innerText);
  if (!el.matches('input,textarea,select')) return short(raw);
  const name = raw?.trim().replace(/\s+/g, ' ') ?? '';
  return name.length > 180 || restrictedField(el, name) ? '' : name;
}
function description(el: HTMLElement) {
  if (!visible(el) || protectedInput(el)) return;
  if (!el.matches('input,textarea,select') &&
      sensitive.test([el.id, el.getAttribute('name'), el.getAttribute('aria-label'),
        el.getAttribute('autocomplete'), el.getAttribute('placeholder')].join(' '))) return;
  if (
    el.matches('.rc-virtual-list-holder,[role=listbox]') &&
    el.scrollHeight > el.clientHeight
  )
    return {
      name: short(el.getAttribute('aria-label')) || '可滚动列表',
      kind: '滚动',
      position: el.scrollTop,
    };
  if (el.matches('[role=treeitem]') && el.querySelector('.ant-select-tree-title,.ant-tree-title')) return;
  const widget = widgetState(el);
  if (widget !== undefined) return widget ?? undefined;
  const name = label(el);
  if (isSensitiveField(name)) return;
  if (name && el.getAttribute('draggable') === 'true' && el.tagName !== 'IMG')
    return { name, kind: '拖拽' };
  if (!name) return;
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
    const input = el as HTMLInputElement;
    if (
      input.closest('.ant-picker,.ant-select:not(.ant-select-auto-complete)') &&
      input.getAttribute('aria-expanded') !== 'true'
    )
      return { name, kind: '点击', expanded: false,
        display: input.closest('.ant-picker') && !input.type.includes('password') && !restrictedField(input,name) ?
          safeControlText(input.value) : undefined };
    if (input.readOnly) return;
    if (['checkbox', 'radio'].includes(input.type))
      return { name, kind: '点击', checked: input.checked, readOnly:localDisclosure(el)||undefined };
    if (
      ![
        'text',
        'search',
        'number',
        'textarea',
        'date',
        'datetime-local',
        'time',
        'month',
      ].includes(input.type)
    )
      return;
    return { name, kind: '输入', filled: !!input.value, format: input.type,
      display: ordinaryDisplay(el, name) };
  }
  if (el.tagName === 'SELECT') {
    const select = el as HTMLSelectElement;
    if (select.multiple) return;
    const available = [...select.options].filter(o=>!o.matches(':disabled') && !o.hidden && short(o.label));
    return {
      name,
      kind: '选择',
      moreOptions: available.length>40 || undefined,
      selected: short(select.selectedOptions[0]?.label),
      options: available.slice(0,40).map(o=>short(o.label)),
    };
  }
  return {
    name,
    kind: '点击',
    readOnly: localDisclosure(el) || undefined,
    popup: el.getAttribute('aria-haspopup') === 'menu' ? 'menu' : undefined,
    expanded: el.getAttribute('aria-expanded') ?? undefined,
    selected: el.getAttribute('aria-selected') ?? undefined,
    checked: el.getAttribute('aria-checked') ?? undefined,
  };
}
type Raster = HTMLCanvasElement | HTMLImageElement;
function pixels(el: Raster) {
  const width =
    el.tagName === 'CANVAS' ? el.width : (el as HTMLImageElement).naturalWidth;
  const height =
    el.tagName === 'CANVAS'
      ? el.height
      : (el as HTMLImageElement).naturalHeight;
  if (!width || !height) return;
  const scale = Math.min(1, 512 / Math.max(width, height));
  const copy = document.createElement('canvas');
  copy.width = Math.max(1, Math.round(width * scale));
  copy.height = Math.max(1, Math.round(height * scale));
  try {
    const context = copy.getContext('2d', { willReadFrequently: true });
    if (!context) return;
    context.drawImage(el, 0, 0, copy.width, copy.height);
    const data = context.getImageData(0, 0, copy.width, copy.height);
    return { copy, data };
  } catch {
    return;
  }
}
type Candidate = {
  el: HTMLElement;
  area: Area;
  name: string;
  kind: string;
  stamp: string;
  record?: string;
  bitmap?: ReturnType<typeof pixels>;
  text?: string[];
  x?: number;
  y?: number;
};
type Context = {
  navigate: () => Navigation | undefined;
  ready: () => Promise<boolean>;
  covered?: (el: HTMLElement) => boolean;
  beforeRun?: (kind: string, readOnly?:boolean) => void;
  confirm: (name: string, reason: string) => Promise<boolean>;
  shareText?: (text:string) => Promise<boolean>;
  share?: (uri: string) => Promise<boolean>;
  send?: (uri: string, verify: () => Promise<void>) => void;
};
const selectors =
  'button,input,select,textarea,summary,[role=button],[role=tab],[role=checkbox],[role=radio],[role=switch],[role=option],[role=treeitem],[role=listbox],.rc-virtual-list-holder,[draggable=true],.ant-tree-switcher:not(.ant-tree-switcher-noop),.ant-tree-title,.ant-select-tree-switcher:not(.ant-select-tree-switcher-noop),.ant-select-tree-title,.ant-cascader-menu-item,.ant-select-item-option,.ant-picker-cell-in-view[title],canvas,img';
function stamp(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return JSON.stringify([
    widgetStamp(el), el.closest('.ant-form-item')?.querySelector('label')?.textContent,
    r.x,
    r.y,
    r.width,
    r.height,
    el.closest('[data-crud-form-field]')?.getAttribute('data-crud-form-field'),
    el.getAttribute('aria-invalid'), fieldHints(el), el.getAttribute('aria-controls'),
    el.getAttribute('aria-required'),
    el.hasAttribute('required'),
    el.getAttribute('maxlength'),
    el.getAttribute('title'),
    el.getAttribute('aria-checked'),
    el.getAttribute('aria-expanded'),
    el.closest('.ant-select-tree-treenode,.ant-tree-treenode,.ant-cascader-menu-item')?.className,
    localDisclosure(el),
    el.getAttribute('aria-selected'),
    el.scrollTop,
    el.scrollHeight,
    el.closest<HTMLElement>('[role=row]')?.innerText,
    el.closest('tr')?.innerText,
    el.closest('[data-row-key]')?.getAttribute('data-row-key'),
    (el as HTMLInputElement).value,
    (el as HTMLInputElement).checked,
    el.tagName === 'SELECT'
      ? [...(el as HTMLSelectElement).options].map((o) => [
          o.label,
          o.value,
          o.disabled,
          o.hidden,
        ])
      : undefined,
  ]);
}
export function interfaceSession(ctx: Context) {
  const recognized = new WeakMap<HTMLElement,{text:string[];data:ImageData}>();
  const pending = new Map<string, Candidate>();
  const names=new Map<string,number>();
  let overlay:HTMLElement|undefined;
  let foregroundRoot: HTMLElement | undefined;
  let blocked=false;
  let seq = 0,
    path = '',
    view: string | undefined,
    guard: (() => Promise<void>) | undefined;
  let obstruction: HTMLElement | undefined;
  let shifted: { panel: HTMLElement; previous: string } | undefined;
  let movedView: string | undefined;
  function restorePanel() {
    if (shifted) shifted.panel.style.translate = shifted.previous;
    shifted = undefined;
    movedView = undefined;
  }
  function uncover() {
    const panel = obstruction;
    if (!panel?.isConnected || !panel.querySelector('.agent-panel.page-sharing')) return false;
    const rect = panel.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    if (rect.width >= width - 36) return false;
    const right = rect.left + rect.width / 2 < width / 2;
    restorePanel();
    const origin = panel.getBoundingClientRect();
    movedView = JSON.stringify([path, view]);
    shifted = { panel, previous: panel.style.translate ?? '' };
    panel.style.translate = (right ? width - origin.width - 18 : 18) - origin.left + 'px';
    return true;
  }
  function inspect(offset = 0) {
    obstruction = undefined;
    const nav = ctx.navigate();
    if (!nav?.captureSessionGuard) throw stale();
    pending.clear();names.clear();
    const activeAreas=areas();
    let dialogCount = 0;
    const foreground = rootOf(document, document.body, count => { dialogCount = count; });
    if (foreground?.matches(dialogSelector) && !dialogCount) dialogCount = 1;
    blocked = !foreground;
    foregroundRoot = !blocked && !dialogCount ? activeAreas[0]?.root :
      activeAreas[0]?.root === foreground ? foreground ?? undefined : undefined;
    overlay=activeAreas.length===1 && activeAreas[0]!.root.matches('.ant-select-dropdown,.ant-select-tree-dropdown,.ant-cascader-dropdown,.ant-picker-dropdown,.ant-popover')?activeAreas[0]!.root:undefined;
    path = nav.path;
    view = nav.viewKey;
    guard = nav.captureSessionGuard();
    const regions:Array<{kind:string;rendered:number;virtual:boolean|null;scrollable:boolean;next:boolean|null}>=[];
    let passiveCount = 0;
    const passiveFields: Array<{label:string;display?:string;disabled:boolean;readOnly:boolean}> = [];
    const choices: { label: string; checked: boolean }[] = [];
    const sections: { title: string; rows: number; state: string }[] = [];
    const fields = new Set<string>();
    const errors = new Set<string>();
    const controls: Array<Record<string, unknown> & {id:string;label:string;kind:string}> = [],
      messages: string[] = [];
    const register = (
      candidate: Candidate,
      more: Record<string, unknown> = {},
    ) => {
      const id = 'ui' + ++seq;
      pending.set(id, candidate);
      controls.push({
        id,
        kind: candidate.kind,
        label: candidate.name,
        ...more,
      });
    };
    const counts = new Map<string, number>();
    const signature = (name: string, kind: string, record?: string) =>
      JSON.stringify([name, kind, record]);
    let total = 0,
      images = 0,
      next: number | undefined;
    for (const area of activeAreas) {
      // DOM 只提供渲染证据，不从行数、分页控件缺失推断总数。
      for(const el of area.root.querySelectorAll<HTMLElement>('.ant-table-wrapper,table,[role=grid],[role=listbox],.rc-virtual-list-holder')){
        if(regions.length>=8)break;
        if(!visible(el)||!point(area,el)||el.parentElement?.closest('.ant-table-wrapper,[role=grid],table'))continue;
        const scroll=el.querySelector<HTMLElement>('.ant-table-body,.rc-virtual-list-holder,.ant-table-tbody-virtual-holder')??el;
        const next=el.querySelector<HTMLElement>('.ant-pagination-next');
        const rendered=[...el.querySelectorAll<HTMLElement>('tbody > tr:not(.ant-table-measure-row,.ant-table-placeholder),[role=row]:not(:has([role=columnheader])),[role=option]')].filter(row => visible(row)).length;
        regions.push({kind:el.matches('[role=listbox],.rc-virtual-list-holder')?'list':'table',rendered,
          virtual:scroll.matches('.rc-virtual-list-holder,.ant-table-tbody-virtual-holder')?true:null,
          scrollable:scroll.scrollHeight>scroll.clientHeight&&scroll.clientHeight>0,
          next:next&&visible(next)&&next.hasAttribute('aria-disabled')?next.getAttribute('aria-disabled')==='false':null});
      }
      // 非标准空态和行数只读取完全匹配的短文本，不采集相邻业务值。
      for (const hint of area.root.querySelectorAll<HTMLElement>(
        'div,span,p,small',
      )) {
        if (messages.length >= 8) break;
        if (
          hint.childElementCount ||
          hint.closest('button,option,td,[role=option]')
        )
          continue;
        const value = hint.textContent?.trim();
        if (
          !value ||
          !/^(?:暂无数据|暂无记录|没有数据|无匹配结果|no data|no results|(?:\d+(?:\.\d+)?\s*ms\s*·\s*)?\d{1,9}\s*行)$/i.test(
            value,
          )
        )
          continue;
        if (!visible(hint) || !point(area, hint)) continue;
        if (!messages.includes(value)) messages.push(value);
        const match = value.match(/(\d+)\s*行$/);
        if (match && sections.length < 16) {
          const headings = hint.parentElement?.querySelectorAll<HTMLElement>(
            'h1,h2,h3,h4,h5,h6,[role=heading]',
          );
          const heading = headings?.length === 1 ? headings[0] : undefined;
          if (heading && visible(heading)) {
            const title = short(heading.innerText || heading.textContent);
            const rows = Number(match[1]);
            if (title)
              sections.push({
                title,
                rows,
                state: rows > 0 ? '有数据' : '暂无数据',
              });
          }
        }
      }
      // 局部加载失败可能出现在正常内容之后，不能被普通标题数量上限截掉。
      for (const alert of area.root.querySelectorAll<HTMLElement>(
        '[role=alert],.ant-alert-error,.ant-form-item-explain-error',
      )) {
        if (errors.size >= 6) break;
        if (!visible(alert) || !point(area, alert)) continue;
        const msg = short(alert.innerText || alert.textContent);
        if (
          alert.matches('.ant-alert-error,.ant-form-item-explain-error') ||
          /失败|无权|拒绝|不可用|出错|错误|failed|denied/i.test(msg)
        )
          errors.add(msg || '当前页面有错误提示');
      }
      if (area.root.matches(dialogSelector)) {
        for (const value of area.root.querySelectorAll<HTMLElement>(
          'dt + dd',
        )) {
          const key = value.previousElementSibling as HTMLElement;
          const name = short(key.innerText || key.textContent);
          if (
            !/(状态|版本|版本号|进度|阶段)$/.test(name) ||
            isSensitiveField(name) || !visible(key) ||
            !visible(value) ||
            !point(area, value)
          )
            continue;
          const display = short(value.innerText || value.textContent);
          if (
            display &&
            display.length <= 32 &&
            !value.querySelector(
              'input,textarea,select,[hidden],[aria-hidden=true]',
            ) &&
            messages.length < 12
          )
            messages.push(name + '：' + display);
        }
        for (const box of area.root.querySelectorAll<HTMLInputElement>(
          'input[type=checkbox]',
        )) {
          if (choices.length >= 20) break;
          const owner = box.labels?.[0];
          if (
            !owner ||
            !area.root.contains(owner) ||
            !visible(owner) ||
            !point(area, owner)
          )
            continue;
          const name = short(owner.innerText || owner.textContent);
          if (name && !isSensitiveField(name, box.id, box.name)) choices.push({ label: name, checked: box.checked });
        }
        for (const label of area.root.querySelectorAll<HTMLElement>(
          '.ant-form-item-label,label[for]',
        )) {
          if (fields.size >= 30) break;
          if (
            !visible(label) ||
            !point(area, label) ||
            label.querySelector('input,textarea,select')
          )
            continue;
          const name = short(label.innerText || label.textContent);
          if (name && !isSensitiveField(name)) fields.add(name);
        }
      }
      for (const el of area.root.querySelectorAll<HTMLElement>(
        'h1,h2,h3,legend,output,[role=status],[role=alert],.ant-alert-message',
      )) {
        if (messages.length >= 12) break;
        if (visible(el) && point(area, el)) {
          const heading = short(el.getAttribute('aria-label'));
          const content = short(el.innerText);
          const msg = content && !restrictedField(el,heading) && short(heading && heading!==content ? heading+'：'+content : content);
          if (msg && !messages.includes(msg)) messages.push(msg);
        }
      }
      const nodes = new Set(area.root.querySelectorAll<HTMLElement>(selectors + ',' + widgets));
      for (const node of activationsIn(area.root, nav.path)) nodes.add(node);
      for (const el of nodes) {
        if (el.matches('input') && el.parentElement?.closest(widgets) && !localDisclosure(el)) continue;
        if (el.matches('.ant-radio-wrapper,.ant-radio-button-wrapper,.ant-checkbox-wrapper') && isLocalUiControl(el)) continue;
        if (el.matches('input:disabled,textarea:disabled,input[readonly],textarea[readonly],input[aria-disabled=true],textarea[aria-disabled=true]') &&
            !el.closest('.ant-picker,.ant-select')) {
          if (visible(el,true) && point(area,el) &&
              !el.matches('input[type=hidden],input[type=password],input[type=file]')) {
            const name = label(el);
            if (name && !restrictedField(el,name) && passiveCount++ >= offset && passiveFields.length < 24)
              passiveFields.push({ label:name,display:ordinaryDisplay(el,name),
              disabled:el.matches(':disabled,[aria-disabled=true]'),readOnly:(el as HTMLInputElement).readOnly });
          }
          continue;
        }
        if (!visible(el) || ctx.covered?.(el)) continue;
        const bitmap = el.tagName === 'CANVAS' || el.tagName === 'IMG';
        if (bitmap) {
          if (
            !point(area, el) ||
            el.clientWidth < 36 ||
            el.clientHeight < 36 ||
            sensitive.test(
              el.getAttribute('alt') || el.getAttribute('aria-label') || '',
            )
          )
            continue;
          if (total++ < offset) continue;
          if (next != null || controls.length >= 32 || images >= 4) {
            next ??= total - 1;
            continue;
          }
          images++;
          const frame = pixels(el as Raster);
          if (!frame) {
            messages.push('该图像不可读取或受跨域保护');
            continue;
          }
          const { data } = frame;
          let coloredPixels = 0;
          for (let i = 0; i < data.data.length; i += 4) {
            const r = data.data[i]!,
              g = data.data[i + 1]!,
              b = data.data[i + 2]!;
            if (
              data.data[i + 3]! > 128 &&
              Math.max(r, g, b) - Math.min(r, g, b) > 75
            )
              coloredPixels++;
          }
          const base = { area, el, stamp: stamp(el), bitmap: frame };
          register(
            { ...base, kind: '图像', name: el.tagName + ' ' + images },
            { width: data.width, height: data.height, coloredPixels },
          );
          for (const region of imageRegions(
            data.data,
            data.width,
            data.height,
          )) {
            if (!point(area, el, region.x, region.y)) continue;
            const { x, y } = region;
            register(
              {
                ...base,
                kind: '图形',
                name: region.color + region.shape,
                x,
                y,
              },
              {
                image: images,
                leftPercent: Math.round(x * 100),
                topPercent: Math.round(y * 100),
              },
            );
          }
        } else {
          const info = description(el);
          if (!info) continue;
          if (!point(area, el)) {
            // 只识别自有浮窗。移开后必须重新命中，不读出被盖住的控件信息。
            if (!area.frame && !obstruction) {
              const rect = el.getBoundingClientRect();
              obstruction = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
                ?.closest<HTMLElement>('.vben-draggable-floating-panel.agent-floating-window') ?? undefined;
            }
            continue;
          }
          const { name, kind, ...more } = info;
          // 仅描述同一小组中实际可见的禁用按钮。相邻不证明依赖，不注册操作。
          const nearbyDisabled: string[] = [];
          if (kind === '输入' || kind === '选择') {
            const wrapper = el.closest('.ant-select,.ant-picker,.ant-input-affix-wrapper') ?? el;
            const group = wrapper.parentElement;
            if (group && area.root.contains(group) && group.children.length <= 8 &&
                group.querySelectorAll('input:not([type=hidden]),textarea,select').length === 1) {
              for (const button of group.querySelectorAll<HTMLElement>('button:disabled,[role=button][aria-disabled=true],button[aria-disabled=true]')) {
                // Ant Tooltip 让禁用按钮不接收指针，浏览器命中其独占外壳。
                const shell = button.parentElement;
                const wrapped = !!shell?.matches('.ant-tooltip-disabled-compatible-wrapper') &&
                  shell.childElementCount === 1 && getComputedStyle(button).pointerEvents === 'none';
                if (!visible(button, true, wrapped) || !point(area, wrapped ? shell! : button) ||
                    ctx.covered?.(button)) continue;
                const caption = short(button.getAttribute('aria-label') || button.innerText || button.title);
                if (caption && !isSensitiveField(caption)) nearbyDisabled.push(caption);
                if (nearbyDisabled.length === 4) break;
              }
            }
          }
          const row = el.closest('tr,[role=row]');
          const record =
            row && short(row.querySelector('td,[role=cell]')?.textContent);
          const group = el.closest('.ant-form-item')?.querySelector('label');
          const field = group && visible(group as HTMLElement) && point(area,group as HTMLElement)
            ? short(group.innerText || group.textContent) : undefined;
          const target = record || (field && field !== name && !isSensitiveField(field) ? field : undefined);
          names.set(name,(names.get(name)??0)+1);
          const key = signature(name, kind, target);
          counts.set(key, (counts.get(key) ?? 0) + 1);
          if (total++ < offset) continue;
          if (next != null || controls.length >= 32) {
            next ??= total - 1;
            continue;
          }
          register(
            { area, el, stamp: stamp(el), name, kind, record: target },
            { ...more, target, ...(nearbyDisabled.length ? {nearbyDisabled} : {}) },
          );
        }
      }
    }
    const available=controls.filter((c) => {
        const key = signature(
          String(c.label),
          String(c.kind),
          c.target as string | undefined,
        );
        if ((counts.get(key) ?? 0) < 2) return true;
        pending.delete(String(c.id));
        return false;
      });
    describeRenderedControls(available,
      item=>pending.get(item.id)?.el,item=>pending.get(item.id)?.area.root,visible,short);
    return {
      passiveFields, dialogCount,
      passiveNext: passiveCount > offset + 24 ? offset + 24 : undefined,
      panelObstruction: !!obstruction,
      panelMoved: movedView === JSON.stringify([path, view]),
      controls:available,regions,
      messages,
      sections,
      errors: [...errors],
      fields: [...fields],
      choices,
      next,
    };
  }
  async function act(id: string, value?: string) {
    const target = pending.get(id),
      validate = guard;
    if (!target || !validate) throw stale();
    const originalPath = path,
      originalView = view;
    const destination =
      target.kind === '拖拽' && value ? pending.get(value) : undefined;
    pending.clear();
    const { area, el, kind, name, bitmap, x, y } = target;
    async function check() {
      if (!(await ctx.ready())) throw stale();
      await validate!();
      const nav = ctx.navigate();
      if (
        !nav ||
        originalPath !== nav.path ||
        originalView !== nav.viewKey ||
        !areas().some(
          (item) => item.root === area.root && item.frame === area.frame,
        ) ||
        !area.root.contains(el) ||
        !visible(el) ||
        !point(area, el, x, y) ||
        stamp(el) !== target!.stamp
      )
        throw stale();
      if (bitmap) {
        const current = pixels(el as Raster)?.data;
        if (
          !current ||
          current.width !== bitmap.data.width ||
          current.height !== bitmap.data.height ||
          !current.data.every((v, i) => v === bitmap.data.data[i])
        )
          throw stale();
      } else if (
        description(el)?.name !== name ||
        description(el)?.kind !== kind
      )
        throw stale();
    }
    await check();
    if (kind === '图像') {
      if (value === '识字' && bitmap) {
        try {
          const lines = (await localText(bitmap.copy)).filter(v=>!sensitive.test(v));
          await check();
          // 结果保存在当前候选内，不自动传给模型。新观察会销毁候选。
          recognized.set(el,{text:lines,data:bitmap.data});
          return '本地识别到'+lines.length+'项非敏感文字；尚未分享。仅当前图像引用可用“分享文字”单独请求人工确认，识字不能作为业务核算证据。';
        } catch { return '本地识字不可用或图像已变化，可继续读取 DOM 或经批准分享图像'; }
      }
      if (value === '分享文字') {
        const cached=recognized.get(el);
        const lines=cached && bitmap && cached.data.width===bitmap.data.width && cached.data.height===bitmap.data.height && cached.data.data.every((v,i)=>v===bitmap.data.data[i]) ? cached.text : undefined;
        if(!lines?.length||!ctx.shareText)throw new AgentPlanError('请先本地识字，或此图像引用已过期');
        const text=lines.join('\n');
        if(!(await ctx.shareText(text)))return '未分享识别文字';
        await check();
        return '经本人确认的本地识字线索（可能有误，不代表业务记录）：'+text;
      }
      if (value !== '分享' || !bitmap || !ctx.share || !ctx.send)
        throw new AgentPlanError('当前连接不支持分享图像，请使用本地识别结果');
      const uri = bitmap.copy.toDataURL('image/png');
      if (uri.length > 1400000) throw new AgentPlanError('图像超出分享限制');
      if (!(await ctx.share(uri))) return '用户取消分享，未发送';
      await check();
      ctx.send(uri, check);
      return '已授权将这一张图交给视觉模型观察';
    }
    if (kind === '输入' || kind === '选择') {
      if (!value || value.length > 300 || sensitive.test(value))
        throw new AgentPlanError('请提供普通字段的有效值');
    } else if (kind === '滚动') {
      if (value !== '上' && value !== '下') throw stale();
    } else if (kind === '拖拽') {
      if (
        !destination ||
        destination === target ||
        destination.kind !== '拖拽' ||
        destination.area !== area
      )
        throw stale();
      value = destination.name;
    } else if (value) throw new AgentPlanError('点击操作不接收额外参数');
    if (
      kind !== '滚动' &&
      !localDisclosure(el) &&
      !(await ctx.confirm(
        [name, target.record].filter(Boolean).join(' · '),
        [
          kind,
          value,
          x == null
            ? ''
            : '位置：左 ' +
              Math.round(x * 100) +
              '%，上 ' +
              Math.round(y! * 100) +
              '%',
        ]
          .filter(Boolean)
          .join(' · '),
      ))
    )
      return '用户取消，未执行';
    await check();
    const at = point(area, el, x, y);
    if (!at) throw stale();
    const win = el.ownerDocument.defaultView!;
    if (kind === '滚动') {
      const previous = el.scrollTop;
      el.scrollTop +=
        (value === '上' ? -1 : 1) *
        Math.max(1, Math.floor(el.clientHeight * 0.8));
      return previous === el.scrollTop ? '列表已到边界' : '已滚动，请核验';
    }
    if (destination) {
      const end = destination.el;
      if (
        !visible(end) ||
        !area.root.contains(end) ||
        stamp(end) !== destination.stamp ||
        description(end)?.name !== destination.name ||
        !point(area, end)
      )
        throw stale();
      const dataTransfer = new win.DataTransfer();
      ctx.beforeRun?.(kind,localDisclosure(el));
      const dispatch = (node: HTMLElement, type: string) =>
        node.dispatchEvent(
          new win.DragEvent(type, {
            bubbles: true,
            cancelable: true,
            dataTransfer,
          }),
        );
      if (!dispatch(el, 'dragstart')) throw stale();
      try {
        dispatch(end, 'dragenter');
        if (dispatch(end, 'dragover') || !visible(end) || !point(area, end))
          throw stale();
        dispatch(end, 'drop');
      } finally {
        dispatch(el, 'dragend');
      }
      return '已触发拖拽，须复核顺序';
    }
    ctx.beforeRun?.(kind,localDisclosure(el));
    if (kind === '输入' || kind === '选择') {
      const input = el as HTMLInputElement | HTMLSelectElement;
      if (kind === '选择') {
        const options = [...(input as HTMLSelectElement).options].filter(
          (o) => !o.matches(':disabled') && !o.hidden && o.label === value,
        );
        if (options.length !== 1) throw stale();
        (input as HTMLSelectElement).selectedIndex = options[0]!.index;
      } else {
        if (
          (input as HTMLInputElement).maxLength >= 0 &&
          value!.length > (input as HTMLInputElement).maxLength
        )
          throw stale();
        value = browserValue(input as HTMLInputElement, value!);
        if (value === undefined) throw stale();
        input.value = value;
        if (input.value !== value) throw stale();
      }
      input.dispatchEvent(new win.Event('input', { bubbles: true }));
      input.dispatchEvent(new win.Event('change', { bubbles: true }));
      if (
        (kind === '选择'
          ? (input as HTMLSelectElement).selectedOptions[0]?.label
          : input.value) !== value
      )
        throw stale();
      return '派发后已即时读回控件值，与本次输入一致。请按目标核对最新页面变化，不代表已保存。';
    } else if (bitmap) {
      for (const type of [
        'pointerdown',
        'mousedown',
        'pointerup',
        'mouseup',
        'click',
      ]) {
        const Ctor = type.startsWith('pointer')
          ? win.PointerEvent
          : win.MouseEvent;
        el.dispatchEvent(
          new Ctor(type, {
            bubbles: true,
            cancelable: true,
            view: win,
            ...at,
            button: 0,
            buttons: type.endsWith('down') ? 1 : 0,
          }),
        );
      }
    } else {
      if (el.namespaceURI === 'http://www.w3.org/2000/svg') {
        el.dispatchEvent(new win.MouseEvent('click', {bubbles:true,cancelable:true,view:win,...at,button:0}));
      } else if (el.closest('.ant-select'))
        el.dispatchEvent(
          new win.MouseEvent('mousedown', { bubbles: true, ...at }),
        );
      else {
        el.focus();
        el.click();
      }
    }
    return '已触发原控件，须按最新消息或图像变化核验';
  }
  return {
    inspect,
    act,
    uncover, restorePanel,
    overlayRoot:()=>overlay,
    foreground:()=>foregroundRoot,
    blocked:()=>blocked,
    uniqueLabel:(name:string)=>names.get(name)===1,
    // 占位符随输入消失时仍可核对原节点。仅返回比对结果，不返回输入内容或恢复失效编号。
    matchesInput(el: HTMLElement, expected: string, name: string) {
      if (!el.matches('input[type=text],input[type=search],input:not([type]),textarea') ||
          !visible(el) || restrictedField(el, name) || ctx.covered?.(el)) return;
      // 自动完成控件在填写后可能由选择器外壳接收命中。只核对同一节点的值，
      // 不改变执行时的命中要求，不把已失效的占位符当作新控件的名称。
      const shell = el.closest<HTMLElement>('.ant-select-auto-complete > .ant-select-selector');
      const shown = areas().some(area => area.root.contains(el) && (
        point(area, el) ||
        (shell && shell.querySelectorAll('input').length === 1 && visible(shell) && point(area, shell))
      ));
      if (shown) return (el as HTMLInputElement).value === expected;
    },
    binding: (id: string) => {
      const item = pending.get(id);
      return (
        item && { element: item.el, key: item.stamp, provider: item.area.root }
      );
    },
  };
}
