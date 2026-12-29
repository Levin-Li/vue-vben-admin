import { point } from './control-hit';
import { observePageAction } from '../../page-action-scope';
import { nextTick } from 'vue';
import { runVirtualCursor } from './virtual-cursor';
import { findViewControl } from './view-controls';
import type { ViewRequest } from './view-request';

type Guard = () => Promise<void>;
const changed = () => new Error('控件或页面已变化，请重新确认当前页面。');

export async function operateView(
  request: ViewRequest,
  verify: Guard,
  signal: AbortSignal,
  mode: 'fast' | 'human' = 'fast',
) {
  signal.throwIfAborted();
  await verify();
  const target = findViewControl(request);
  if (!target)
    throw new Error(
      '未找到唯一可用的控件，请核对页面、行号和名称。未执行此步骤。',
    );
  const { el } = target;
  const originalRow = el
    .closest('[data-row-key]')
    ?.getAttribute('data-row-key');
  const initialValue =
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
      ? el.value
      : undefined;
  const state = () => {
    signal.throwIfAborted();
    const current = findViewControl(request);
    if (
      current?.el !== el ||
      el.closest('[data-row-key]')?.getAttribute('data-row-key') !== originalRow
    )
      throw changed();
    if (
      initialValue !== undefined &&
      (el as HTMLInputElement).value !== initialValue
    )
      throw changed();
    return current.ready;
  };
  let clicked = false;
  const guard = async () => {
    await verify();
    signal.throwIfAborted();
    if (!clicked) state();
  };
  const caption = {
    tab: '已切换到',
    expand: '已展开',
    collapse: '已收起',
    query: '查询已返回',
    detail: '已打开',
    dialog: '已打开',
    sort: '已排序',
    page: '已翻到',
    treeSelect: '已选中',
    treeExpand: '已展开',
    treeCollapse: '已收起',
    input: '已填写',
    select: '已选择',
  }[request.kind];
  if (target.ready) return '当前已是目标状态，无需重复操作。';
  // 兼容通道只执行模型已选择的唯一控件。每次异步等待后都重新验证。
  const perform = async () => {
    await guard();
    const hitTarget = el.closest<HTMLElement>('.ant-select-selector') ?? el;
    if (clicked || state() || !point({ root: document.body }, hitTarget)) throw changed();
    clicked = true;
    let reads = 0;
    if (target.execute) await target.execute(guard, signal);
    else reads = await observePageAction(() => el.click(), signal);
    for (let i = 0; i < 30; i++) {
      await nextTick();
      await guard();
      if (target.verify ? target.verify(reads) : state()) return;
      if (request.kind === 'query') break;
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    throw new Error('页面操作已发出，但结果未能核实。请在原页面核对，不会重复执行。');
  };
  if (mode === 'fast') await perform();
  else await runVirtualCursor(signal, [{ action: 'view', target: el, guard, perform }]);
  await guard();
  if (!clicked) throw changed();
  return caption + '「' + request.label + '」' +
    (request.value ? '（' + request.value + '）' : '') + '。';
}
