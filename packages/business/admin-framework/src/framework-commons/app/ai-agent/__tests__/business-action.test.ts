import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick, ref, withDirectives } from 'vue';
import { expect, it, vi } from 'vitest';
import { Button } from 'ant-design-vue';
import {
  createBusinessAction,
  registerBusinessButtons,
} from '../../../shared/business-action';
import { operationSession } from '../../../shared/page-operations';

it('专用按钮共用原始点击、行对象与禁用状态，撤权和卸载后不可执行', async () => {
  const click = vi.fn(),
    disabled = ref(false),
    version = ref(1);
  const businessAction = createBusinessAction(() => route.path);
  const Page = defineComponent({
    setup: () => () =>
      withDirectives(
        h(
          Button,
          { key: version.value, disabled: disabled.value, onClick: click },
          () => '提交订单',
        ),
        [[businessAction]],
      ),
  });
  const route = { path: '/orders' };
  const wrapper = mount(Page, { attachTo: document.body });
  const off = registerBusinessButtons(() => route.path);
  const session = operationSession(
    () => ({ ...route, captureSessionGuard: () => async () => {} }),
    async () => true,
  );
  try {
    const button = wrapper.get('button');
    (button.element as HTMLButtonElement).style.visibility = 'visible';
    vi.spyOn(button.element, 'getClientRects').mockReturnValue([
      { width: 20 },
    ] as unknown as DOMRectList);
    await button.trigger('click');
    expect(click).toHaveBeenCalledOnce();
    const id = session.inspect().actions[0]!.id;
    await session.execute(id);
    expect(click).toHaveBeenCalledTimes(2);
    const stale = session.inspect().actions[0]!.id;
    version.value++;
    await nextTick();
    await expect(session.execute(stale)).rejects.toThrow();
    const replaced = wrapper.get('button').element as HTMLButtonElement;
    replaced.style.visibility = 'visible';
    vi.spyOn(replaced, 'getClientRects').mockReturnValue([
      { width: 20 },
    ] as unknown as DOMRectList);
    const revoked = session.inspect().actions[0]!.id;
    disabled.value = true;
    await nextTick();
    await expect(session.execute(revoked)).rejects.toThrow();
    expect(click).toHaveBeenCalledTimes(2);
    expect(session.inspect().actions).toHaveLength(0);
  } finally {
    wrapper.unmount();
    off();
    vi.restoreAllMocks();
  }
  expect(session.inspect().actions).toHaveLength(0);
});

it('外壳禁用鼠标但内容可交互的弹窗必须拦截旧页面按钮', async () => {
  const click = vi.fn(),
    path = '/page';
  const directive = createBusinessAction(() => path);
  const wrapper = mount(
    defineComponent({
      setup: () => () =>
        withDirectives(h('button', { onClick: click }, '后台按钮'), [
          [directive],
        ]),
    }),
    { attachTo: document.body },
  );
  const off = registerBusinessButtons(() => path);
  const session = operationSession(
    () => ({ path, captureSessionGuard: () => async () => {} }),
    async () => true,
  );
  const dialog = document.createElement('div');
  dialog.className = 'ant-modal';
  dialog.style.pointerEvents = 'none';
  dialog.innerHTML =
    '<div class="ant-modal-content" style="pointer-events:auto">普通表单</div>';
  try {
    for (const el of [wrapper.element as HTMLElement, dialog]) {
      el.style.visibility = 'visible';
      vi.spyOn(el, 'getClientRects').mockReturnValue([
        { width: 30 },
      ] as unknown as DOMRectList);
    }
    const old = session.inspect().actions[0]!.id;
    document.body.append(dialog);
    await expect(session.execute(old)).rejects.toThrow();
    expect(session.inspect().actions).toEqual([]);
    expect(click).not.toHaveBeenCalled();
  } finally {
    off();
    wrapper.unmount();
    dialog.remove();
    vi.restoreAllMocks();
  }
});

