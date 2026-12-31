import { mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import QueryDateRange from '../query-date-range.vue';
import { resolvePeriod } from '../date-range-shortcuts';

const global = { stubs: { ARangePicker: {template:'<div><slot name="renderExtraFooter" /></div>'} } };
afterEach(()=>vi.useRealTimers());

it.each([true,false])('选择季度自动填入首尾日，时间模式 %s', async showTime=>{
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026,4,19,12));
  const wrapper=mount(QueryDateRange,{global,props:{showTime,valueFormat:showTime?'YYYY-MM-DDTHH:mm:ss':'YYYY-MM-DD'}});
  await wrapper.findAll('button').find(b=>b.text()==='本季度')!.trigger('click');
  expect(wrapper.emitted('update:value')).toEqual([[showTime?['2026-04-01T00:00:00','2026-06-30T23:59:59']:['2026-04-01','2026-06-30']]]);
  expect(wrapper.emitted('change')?.[0]?.[2]).toEqual({kind:'QUARTER'});
  wrapper.unmount();
});
it('禁用任意一端时不允许快捷填值',()=>{
  const wrapper=mount(QueryDateRange,{global,props:{disabled:[true,false]}});
  expect(wrapper.findAll('button')).toHaveLength(0);
  wrapper.vm.selectPeriod({kind:'TODAY'});
  expect(wrapper.emitted('update:value')).toBeUndefined();
  wrapper.unmount();
});
it('昨天和本周正确跨年',()=>{
  const day=new Date(2026,0,1);
  expect(resolvePeriod({kind:'YESTERDAY'},'DATE_RANGE',day)).toBe('2025-12-31/2025-12-31');
  expect(resolvePeriod({kind:'WEEK'},'DATE_RANGE',day)).toBe('2025-12-29/2026-01-04');
});
