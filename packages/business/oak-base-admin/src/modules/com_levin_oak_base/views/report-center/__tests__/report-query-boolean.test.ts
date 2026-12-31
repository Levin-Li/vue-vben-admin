import { DOMWrapper, flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';
import { describe, expect, it } from 'vitest';
import type { ReportFormula } from '../../../api/report-definition-management-service';
import QueryValue from '../report-query-value.vue';
import QueryBoolean from '../report-query-boolean.vue';

const Modal=defineComponent({props:['open'],emits:['ok','cancel'],setup(props,{slots,emit}){return()=>props.open?h('section',{'data-modal':true},[slots.default?.(),h('button',{onClick:()=>emit('cancel')},'取消编辑'),h('button',{onClick:()=>emit('ok')},'确认编辑')]):null;}});
const Button=defineComponent({setup(_,{slots,attrs}){return()=>h('button',attrs,slots.default?.());}});
const Tooltip=defineComponent({setup(_,{slots}){return()=>slots.default?.();}});
function editor(){
  const expression=ref<ReportFormula>({op:'AND',args:[]});
  const Host=defineComponent({setup(){return()=>h(QueryBoolean,{modelValue:expression.value,'onUpdate:modelValue':value=>expression.value=value,fields:[{key:'u:name',title:'用户名称',type:'STRING'}]});}});
  return {expression,wrapper:mount(Host,{attachTo:document.body,global:{stubs:{AModal:Modal,AButton:Button,ATooltip:Tooltip}}})};
}
describe('共用条件树的实际编辑操作',()=>{
  it('新增条件自动编辑，取消单条和单子项组均恢复原树',async()=>{
    const {wrapper,expression}=editor();
    for(const index of [0,1]){
      await wrapper.get('.node-action').trigger('click');await flushPromises();await new DOMWrapper(document.body).findAll('[role="menuitem"]')[index]!.trigger('click');
      if(index===1){expect(wrapper.find('[data-modal]').exists()).toBe(false);await flushPromises();
    await wrapper.get('.condition-children .node-action').trigger('click');await flushPromises();
    await new DOMWrapper(document.body).findAll('[role="menuitem"]').find(item=>item.text()==='添加单个条件')!.trigger('click');}
      expect(wrapper.find('[data-modal]').exists()).toBe(true);
      await wrapper.findAll('[data-modal] button').find(button=>button.text()==='取消编辑')!.trigger('click');
      expect(wrapper.findAll('.condition-sentence')).toHaveLength(0);expect(expression.value).toEqual({op:'AND',args:[]});
    }
    wrapper.unmount();
  });
  it('添加组、编辑叶子并取反，保存值与可读摘要同步',async()=>{
    const {wrapper,expression}=editor();
    await wrapper.get('.node-action').trigger('click');await flushPromises();
    await new DOMWrapper(document.body).findAll('[role="menuitem"]')[1]!.trigger('click');
    expect(wrapper.find('[data-modal]').exists()).toBe(false);
    await flushPromises();
    await wrapper.get('.condition-children .node-action').trigger('click');await flushPromises();
    await new DOMWrapper(document.body).findAll('[role="menuitem"]').find(item=>item.text()==='添加单个条件')!.trigger('click');
    expect(wrapper.findAll('.condition-node')).toHaveLength(2);
    // 新增时已打开编辑窗，必须直接保存，不能靠重新点叶子刷新引用。
    await wrapper.findAll('[aria-label="比较方式"] button').find(button=>button.text()==='包含')!.trigger('click');
    await wrapper.get('input[aria-label="取值内容"]').setValue('渠道');
    await wrapper.findAll('[data-modal] > button').find(button=>button.text()==='确认编辑')!.trigger('click');
    expect(wrapper.get('.condition-sentence').text()).toContain('包含 “渠道”');
    expect(JSON.stringify(expression.value)).toContain('渠道');
    await wrapper.get('[aria-label="单条条件取反"]').trigger('click');
    expect(wrapper.get('[aria-label="单条条件取反"]').attributes('aria-pressed')).toBe('true');
    expect(JSON.stringify(expression.value)).toContain('NOT');
    wrapper.unmount();
  });
});

it('分支返回值和函数参数保留数字字符串和小数精度', async () => {
  const modelValue: ReportFormula = { op: 'NUMBER', value: '0' };
  const wrapper = mount(QueryValue, { props: { fields: [], modelValue }, global: { stubs: { AModal: Modal } } });
  try {
    const input = wrapper.get('input[aria-label="取值内容"]');
    for (const literal of ['1', '100', '-0.25', '9007199254740993.01']) {
      await input.setValue(literal);
      expect(modelValue.value).toBe(literal);
    }
  } finally { wrapper.unmount(); }
});
