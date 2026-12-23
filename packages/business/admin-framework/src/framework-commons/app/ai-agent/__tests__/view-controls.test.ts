import { PageController } from '@page-agent/page-controller';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { operateView } from '../page-agent';
import { findViewControl } from '../view-controls';

// 模拟 Chrome 的 Navigation API，避免 SDK 为旧浏览器启动跨用例轮询。
vi.hoisted(()=>{Object.defineProperty(window,'navigation',{configurable:true,value:new EventTarget()})});

const request = { kind: 'expand' as const, label: '业务说明' };
const guard = async () => {};
const controller = new AbortController();
const choose = async (index: number) => index;

beforeEach(() => {
  document.body.innerHTML = '<main id="__vben_main_content"><details><summary style="visibility:visible">业务说明</summary>摘要</details></main>';
  vi.spyOn(HTMLElement.prototype,'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  // DOM 布局和命中编号由真实浏览器提供，单元测试仅替代这一层。
  vi.spyOn(PageController.prototype,'updateTree').mockImplementation(async()=>{
    const marker = document.querySelector('summary')?.getAttribute('data-oak-view-index');
    return '[17]<summary data-oak-view-index='+marker+'>业务说明 />';
  });
});
afterEach(()=>{vi.restoreAllMocks();document.body.replaceChildren()});
it('复用 SDK 点击与状态复核，只传递控件编号，重复操作不触发模型',async()=>{
 const select=vi.fn(choose);
 const signal=controller.signal;
 await expect(operateView(request,guard,signal,select)).resolves.toContain('已展开');
 expect(select.mock.calls).toEqual([[17]]);
 expect(findViewControl(request)?.ready).toBe(true);
 expect(document.querySelector('[data-oak-view-index]')).toBeNull();
 await expect(operateView(request,guard,signal,select)).resolves.toContain('无需重复');
 expect(select).toHaveBeenCalledTimes(1);
 await expect(operateView({...request,kind:'collapse'},guard,signal,select)).resolves.toContain('已收起');
 expect(findViewControl(request)?.ready).toBe(false);
});
it('模型选择错误编号时保持关闭',async()=>{
 await expect(operateView(request,guard,controller.signal,async()=>11)).rejects.toThrow();
 expect(findViewControl(request)?.ready).toBe(false);
});
it('同名节点被替换后不能继续点击',async()=>{
 await expect(operateView(request,guard,controller.signal,async(index)=>{
 const node=document.querySelector('summary')!;
 node.replaceWith(node.cloneNode(true));return index;
 })).rejects.toThrow();
 expect(findViewControl(request)?.ready).toBe(false);
});