it('把重复行中的普通按钮和前置标题配对，不丢弃两行或混淆目标', async () => {
  const path = '/editor',
    change = vi.fn();
  const d = createBusinessAction(() => path);
  const page = mount(
    defineComponent({
      setup: () => () =>
        h(
          'main',
          ['收入', '成本'].map((name) =>
            h('div', [
              h('span', name),
              withDirectives(
                h('button', { onClick: () => change(name) }, '分组'),
                [[d]],
              ),
            ]),
          ),
        ),
    }),
    { attachTo: document.body },
  );
  const off = registerBusinessButtons(() => path);
  try {
    for (const el of (
      page.element as HTMLElement
    ).querySelectorAll<HTMLElement>('button,span')) {
      el.style.visibility = 'visible';
      vi.spyOn(el, 'getClientRects').mockReturnValue([
        { width: 30 },
      ] as unknown as DOMRectList);
    }
    const session = operationSession(
      () => ({ path, captureSessionGuard: () => async () => {} }),
      async () => true,
    );
    const actions = session.inspect().actions;
    expect(actions.map((a) => a.target)).toEqual(['收入', '成本']);
    await session.execute(actions[1]!.id);
    expect(change).toHaveBeenCalledExactlyOnceWith('成本');
  } finally {
    off();
    page.unmount();
    vi.restoreAllMocks();
  }
});

it('搜索结果按展开分区区分同名字段', async () => {
  const path = '/editor',
    change = vi.fn();
  const d = createBusinessAction(() => path);
  const page = mount(
    defineComponent({
      setup: () => () =>
        h(
          'main',
          ['收入', '成本'].map((name) =>
            h('section', [
              h('button', { 'aria-expanded': 'true', disabled: true }, name),
              h('div', [
                h('span', '负责人'),
                withDirectives(
                  h('button', { onClick: () => change(name) }, '分组'),
                  [[d]],
                ),
              ]),
            ]),
          ),
        ),
    }),
    { attachTo: document.body },
  );
  const off = registerBusinessButtons(() => path);
  try {
    for (const el of (
      page.element as HTMLElement
    ).querySelectorAll<HTMLElement>('button,span')) {
      el.style.visibility = 'visible';
      vi.spyOn(el, 'getClientRects').mockReturnValue([
        { width: 30 },
      ] as unknown as DOMRectList);
    }
    const session = operationSession(
      () => ({ path, captureSessionGuard: () => async () => {} }),
      async () => true,
    );
    const actions = session.inspect().actions;
    expect(actions.map((a) => a.target)).toEqual([
      '负责人 · 收入',
      '负责人 · 成本',
    ]);
    await session.execute(actions[1]!.id);
    expect(change).toHaveBeenCalledExactlyOnceWith('成本');
  } finally {
    off();
    page.unmount();
    vi.restoreAllMocks();
  }
});

it('选择器用渲染标签匹配，忽略禁用候选并确认标签更新', async () => {
  const path = '/picker',
    d = createBusinessAction(() => path);
  const item = ref('饼图');
  const page = mount(
    defineComponent({
      setup: () => () =>
        h('main', [
          withDirectives(
            h(
              'div',
              {
                class: 'ant-select ant-select-show-search',
                'aria-label': '类别',
              },
              [
                h('div', { class: 'ant-select-selector' }, [
                  h('input', {
                    role: 'combobox',
                    style: 'opacity:0',
                    'aria-controls': 'options',
                    'aria-expanded': 'true',
                  }),
                  h('span', { class: 'ant-select-selection-item' }, item.value),
                ]),
              ],
            ),
            [[d, undefined, 'field']],
          ),
          h('div', { class: 'ant-select-dropdown' }, [
            h('div', { id: 'options' }),
            h(
              'div',
              {
                class: 'ant-select-item-option ant-select-item-option-disabled',
              },
              '柱状图',
            ),
            h(
              'div',
              {
                class: 'ant-select-item-option',
                onClick: () => {
                  item.value = '柱状图';
                },
              },
              '柱状图',
            ),
          ]),
        ]),
    }),
    { attachTo: document.body },
  );
  const off = registerBusinessButtons(() => path);
  try {
    for (const el of (
      page.element as HTMLElement
    ).querySelectorAll<HTMLElement>('*')) {
      el.style.visibility = 'visible';
      vi.spyOn(el, 'getClientRects').mockReturnValue([
        { width: 40 },
      ] as unknown as DOMRectList);
    }
    const session = operationSession(
      () => ({ path, captureSessionGuard: () => async () => {} }),
      async () => true,
    );
    const select = session.inspect().actions[0]!;
    expect(select.options).toEqual(['柱状图']);
    expect(select).toMatchObject({
      kind: '选择',
      label: '类别',
      display: '饼图',
    });
    await expect(session.execute(select.id, '常规柱状图')).resolves.toContain(
      '未确认',
    );
    expect(page.get('input').element.value).toBe('');
    expect(item.value).toBe('饼图');
    await expect(
      session.execute(session.inspect().actions[0]!.id, '柱状图'),
    ).resolves.toContain('已触发');
    expect(session.inspect().actions[0]?.display).toBe('柱状图');
  } finally {
    off();
    page.unmount();
    vi.restoreAllMocks();
  }
});

