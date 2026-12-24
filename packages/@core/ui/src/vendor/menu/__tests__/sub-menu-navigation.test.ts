import { mount } from '@vue/test-utils';
import { h } from 'vue';
import { describe, expect, it } from 'vitest';

import Menu from '../components/menu.vue';
import SubMenu from '../sub-menu.vue';

describe('submenu navigation', () => {
  it('selects a navigable submenu while preserving its expand interaction', async () => {
    const wrapper = mount(Menu, {
      props: { mode: 'vertical' },
      slots: {
        default: () => h(SubMenu, {
          menu: {
            children: [{ name: '子菜单', path: '/group/child' }],
            name: '可访问分组',
            navigateOnClick: true,
            path: '/group',
          },
        }),
      },
    });

    await wrapper.getComponent({ name: 'SubMenuContent' }).trigger('click');

    expect(wrapper.emitted('open')).toEqual([['/group', ['/group']]]);
    expect(wrapper.emitted('select')).toEqual([['/group', ['/group']]]);
    wrapper.unmount();
  });

  it('only expands a submenu when it is not marked as navigable', async () => {
    const wrapper = mount(Menu, {
      props: { mode: 'vertical' },
      slots: {
        default: () => h(SubMenu, {
          menu: {
            children: [{ name: '子菜单', path: '/group/child' }],
            name: '普通分组',
            path: '/group',
          },
        }),
      },
    });

    await wrapper.getComponent({ name: 'SubMenuContent' }).trigger('click');

    expect(wrapper.emitted('open')).toEqual([['/group', ['/group']]]);
    expect(wrapper.emitted('select')).toBeUndefined();
    wrapper.unmount();
  });

  it('prevents browser text selection from the submenu click area', () => {
    const wrapper = mount(Menu, {
      props: { mode: 'vertical' },
      slots: {
        default: () => h(SubMenu, {
          menu: {
            children: [{ name: '子菜单', path: '/group/child' }],
            name: '分组菜单',
            path: '/group',
          },
        }),
      },
    });

    const event = new Event('selectstart', {
      bubbles: true,
      cancelable: true,
    });

    expect(
      wrapper
        .getComponent({ name: 'SubMenuContent' })
        .element.dispatchEvent(event),
    ).toBe(false);
    expect(event.defaultPrevented).toBe(true);
    wrapper.unmount();
  });

});

it('opens parent then clicks the rendered leaf once and accepts no stale or disabled target',async()=>{
 const wrapper=mount(Menu,{attachTo:document.body,props:{mode:'vertical'},slots:{default:()=>h(SubMenu,{menu:{path:'/parent',name:'示例',children:[{path:'/child',name:'子项'},{path:'/off',name:'关闭',disabled:true}]}})}});
 try{
 const el=wrapper.findAll('[role=menuitem]')[0]!.element as HTMLElement;
 const clicks:string[]=[];
 el.addEventListener('click',()=>clicks.push('click'));
 for(const n of wrapper.findAll('[role=menuitem]'))Object.defineProperty(n.element,'getClientRects',{value:()=>[new DOMRect(0,0,90,30)]});
 const menu=wrapper.vm as unknown as {clickVisible:(path:string,guard:()=>Promise<void>)=>Promise<void>};
 await expect(menu.clickVisible('/child',async()=>{throw Error('stale')})).rejects.toThrow('stale');
 await expect(menu.clickVisible('/off',async()=>{})).rejects.toThrow();
 await menu.clickVisible('/child',async()=>{});
 expect(clicks).toEqual(['click']);
 expect(wrapper.emitted('select')).toEqual([['/child',['/parent','/child']]]);
 expect(wrapper.emitted('open')).toBeTruthy();
 }finally{wrapper.unmount()}
});
