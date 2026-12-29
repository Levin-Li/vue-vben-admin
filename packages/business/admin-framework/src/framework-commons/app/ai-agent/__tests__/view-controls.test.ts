import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { operateView } from '../view-executor';
import { findViewControl } from '../view-controls';

const request = { kind: 'expand' as const, label: '业务说明' };
const guard = async () => {};
const signal = new AbortController().signal;
const hit = vi.fn(() => document.querySelector('summary'));

beforeEach(() => {
  document.body.innerHTML = '<main id="__vben_main_content"><details><summary style="visibility:visible">业务说明</summary>摘要</details></main>';
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  Object.defineProperty(document, 'elementFromPoint', {configurable:true,value:hit});
});
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'elementFromPoint');
  document.body.replaceChildren();
});
it('复核状态，目标已达成时不再触发', async () => {
  const click = vi.fn();
  document.querySelector('summary')!.addEventListener('click',click);
  await expect(operateView(request,guard,signal)).resolves.toContain('已展开');
  expect(findViewControl(request)?.ready).toBe(true);
  await expect(operateView(request,guard,signal)).resolves.toContain('无需重复');
  expect(click).toHaveBeenCalledTimes(1);
  await expect(operateView({...request,kind:'collapse'},guard,signal,'human')).resolves.toContain('已收起');
  expect(findViewControl(request)?.ready).toBe(false);
});
it('遮挡时保持关闭',async()=>{
  hit.mockReturnValueOnce(null);
  await expect(operateView(request,guard,signal)).rejects.toThrow();
  expect(findViewControl(request)?.ready).toBe(false);
});
it('同名节点被替换后不能继续点击',async()=>{
  const check = vi.fn(guard).mockResolvedValueOnce(undefined).mockImplementationOnce(async()=>{
    const node=document.querySelector('summary')!;
    node.replaceWith(node.cloneNode(true));
  });
  await expect(operateView(request,check,signal)).rejects.toThrow();
  expect(findViewControl(request)?.ready).toBe(false);
});
it('执行前撤销共享，不触发原控件',async()=>{
  const check=vi.fn(guard).mockResolvedValueOnce(undefined).mockRejectedValueOnce(Error('撤销共享'));
  await expect(operateView(request,check,signal)).rejects.toThrow('撤销共享');
  expect(findViewControl(request)?.ready).toBe(false);
});

it('排序只执行一次，按表头状态复核', async () => {
  document.querySelector('main')!.innerHTML = '<table><thead><tr><th class="ant-table-column-has-sorters" style="visibility:visible"><span class="ant-table-column-title">时长</span></th></tr></thead></table>';
  const th = document.querySelector('th')!;
  const click = vi.fn(() => th.setAttribute('aria-sort','ascending'));
  th.addEventListener('click',click);
  Object.defineProperty(document,'elementFromPoint',{configurable:true,value:()=>th});
  const order = {kind:'sort' as const,label:'时长',value:'升序'};
  await expect(operateView(order,guard,signal)).resolves.toContain('已排序');
  await expect(operateView(order,guard,signal)).resolves.toContain('无需重复');
  expect(click).toHaveBeenCalledTimes(1);
});