it('排除标记阻止默认值和原生上传暴露，动态加标记后旧引用失效', async () => {
  const excluded = ref(true), click = vi.fn();
  const directive = createBusinessAction(() => '/config');
  const Page = defineComponent({ setup: () => () => h('div', { 'data-agent-exclude': excluded.value ? '' : undefined }, [
    withDirectives(h('input', { 'aria-label': '默认值', value: 'tiny-demo-value', type: 'text' }), [[directive, '', 'field']]),
    withDirectives(h('button', { onClick: click }, '上传设置'), [[directive]]),
  ]) });
  const wrapper = mount(Page, { attachTo: document.body });
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({ visibility: 'visible', display: 'block', pointerEvents: 'auto', opacity: '1' } as CSSStyleDeclaration);
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([new DOMRect(0, 0, 100, 30)] as unknown as DOMRectList);
  const off = registerBusinessButtons(() => '/config');
  const session = operationSession(() => ({ path: '/config', captureSessionGuard: () => async () => {} }), async () => true);
  try {
    expect(session.inspect().actions).toEqual([]);
    expect(JSON.stringify(session.inspect())).not.toContain('tiny-demo-value');
    excluded.value = false; await nextTick();
    const old = session.inspect().actions.find(item => item.label === '上传设置')!.id;
    excluded.value = true; await nextTick();
    await expect(session.execute(old)).rejects.toThrow();
    expect(click).not.toHaveBeenCalled();
  } finally { off(); wrapper.unmount(); vi.restoreAllMocks(); }
});

it('已授权字段展示约束和前景结果区域，仅本地提示不能免除确认', async()=>{
 const directive=createBusinessAction(()=>'/sheet');
 const wrapper=mount(defineComponent({setup:()=>()=>h('form',[
   withDirectives(h('input',{type:'text',maxlength:18}),[[directive,{fieldLabel:'水位',help:'只接受厘米',required:true},'field']]),
   withDirectives(h('button',{type:'button','aria-controls':'output',onClick:vi.fn()},'计算'),[[directive,undefined,'button']]),
   h('div',{id:'output','aria-label':'测量结果',role:'region'})
 ])}),{attachTo:document.body});
 const off=registerBusinessButtons(()=>'/sheet');
 try{
   vi.spyOn(HTMLElement.prototype,'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
   wrapper.element.querySelectorAll('*').forEach((el:HTMLElement)=>el.style.visibility='visible');
   const session=operationSession(()=>({path:'/sheet',captureSessionGuard:()=>async()=>{}}),async()=>false);
   const items=session.inspect().actions;
   expect(items.find(i=>i.label==='水位')).toMatchObject({required:true,maxLength:18,guidance:'只接受厘米'});
   expect(items.find(i=>i.label==='计算')).toMatchObject({formFields:['水位'],resultRegion:'测量结果',confirmation:true});
   wrapper.get('#output').element.setAttribute('hidden','');
   expect(session.inspect().actions.find(i=>i.label==='计算')).not.toHaveProperty('resultRegion','测量结果');
 }finally{off();wrapper.unmount();vi.restoreAllMocks();}
});
