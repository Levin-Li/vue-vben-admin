import { afterEach, expect, it, vi } from 'vitest';
import { isAiOperationMarked, markAiOperation } from '../../../ai-operation-marker';
import { assertAgentRequest, withAgentOperation } from '../../../agent-operation-policy';

afterEach(()=>vi.useRealTimers());
it('单一时间变量在15秒边界自然失效',()=>{
  vi.useFakeTimers({toFake:['Date']}); vi.setSystemTime(100_000);
  markAiOperation(); expect(isAiOperationMarked()).toBe(true);
  vi.setSystemTime(114_999); expect(isAiOperationMarked()).toBe(true);
  vi.setSystemTime(115_000); expect(isAiOperationMarked()).toBe(false);
});
it('新动作重计15秒，不会被旧动作提前清除',()=>{
  vi.useFakeTimers({toFake:['Date']}); vi.setSystemTime(200_000); markAiOperation();
  vi.setSystemTime(210_000); markAiOperation();
  vi.setSystemTime(215_000); expect(isAiOperationMarked()).toBe(true);
  vi.setSystemTime(225_000); expect(isAiOperationMarked()).toBe(false);
});
it('动作入口刷新标记，标记过期不解除固定对象限制',async()=>{
  vi.useFakeTimers({toFake:['Date']}); vi.setSystemTime(300_000);
  await expect(withAgentOperation(async()=>{
    expect(isAiOperationMarked()).toBe(true);
    vi.setSystemTime(316_000); expect(isAiOperationMarked()).toBe(false);
    assertAgentRequest('/Tenant/list','GET');
  },'Tenant')).rejects.toThrow('租户对象');
  await expect(withAgentOperation(async()=>{
    vi.setSystemTime(332_000); expect(isAiOperationMarked()).toBe(false);
    assertAgentRequest('/User/delete','DELETE');
  },'User')).rejects.toThrow('人工确认');
});
