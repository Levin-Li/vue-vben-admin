import { DOMWrapper, flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, reactive } from 'vue';
import { describe, expect, it } from 'vitest';
import Node from '../report-condition-tree-node.vue';
import { conditionGroup, conditionLeaf } from '../report-condition-tree';

describe('公共条件节点交互',()=>{
  it('点击全部/任一满足可往返切换，保留取反、单子项和顺序，只读禁止切换',async()=>{
    const node=reactive(conditionGroup([conditionLeaf({groupPath:'A1'})]));node.not=true;
    const wrapper=mount(Node,{props:{node,root:true,summary:()=> '姓名 等于 甲'}});
    expect(wrapper.get('.logic-toggle').text()).toBe('全部满足');expect(wrapper.find('select').exists()).toBe(false);
    await wrapper.get('.logic-toggle').trigger('click');expect(node.logic).toBe('OR');expect(wrapper.get('.logic-toggle').text()).toBe('任一满足');expect(node.not).toBe(true);expect(node.children).toHaveLength(1);
    await wrapper.get('.logic-toggle').trigger('click');expect(node.logic).toBe('AND');
    await wrapper.setProps({disabled:true});await wrapper.get('.logic-toggle').trigger('click');expect(node.logic).toBe('AND');expect(wrapper.get('.logic-toggle').attributes('title')).toBeUndefined();wrapper.unmount();
  });
  it('添加菜单挂在当前弹窗中并越过树的滚动容器，可点击两种添加入口',async()=>{
    const node=reactive(conditionGroup());
    const Host=defineComponent({setup(){return()=>h('section',{class:'ant-modal-content'},[h('div',{class:'condition-tree-scroll'},[h(Node,{node,root:true,summary:()=>''})])]);}});
    const wrapper=mount(Host,{attachTo:document.body});
    await wrapper.get('.node-action').trigger('click');await flushPromises();
    const menu=document.querySelector<HTMLElement>('[role="menu"]')!;expect(menu).toBeTruthy();expect(menu.closest('.condition-tree-scroll')).toBeNull();expect(menu.closest('.ant-modal-content')).toBe(wrapper.element);
    await new DOMWrapper(menu).findAll('[role="menuitem"]')[0]!.trigger('click');
    expect(wrapper.getComponent(Node).emitted('add')?.[0]).toEqual([node.id,false]);
    await wrapper.get('.node-action').trigger('click');await flushPromises();
    const items=new DOMWrapper(document.body).findAll('[role="menuitem"]');await items.at(-1)!.trigger('click');
    expect(wrapper.getComponent(Node).emitted('add')?.[1]).toEqual([node.id,true]);wrapper.unmount();
  });
});

it('取反区分整组和单条，铅笔保留可访问名称且只读不提供写入按钮',async()=>{
  const leaf=conditionLeaf({groupPath:'A1'});
  const node=reactive(conditionGroup([leaf]));
  const wrapper=mount(Node,{props:{node,root:true,summary:()=> '名称 等于 甲'}});
  try {
    const group=wrapper.get('[aria-label="条件组取反"]');
    const item=wrapper.get('[aria-label="单条条件取反"]');
    expect(item.text()).toBe("取反");
    expect(group.text()).toBe('取反');
    expect(wrapper.get('.collapse-button').text()).toContain('条件组');
    expect(wrapper.get('.group-count').text()).toBe('1');
    await group.trigger('click');
    expect(group.attributes('aria-pressed')).toBe('true');
    expect(item.attributes('aria-pressed')).toBe('false');
    await item.trigger('click');
    expect(item.attributes('aria-pressed')).toBe('true');
    const pencil=wrapper.get('[aria-label="编辑条件"]');
    expect(pencil.text()).toBe('');
    expect(pencil.find('svg').exists()).toBe(true);
    await pencil.trigger('click');
    expect(wrapper.emitted('edit')?.[0]).toEqual([leaf.row]);
    await wrapper.setProps({disabled:true});
    expect(wrapper.find('.leaf-edit').exists()).toBe(false);
    expect(wrapper.findAll('.negate-button:disabled')).toHaveLength(2);
  } finally {wrapper.unmount()}
});
