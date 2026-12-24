import { AgentPlanError } from './skills';
import { imageRegions } from './image-regions';
import type { Navigation } from './page';

const deny =
  '.agent-panel,.agent-floating-window,.vben-draggable-floating-panel,[inert],[hidden],[aria-disabled=true],[aria-hidden=true],[aria-busy=true],:disabled,[contenteditable],.ant-modal-confirm,.ant-popconfirm,[role=alertdialog],a[href],.ant-select-disabled';
const sensitive =
  /密码|口令|密钥|令牌|验证码|验证挑战|签名|银行卡|身份证|手机号|邮箱|password|passcode|captcha|token|secret|api.?key|credential|private.?key|authorization|cookie|session|one-time-code|cc-number|bearer |sk-[a-z0-9]|[\w-]{32}|\d{11}|@/i;
const short = (value?: string | null) => {
  const s = value?.trim().replace(/\s+/g, ' ') ?? '';
  return !s || s.length > 180 || sensitive.test(s) ? '' : s;
};
const stale = () =>
  new AgentPlanError('当前目标、画面或权限已变化，请重新观察。');
function visible(el: HTMLElement) {
  if (!el.isConnected || el.closest(deny) || !el.getClientRects().length)
    return false;
  const rect = el.getBoundingClientRect();
  if (rect.width < 3 || rect.height < 3) return false;
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const style = getComputedStyle(n);
    if (
      style.visibility !== 'visible' ||
      style.display === 'none' ||
      style.pointerEvents === 'none' ||
      style.opacity === '0'
    )
      return false;
  }
  return true;
}
const dialogSelector =
  'dialog[open],[role=dialog],.ant-modal,.ant-drawer-content';
function rootOf(doc: Document, main: HTMLElement | null) {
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
  const top = dialogs.filter(
    (el) => !dialogs.some((other) => other !== el && el.contains(other)),
  );
  return top.length === 0 ? main : top.length === 1 ? top[0]! : null;
}
type Area = { root: HTMLElement; frame?: HTMLIFrameElement };
function areas() {
  const root = rootOf(
    document,
    document.querySelector<HTMLElement>('#__vben_main_content') ??
      document.querySelector('main'),
  );
  if (!root) return [];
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
function point(area: Area, el: HTMLElement, x = 0.5, y = 0.5) {
  const rect = el.getBoundingClientRect();
  const clientX = rect.left + x * rect.width,
    clientY = rect.top + y * rect.height;
  const hit = el.ownerDocument.elementFromPoint(clientX, clientY);
  if (!hit || !el.contains(hit)) return;
  if (area.frame) {
    const f = area.frame,
      box = f.getBoundingClientRect();
    if (
      document.elementFromPoint(
        box.left + ((f.clientLeft + clientX) * box.width) / f.offsetWidth,
        box.top + ((f.clientTop + clientY) * box.height) / f.offsetHeight,
      ) !== f
    )
      return;
  }
  return { clientX, clientY };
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
  return short(
    el.getAttribute('aria-label') ||
      by ||
      own ||
      el.getAttribute('placeholder') ||
      el.getAttribute('title') ||
      (el.tagName === 'INPUT' ? '' : el.innerText),
  );
}
function description(el: HTMLElement) {
  if (
    !visible(el) ||
    sensitive.test(
      [
        el.id,
        el.getAttribute('name'),
        el.getAttribute('autocomplete'),
        el.getAttribute('placeholder'),
        el.getAttribute('aria-label'),
      ].join(' '),
    )
  )
    return;
  const name = label(el);
  if (!name) return;
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
    const input = el as HTMLInputElement;
    if (input.readOnly) return;
    if (['checkbox', 'radio'].includes(input.type))
      return { name, kind: '点击', checked: input.checked };
    if (!['text', 'search', 'number', 'textarea'].includes(input.type)) return;
    return { name, kind: '输入', filled: !!input.value };
  }
  if (el.tagName === 'SELECT') {
    const select = el as HTMLSelectElement;
    if (select.multiple) return;
    return {
      name,
      kind: '选择',
      selected: short(select.selectedOptions[0]?.label),
      options: [...select.options]
        .filter((o) => !o.matches(':disabled') && !o.hidden)
        .map((o) => short(o.label))
        .filter(Boolean)
        .slice(0, 40),
    };
  }
  return { name, kind: '点击' };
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
  bitmap?: ReturnType<typeof pixels>;
  x?: number;
  y?: number;
};
type Context = {
  navigate: () => Navigation | undefined;
  ready: () => Promise<boolean>;
  confirm: (name: string, reason: string) => Promise<boolean>;
  share?: (uri: string) => Promise<boolean>;
  send?: (uri: string, verify: () => Promise<void>) => void;
};
const selectors =
  'button,input,select,textarea,summary,[role=button],[role=tab],[role=checkbox],[role=radio],[role=switch],[role=option],[role=treeitem],canvas,img';
function stamp(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return JSON.stringify([
    r.x,
    r.y,
    r.width,
    r.height,
    el.getAttribute('aria-checked'),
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
  const pending = new Map<string, Candidate>();
  let seq = 0,
    path = '',
    view: string | undefined,
    guard: (() => Promise<void>) | undefined;
  function inspect(offset = 0) {
    const nav = ctx.navigate();
    if (!nav?.captureSessionGuard) throw stale();
    pending.clear();
    path = nav.path;
    view = nav.viewKey;
    guard = nav.captureSessionGuard();
    const controls: Record<string, unknown>[] = [],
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
    let total = 0,
      images = 0,
      next: number | undefined;
    for (const area of areas()) {
      for (const el of area.root.querySelectorAll<HTMLElement>(
        'h1,h2,h3,legend,output,[role=status],[role=alert],.ant-alert-message',
      )) {
        if (messages.length >= 12) break;
        if (visible(el) && point(area, el)) {
          const msg = short(el.innerText);
          if (msg && !messages.includes(msg)) messages.push(msg);
        }
      }
      for (const el of area.root.querySelectorAll<HTMLElement>(selectors)) {
        if (!visible(el)) continue;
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
          const base = { area, el, stamp: stamp(el), bitmap: frame };
          register(
            { ...base, kind: '图像', name: el.tagName + ' ' + images },
            { width: data.width, height: data.height },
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
          if (!info || !point(area, el)) continue;
          if (total++ < offset) continue;
          if (next != null || controls.length >= 32) {
            next ??= total - 1;
            continue;
          }
          const { name, kind, ...more } = info;
          register({ area, el, stamp: stamp(el), name, kind }, more);
        }
      }
    }
    return {
      tool: 'interact_interface',
      instruction:
        'ui 编号只用于 interact_interface，点击时 value 传空字符串。',
      controls,
      messages,
      next,
    };
  }
  async function act(id: string, value?: string) {
    const target = pending.get(id),
      validate = guard;
    if (!target || !validate) throw stale();
    const originalPath = path,
      originalView = view;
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
    } else if (value) throw new AgentPlanError('点击操作不接收额外参数');
    if (
      !(await ctx.confirm(
        name,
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
        input.value = value!;
        if (input.value !== value) throw stale();
      }
      input.dispatchEvent(new win.Event('input', { bubbles: true }));
      input.dispatchEvent(new win.Event('change', { bubbles: true }));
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
    } else el.click();
    return '已触发原控件，须按最新消息或图像变化核验';
  }
  return { inspect, act };
}
