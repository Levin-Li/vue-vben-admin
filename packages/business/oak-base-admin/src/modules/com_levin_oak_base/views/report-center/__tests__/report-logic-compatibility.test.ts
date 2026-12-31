import { DOMWrapper, flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';
import { describe, expect, it } from 'vitest';
import LogicEditor from '../report-logic-editor.vue';

describe('原有条件复用公共树',()=>{
  it('旧条件摘要保留参数标识，查询定义不被改写',()=>{
    const rows=[{name:'组织',operator:'EQ',parameter:'organization'}];const before=JSON.stringify(rows);
    const wrapper=mount(LogicEditor,{props:{rows,any:false,disabled:true}});
    expect(wrapper.get('.condition-sentence').text()).toBe('组织 等于 参数「organization」');expect(JSON.stringify(rows)).toBe(before);wrapper.unmount();
  });
  it('新增单条件组并向上挂载，独立身份条件保持相与',async()=>{
    const rows=ref<Array<{groupPath?:string;context?:string;name?:string;operator?:string;literal?:string}>>([{context:'CURRENT_USER_ID',name:'owner'}]);
    const Host=defineComponent({setup(){return()=>h(LogicEditor,{rows:rows.value,any:false,append:()=>rows.value.push({name:'name',operator:'EQ',literal:'甲'})});}});
    const wrapper=mount(Host,{attachTo:document.body});
    await wrapper.get('.node-action').trigger('click');await flushPromises();
    await new DOMWrapper(document.body).findAll('[role="menuitem"]')[1]!.trigger('click');
    expect(wrapper.find('[data-modal]').exists()).toBe(false);
    await flushPromises();
    await wrapper.get('.condition-children .node-action').trigger('click');await flushPromises();
    await new DOMWrapper(document.body).findAll('[role="menuitem"]').find(item=>item.text()==='添加单个条件')!.trigger('click');
    expect(rows.value).toHaveLength(2);
    expect(wrapper.findAll('.condition-node')).toHaveLength(2);
    expect(rows.value[0]!.context).toBe('CURRENT_USER_ID');
    expect(rows.value[0]!.groupPath).toBeUndefined();
    await wrapper.get('[aria-label="删除条件组"]').trigger('click');await flushPromises();
    await new DOMWrapper(document.body).findAll('[role="menuitem"]').find(item=>item.text().includes('仅删除此组'))!.trigger('click');
    expect(wrapper.findAll('.condition-node')).toHaveLength(1);
    expect(rows.value).toHaveLength(2);
    expect(rows.value[0]!.groupPath).toBeUndefined();
    wrapper.unmount();
  });
});
