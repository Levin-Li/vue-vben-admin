import { afterEach, expect, it, vi } from 'vitest';
import { interfaceSession } from '../interface-fallback';
import {registerLocalUiControl} from '../../../shared/ui-semantics';
import type { Navigation } from '../page';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});
function setup(confirm = async () => true) {
  document.body.innerHTML =
    '<main><button>登记</button><button disabled>撤销</button><input type=password aria-label="登录"><input aria-label="密钥"><div hidden><button>隐藏</button></div></main>';
  const button = document.querySelector('button')!;
  const click = vi.fn();
  button.onclick = click;
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({
    visibility: 'visible',
    display: 'block',
    pointerEvents: 'auto',
    opacity: '1',
  } as CSSStyleDeclaration);
  const box = new DOMRect(4, 4, 50, 50);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(box);
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
    box,
  ] as unknown as DOMRectList);
  const hit = vi.spyOn(document, 'elementFromPoint').mockReturnValue(button);
  const nav = {
    path: '/demo',
    viewKey: '1',
    captureSessionGuard: () => async () => {},
  } as Navigation;
  const ui = interfaceSession({
    confirm,
    navigate: () => nav,
    ready: async () => true,
  });
  const { controls } = ui.inspect();
  expect(controls.map((c) => c.label)).toEqual(['登记']);
  return { ui, button, click, hit, nav };
}
it('仅当前可用目标可以执行一次', async () => {
  const { ui, click } = setup();
  await ui.act('ui1');
  expect(click).toHaveBeenCalledTimes(1);
  await expect(ui.act('ui1')).rejects.toThrow();
});
it('取消不触发控件', async () => {
  const { ui, click } = setup(async () => false);
  expect(await ui.act('ui1')).toContain('取消');
  expect(click).not.toHaveBeenCalled();
});
it.each(['切页', '遮挡', '禁用', '重绘'])(
  '确认期间发生%s时丢弃原目标',
  async (mode) => {
    const { ui, button, hit, click, nav } = setup(async () => {
      if (mode === '切页') nav.path = '/other';
      if (mode === '遮挡') hit.mockReturnValue(document.body);
      if (mode === '禁用') button.disabled = true;
      if (mode === '重绘') button.replaceWith(button.cloneNode(true));
      return true;
    });
    await expect(ui.act('ui1')).rejects.toThrow(/变化/);
    expect(click).not.toHaveBeenCalled();
  },
);

it('原生日期和树节点按可见名称操作，日期回读', async () => {
  const { ui, button, hit } = setup();
  button.outerHTML =
    '<input aria-label="日期" type="date"><div role="treeitem" aria-label="北区"></div>';
  const input = document.querySelector('input[type=date]') as HTMLInputElement;
  hit.mockReturnValue(input);
  const field = ui.inspect().controls[0]!;
  expect(field.label).toBe('日期');
  expect(await ui.act(String(field.id), '2026-12-24')).toContain('即时读回');
  expect(input.value).toBe('2026-12-24');
  const tree = document.querySelector('[role=treeitem]') as HTMLElement;
  hit.mockReturnValue(tree);
  const click = vi.fn();
  tree.onclick = click;
  const node = ui.inspect().controls[0]!;
  await ui.act(String(node.id));
  expect(click).toHaveBeenCalledOnce();
});

it('虚拟列表只滚动一屏，滚动后原引用失效', async () => {
  const confirm = vi.fn(async () => true);
  const { ui, button, hit } = setup(confirm);
  button.outerHTML = '<div class="rc-virtual-list-holder"></div>';
  const el = document.querySelector('.rc-virtual-list-holder') as HTMLElement;
  Object.defineProperties(el, {
    scrollHeight: { value: 800 },
    clientHeight: { value: 100 },
  });
  hit.mockReturnValue(el);
  const id = String(ui.inspect().controls[0]!.id);
  await ui.act(id, '下');
  expect(el.scrollTop).toBe(80);
  expect(confirm).not.toHaveBeenCalled();
  await expect(ui.act(id, '下')).rejects.toThrow();
});

it('同名 DOM 控件跨页也不能凭顺序选取', () => {
  const { ui, button, hit } = setup();
  const nodes = Array.from({ length: 33 }, (_, i) => {
    const el = document.createElement('button');
    el.setAttribute('aria-label', i % 32 ? '记录' + i : '删除');
    el.getBoundingClientRect = () => new DOMRect(0, i * 10, 10, 10);
    return el;
  });
  button.parentElement!.replaceChildren(...nodes);
  hit.mockImplementation((_x, y) => nodes[Math.floor(y / 10)]!);
  expect(ui.inspect().controls.some((c) => c.label === '删除')).toBe(false);
  expect(ui.inspect(32).controls).toEqual([]);
});

it('拖拽重验双方并遵循目标是否接受 drop', async () => {
  const { ui, button, hit } = setup();
  button.outerHTML =
    '<div draggable="true" aria-label="甲"></div><div draggable="true" aria-label="乙"></div>';
  const [start, end] = [
    ...document.querySelectorAll<HTMLElement>('[draggable]'),
  ];
  end!.getBoundingClientRect = () => new DOMRect(120, 10, 50, 50);
  hit.mockImplementation((x) => (x > 100 ? end! : start!));
  const drop = vi.fn();
  end!.addEventListener('dragover', (event) => event.preventDefault());
  end!.addEventListener('drop', drop);
  const pair = ui.inspect().controls;
  expect(pair).toHaveLength(2);
  await ui.act(String(pair[0]!.id), String(pair[1]!.id));
  expect(drop).toHaveBeenCalledOnce();
});

it('只读表单标签和可操作引用分开，敏感标签与实际值不进入观察', () => {
  const { ui, button, hit } = setup();
  button.parentElement!.innerHTML =
    '<div role="dialog"><div class="ant-form-item-label"><label>名称</label></div><input disabled value="原始数据"><div class="ant-form-item-label"><label>登录密码</label></div></div>';
  const labels = document.querySelectorAll('.ant-form-item-label');
  hit.mockReturnValue(labels[0]!);
  const data = ui.inspect();
  expect(data.fields).toEqual(['名称']);
  expect(data.controls).toEqual([]);
  expect(JSON.stringify(data)).not.toMatch(/登录密码|原始数据/);
});

it('助手仅遮住标签中心时读取仍可命中的部分，完全遮挡则隐藏', () => {
  const { ui, button, hit } = setup();
  button.parentElement!.innerHTML =
    '<div role="dialog"><div class="ant-form-item-label"><label>名称</label></div></div><div class="agent-panel"></div>';
  const panel = document.querySelector('.agent-panel')!,
    field = document.querySelector('.ant-form-item-label')!;
  hit.mockImplementation((x) => (x > 40 ? field : panel));
  expect(ui.inspect().fields).toEqual(['名称']);
  hit.mockReturnValue(panel);
  expect(ui.inspect().fields).toEqual([]);
});

it('弹窗中只读取可见复选项文本和状态，不读取原始值', () => {
  const { ui, button, hit } = setup();
  button.parentElement!.innerHTML =
    '<div role="dialog"><label><input type="checkbox" value="hidden-id">查看订单</label><label><input type="checkbox">登录密码</label></div>';
  const input = document.querySelector('input')!;
  hit.mockReturnValue(input);
  expect(ui.inspect().choices).toEqual([{ label: '查看订单', checked: false }]);
  input.checked = true;
  const after = ui.inspect();
  expect(after.choices).toEqual([{ label: '查看订单', checked: true }]);
  expect(JSON.stringify(after)).not.toContain('hidden-id');
});

it('只读取前台详情中的可见状态或版本，不带其它原始内容', () => {
  const { ui, button, hit } = setup();
  button.parentElement!.innerHTML =
    '<div role="dialog"><dl><dt>流程状态</dt><dd>待审核</dd><dt>密码状态</dt><dd>保密</dd><dt>其他</dt><dd>未授权</dd></dl></div>';
  const dd = document.querySelector('dd')!;
  hit.mockReturnValue(dd);
  expect(ui.inspect().messages).toEqual(['流程状态：待审核']);
});

it('日期时间按浏览器规范化零秒，无效输入不清空已有日期', async () => {
  const { ui, button, hit } = setup();
  button.outerHTML = '<input aria-label="日期时间" type="datetime-local">';
  const input = document.querySelector(
    'input[type=datetime-local]',
  ) as HTMLInputElement;
  hit.mockReturnValue(input);
  const event = vi.fn();
  input.addEventListener('change', event);
  await ui.act(String(ui.inspect().controls[0]!.id), '2026-12-24T15:25:00');
  expect(input.value).toMatch(/^2026-12-24T15:25(:00)?$/);
  const previous = input.value;
  await expect(
    ui.act(String(ui.inspect().controls[0]!.id), 'invalid'),
  ).rejects.toThrow();
  expect(input.value).toBe(previous);
  expect(event).toHaveBeenCalledOnce();
});

it('可见局部错误独立于普通消息和控件计数，消失后清除', () => {
  const { ui, button, hit } = setup();
  button.outerHTML = '<div role="alert">组件加载失败</div>';
  const alert = document.querySelector('[role=alert]')!;
  hit.mockReturnValue(alert);
  expect(ui.inspect().errors).toEqual(['组件加载失败']);
  alert.remove();
  expect(ui.inspect().errors).toEqual([]);
});

it('普通空结果、行数与报错分开，不读取邻近的任意明细', () => {
  const { ui, button, hit } = setup();
  button.parentElement!.innerHTML =
    '<div>暂无数据</div><div>23 ms · 1 行</div><div>敏感明细</div>';
  const nodes = [...document.querySelectorAll('main div')];
  nodes.forEach((node, i) =>
    vi
      .spyOn(node, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(0, i * 10, 10, 10)),
  );
  hit.mockImplementation((_x, y) => nodes[Math.floor(y / 10)]!);
  expect(ui.inspect().messages).toEqual(['暂无数据', '23 ms · 1 行']);
  expect(ui.inspect().errors).toEqual([]);
});

it('按同一分区的标题绑定行数，不用画布像素多少判断空数据', () => {
  const { ui, button, hit } = setup();
  button.parentElement!.innerHTML =
    '<section><h3>趋势</h3><div>18 ms · 1 行</div></section><section><h3>来源</h3><div>8 ms · 0 行</div></section>';
  const nodes = [...document.querySelectorAll('main section div')];
  nodes.forEach((node, i) =>
    vi
      .spyOn(node, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(0, i * 10, 10, 10)),
  );
  hit.mockImplementation((_x, y) => nodes[Math.floor(y / 10)] ?? document.body);
  expect(ui.inspect().sections).toEqual([
    { title: '趋势', rows: 1, state: '有数据' },
    { title: '来源', rows: 0, state: '暂无数据' },
  ]);
});

it('兜底扫描尊重排除区域，既不暴露默认值也不允许原生上传旁路', async () => {
  const { ui } = setup();
  document.querySelector('main')!.insertAdjacentHTML('beforeend', '<section data-agent-exclude><input aria-label="默认值" value="tiny-demo-value"><button>上传设置</button></section>');
  const result = ui.inspect();
  expect(result.controls.some(item => item.label === '默认值' || item.label === '上传设置')).toBe(false);
  expect(JSON.stringify(result)).not.toContain('tiny-demo-value');
  const old = result.controls[0]!.id;
  document.querySelector('main')!.setAttribute('data-agent-exclude', '');
  await expect(ui.act(String(old), '')).rejects.toThrow();
});

it('框架明确标记的本地展开折叠不请求业务确认，未标记控件仍确认',async()=>{
 const confirm=vi.fn(async()=>false);
 const {ui,button,click}=setup(confirm);
 const unregister=registerLocalUiControl(button);
 button.setAttribute('aria-expanded','false');
 button.onclick=()=>{click();button.setAttribute('aria-expanded','true');};
 const item=ui.inspect().controls[0]!;
 expect(item.readOnly).toBe(true);
 await ui.act(String(item.id));expect(click).toHaveBeenCalledTimes(1);expect(confirm).not.toHaveBeenCalled();
 unregister();
 const ordinary=ui.inspect().controls[0]!;
 expect(ordinary.readOnly).toBeUndefined();
 await ui.act(String(ordinary.id));expect(confirm).toHaveBeenCalledTimes(1);expect(click).toHaveBeenCalledTimes(1);
});
it('本地展开折叠的语义标记改变后旧引用不能执行',async()=>{
 const {ui,button,click}=setup();
 const unregister=registerLocalUiControl(button);button.setAttribute('aria-expanded','false');
 const item=ui.inspect().controls[0]!;
 unregister();
 await expect(ui.act(String(item.id))).rejects.toThrow();
 expect(click).not.toHaveBeenCalled();
});

it('DOM 自行伪造界面效果属性不能跳过确认',async()=>{
 const confirm=vi.fn(async()=>false);const {ui,button,click}=setup(confirm);
 button.setAttribute('data-ui-local-disclosure','');button.setAttribute('aria-expanded','false');
 const control=ui.inspect().controls[0]!;
 expect(control.readOnly).toBeUndefined();await ui.act(String(control.id));
 expect(confirm).toHaveBeenCalledOnce();expect(click).not.toHaveBeenCalled();
});

it('共用本地列选框的原生输入继承已登记控件语义，普通业务选框不继承',async()=>{
 const confirm=vi.fn(async()=>false);const {ui,button,hit}=setup(confirm);
 const label=document.createElement('label');label.textContent='示例列';
 const input=document.createElement('input');input.type='checkbox';label.append(input);button.replaceWith(label);
 hit.mockReturnValue(input);const unregister=registerLocalUiControl(label);
 const control=ui.inspect().controls.find(x=>x.label==='示例列')!;
 expect(control.readOnly).toBe(true);await ui.act(String(control.id));expect(input.checked).toBe(true);expect(confirm).not.toHaveBeenCalled();
 unregister();const ordinary=ui.inspect().controls.find(x=>x.label==='示例列')!;
 expect(ordinary.readOnly).toBeUndefined();await ui.act(String(ordinary.id));expect(confirm).toHaveBeenCalledOnce();expect(input.checked).toBe(true);
});

it('无编译插件的子项目从现有表单和前景结果区发现约束，隐藏字段不出现，按钮保留确认', async()=>{
 const confirm=vi.fn(async()=>false);
 const {ui,hit}=setup(confirm);
 document.querySelector('main')!.innerHTML='<form><input required maxlength="16" aria-label="温度"><input aria-label="密钥"><button type="button" title="按当前时间范围读取" aria-controls="result" aria-label="读取">读取</button></form><section role="region" aria-label="本期结果" id="result"></section>';
 const input=document.querySelector('input')!;
 const button=document.querySelector('button')!;
 const click=vi.fn();
 button.onclick=click;
 vi.spyOn(input,'getBoundingClientRect').mockReturnValue(new DOMRect(100,4,50,50));
 hit.mockImplementation(x=>x>=100?input:button);
 const page=ui.inspect();
 expect(page.controls).toHaveLength(2);
 expect(page.controls[0]).toMatchObject({required:true,maxLength:16});
 expect(page.controls[1]).toMatchObject({formFields:['温度'],resultRegion:'本期结果',guidance:'按当前时间范围读取'});
 await ui.act(String(page.controls[1]!.id),'');
 expect(confirm).toHaveBeenCalledOnce();
 expect(click).not.toHaveBeenCalled();
 document.querySelector('#result')!.setAttribute('hidden','');
 expect(ui.inspect().controls[1]?.resultRegion).toBeUndefined();
});

it('表格窗口、虚拟渲染与滚动只表示观察事实，不推算总数',()=>{
 const {ui,hit}=setup();
 document.querySelector('main')!.innerHTML='<div class="ant-table-wrapper"><div class="rc-virtual-list-holder"><div role="row">数据行</div></div><button class="ant-pagination-next" aria-disabled="false">下一页</button></div>';
 const wrapper=document.querySelector('.ant-table-wrapper') as HTMLElement;
 const scroll=wrapper.firstElementChild!;
 Object.defineProperties(scroll,{clientHeight:{value:50},scrollHeight:{value:500}});
 hit.mockReturnValue(wrapper);
 expect(ui.inspect().regions[0]).toEqual({kind:'table',rendered:1,virtual:true,scrollable:true,next:true});
});

it('页面兜底按标识或标题命中平台规则，普通分类不受影响', async () => {
  const {initializeAgentSensitiveFields} = await import('../../../shared/agent-field-policy');
  const { ui, hit } = setup();
  const field = document.createElement('input');
  document.querySelector('main')!.replaceChildren(field);
  hit.mockReturnValue(field);
  field.setAttribute('aria-label','账号类别');
  field.name='category';
  expect(ui.inspect().controls.map(c=>c.label)).toContain('账号类别');
  try {
    initializeAgentSensitiveFields(['cat*']);
    expect(ui.inspect().controls).toHaveLength(0);
    initializeAgentSensitiveFields(['账号类别']);
    expect(ui.inspect().controls).toHaveLength(0);
  } finally { initializeAgentSensitiveFields() }
});

it('字段名按字面匹配，浏览器声明的密码和一次性验证码始终受保护', () => {
  const { ui, hit } = setup();
  const field = document.createElement('input');
  document.querySelector('main')!.replaceChildren(field);
  hit.mockReturnValue(field);
  field.setAttribute('aria-label','密码错误次数');
  field.name='passwordErrorCount';
  expect(ui.inspect().controls.map(c=>c.label)).toEqual(['密码错误次数']);
  field.type='password';
  expect(ui.inspect().controls).toHaveLength(0);
  field.type='text';
  field.setAttribute('autocomplete','one-time-code');
  expect(ui.inspect().controls).toHaveLength(0);
});

it('助手悬浮窗可以暂时让位，但只有重新命中的按钮才能执行，结束时恢复位置', async () => {
  const { ui, button, hit, click } = setup();
  const panel = document.createElement('div');
  panel.className = 'vben-draggable-floating-panel agent-floating-window';
  panel.innerHTML = '<section class="agent-panel page-sharing"></section>';
  document.body.append(panel);
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(900);
  hit.mockReturnValue(panel);
  expect(ui.inspect()).toMatchObject({ controls: [], panelObstruction: true });
  expect(ui.uncover()).toBe(true);
  expect(panel.style.translate).toBe('828px');
  hit.mockReturnValue(document.body);
  expect(ui.inspect().controls).toEqual([]);
  expect(click).not.toHaveBeenCalled();
  hit.mockReturnValue(button);
  const [item] = ui.inspect().controls;
  await ui.act(item!.id);
  expect(click).toHaveBeenCalledTimes(1);
  ui.restorePanel();
  expect(panel.style.translate).toBe('');
  panel.remove();
});

it('重叠窗口只提供实际命中的前景，切换、并列和确认层均不能穿透', async () => {
  const { ui, hit } = setup();
  document.body.innerHTML = '<div role="dialog"><button>底层</button></div><div role="dialog"><button>前景</button></div>';
  const [back, front] = document.querySelectorAll('button');
  hit.mockReturnValue(front!);
  const reading = ui.inspect();
  expect(reading.dialogCount).toBe(2);
  expect(reading.controls.map(c => c.label)).toEqual(['前景']);
  hit.mockReturnValue(back!);
  await expect(ui.act(reading.controls[0]!.id)).rejects.toThrow();
  hit.mockReturnValue(document.body);
  expect(ui.inspect().controls).toEqual([]);
  expect(ui.blocked()).toBe(true);
  hit.mockReturnValue(front!);
  back!.parentElement!.remove();
  expect(ui.inspect().dialogCount).toBe(1);
  document.body.insertAdjacentHTML('beforeend', '<div role="alertdialog">确认</div>');
  expect(ui.inspect().controls).toEqual([]);
  expect(ui.blocked()).toBe(true);
});

it('普通输入返回实时显示、空值与约束，修改后旧引用失效，敏感和遮挡值不外发', async () => {
  const { ui, hit } = setup();
  document.querySelector('main')!.innerHTML =
    '<form><input aria-label="观测点" required maxlength="24" value="南岸"><output role="status">待复核</output></form>';
  const input = document.querySelector('input')!;
  hit.mockReturnValue(input);
  const [first] = ui.inspect().controls;
  expect(first).toMatchObject({ display: '南岸', required: true, maxLength: 24 });
  input.value = '';
  await expect(ui.act(String(first!.id), '修改')).rejects.toThrow();
  expect(ui.inspect().controls[0]).toMatchObject({ display: '', missing: true });
  input.value = 'private@example.org';
  expect(JSON.stringify(ui.inspect())).not.toContain('private@example');
  input.value = '遮挡值';
  hit.mockReturnValue(document.body);
  expect(JSON.stringify(ui.inspect())).not.toContain('遮挡值');
  hit.mockReturnValue(input);
  input.setAttribute('autocomplete', 'one-time-code');
  expect(ui.inspect().controls).toEqual([]);
});

it('只读输入与置灰字段提供状态而没有可执行引用，关联错误可区分', () => {
  const { ui, hit } = setup();
  document.querySelector('main')!.innerHTML =
    '<input aria-label="版本说明" readonly value="一版">';
  const input = document.querySelector('input')!;
  hit.mockReturnValue(input);
  const result = ui.inspect();
  expect(result.controls).toHaveLength(0);
  expect(result.passiveFields).toEqual([expect.objectContaining({label:'版本说明', display:'一版', readOnly:true})]);
  input.readOnly = false;
  input.disabled = true;
  expect(ui.inspect().passiveFields[0]).toMatchObject({disabled:true});
  input.disabled = false;
  input.setAttribute('aria-invalid', 'true');
  expect(ui.inspect().controls[0]).toMatchObject({invalid:true});
});

it('分页、单选和范围日期按当前可见状态补齐，禁用与遮挡不能操作',()=>{
 const {ui,hit}=setup();
 const main=document.querySelector('main')!;
 main.innerHTML='<ul class="ant-pagination"><li class="ant-pagination-item ant-pagination-item-active">1</li><li class="ant-pagination-item">2</li></ul><label class="ant-radio-wrapper"><input type="radio" checked>蓝色</label><label class="ant-radio-wrapper ant-radio-wrapper-disabled"><input type="radio" disabled>红色</label><div class="ant-picker ant-picker-range"><input placeholder="起始" value="2025-06-10" readonly><input placeholder="结束" value="2025-06-13" readonly></div>';
 const items=[...main.querySelectorAll<HTMLElement>('li,label,.ant-picker input')];
 items.forEach((item,i)=>vi.spyOn(item,'getBoundingClientRect').mockReturnValue(new DOMRect(i*100,0,60,30)));
 hit.mockImplementation(x=>items[Math.floor(x/100)]!);
 const list=ui.inspect().controls;
 expect(list).toEqual(expect.arrayContaining([expect.objectContaining({label:'第2页'}),expect.objectContaining({label:'蓝色',checked:true}),expect.objectContaining({display:'2025-06-10'})]));
 expect(JSON.stringify(list)).not.toContain('红色');
 hit.mockReturnValue(document.body);
 expect(ui.inspect().controls).toEqual([]);
});

it('树选择器分开暴露展开和选择，禁用分支和背景不可触达',async()=>{
 const {ui,hit}=setup();
 const popup=document.createElement('div');
 popup.className='ant-select-dropdown ant-tree-select-dropdown';
 popup.innerHTML='<div class="ant-select-tree-treenode"><span class="ant-select-tree-switcher ant-select-tree-switcher_close"></span><span class="ant-select-tree-title">原料</span></div><div class="ant-select-tree-treenode-disabled"><span class="ant-select-tree-title">受限</span></div>';
 document.body.append(popup);
 const [toggle,node]=popup.querySelectorAll<HTMLElement>('span');
 vi.spyOn(node!,'getBoundingClientRect').mockReturnValue(new DOMRect(120,0,50,50));
 hit.mockImplementation(x=>x>100?node!:toggle!);
 const {controls}=ui.inspect();
 expect(controls.map(c=>c.label)).toEqual(['展开或折叠 原料','原料']);
 const click=vi.fn();node!.onclick=click;
 node!.parentElement!.classList.add('ant-select-tree-treenode-disabled');
 await expect(ui.act(controls[1]!.id)).rejects.toThrow();
 expect(click).not.toHaveBeenCalled();
});

it('未注入的卡片、越页、替换后的旧引用和独立子控件不会触发卡片',async()=>{
 const {bindActivation}=await import('../../../shared/activation');
 const {ui,hit}=setup();
 const main=document.querySelector('main')!;
 main.innerHTML='<article><strong>航拍记录</strong><button>收藏</button></article>';
 const card=main.querySelector('article')!;
 const click=vi.fn();card.onclick=click;
 hit.mockReturnValue(card);
 expect(ui.inspect().controls).toEqual([]);
 bindActivation(card,'/other');
 try{
   expect(ui.inspect().controls).toEqual([]);
   bindActivation(card,'/demo');
   const [entry]=ui.inspect().controls;
   expect(entry?.label).toBe('航拍记录');
   bindActivation(card,'/demo');
   await expect(ui.act(entry!.id)).rejects.toThrow();
   hit.mockReturnValue(card.querySelector('button')!);
   expect(ui.inspect().controls.map(x=>x.label)).toEqual(['收藏']);
   hit.mockReturnValue(card);
   card.setAttribute('aria-disabled','true');
   expect(ui.inspect().controls).toEqual([]);
   expect(click).not.toHaveBeenCalled();
 }finally{bindActivation(card)}
});

it('外层规则阻止展示，范围日期和选项不泄露受保护字段',()=>{
 const {ui,hit}=setup();
 const main=document.querySelector('main')!;
 main.innerHTML='<section data-sensitive="true"><div role="status">不可显示的值</div><label class="ant-checkbox-wrapper"><input type="checkbox">私密选择</label></section>';
 hit.mockReturnValue(main.querySelector('div'));
 const page=ui.inspect();
 expect(page.messages).toEqual([]);
 expect(page.controls).toEqual([]);
});

it('SVG 只有真实曲线命中才可操作，遮挡和空白不能触发',async()=>{
 const {point}=await import('../control-hit');
 const {hit}=setup();
 const main=document.querySelector('main')!;
 const curve=document.createElement('div');
 main.append(curve);
 vi.spyOn(curve,'matches').mockReturnValue(true);
 Object.assign(curve,{getScreenCTM:()=>({}),getTotalLength:()=>100,getPointAtLength:(n:number)=>({matrixTransform:()=>({x:n,y:4})})});
 hit.mockImplementation((x,y)=>x===25&&y===4?curve:document.body);
 expect(point({root:main},curve)).toEqual({clientX:25,clientY:4});
 hit.mockReturnValue(document.body);
 expect(point({root:main},curve)).toBeUndefined();
});

it('前景排除区域不能通过另挂的下拉候选或背景继续交互',()=>{
 const {ui,hit}=setup();
 document.body.insertAdjacentHTML('beforeend','<div role="dialog" data-agent-exclude><input value="私密" /></div><div class="ant-select-dropdown"><div role="option">不公开</div></div>');
 hit.mockReturnValue(document.querySelector('[role=option]')!);
 expect(ui.inspect().controls).toEqual([]);
 expect(ui.blocked()).toBe(true);
});

it('动态切换为拖拽模式后保留原有拖拽，不再执行旧点击',async()=>{
 const {bindActivation}=await import('../../../shared/activation');
 const {ui,hit}=setup();
 const main=document.querySelector('main')!;
 main.innerHTML='<div aria-label="项目甲"><span>项目甲</span></div>';
 const item=main.firstElementChild as HTMLElement;
 hit.mockReturnValue(item);
 bindActivation(item,'/demo');
 try {
   const first=ui.inspect().controls[0]!;
   expect(first.kind).toBe('点击');
   item.setAttribute('draggable','true');
   await expect(ui.act(first.id)).rejects.toThrow();
   expect(ui.inspect().controls[0]?.kind).toBe('拖拽');
 }finally{bindActivation(item)}
});

it('同组禁用操作只提供状态，不创建点击引用，过滤敏感与遮挡内容', () => {
  const {ui,button,hit}=setup();
  button.parentElement!.innerHTML='<div><input placeholder="原料"><button disabled aria-label="入篮"></button><button disabled aria-label="密钥"></button><button disabled hidden>不展示</button></div>';
  const input=document.querySelector('input')!;
  const add=document.querySelector('button')!;
  hit.mockReturnValueOnce(input).mockReturnValue(add);
  const controls=ui.inspect().controls;
  expect(controls).toHaveLength(1);
  expect(controls[0]).toMatchObject({label:'原料',nearbyDisabled:['入篮']});
  hit.mockReturnValue(input);
  expect(ui.inspect().controls[0]).not.toHaveProperty('nearbyDisabled');
});

it('禁用提示框只读命中独占外壳，按钮仍不可操作', () => {
  const {ui,button,hit}=setup();
  button.parentElement!.innerHTML='<div><input placeholder="原料"><span class="ant-tooltip-disabled-compatible-wrapper"><button style="pointer-events:none" disabled aria-label="入篮"></button></span></div>';
  const input=document.querySelector('input')!;
  const shell=document.querySelector('span')!;
  vi.mocked(getComputedStyle).mockImplementation(el=>({
    visibility:'visible',display:'block',opacity:'1',
    pointerEvents:el.tagName==='BUTTON'?'none':'auto',
  } as CSSStyleDeclaration));
  hit.mockReturnValueOnce(input).mockReturnValue(shell);
  expect(ui.inspect().controls).toMatchObject([{label:'原料',nearbyDisabled:['入篮']}]);
  shell.appendChild(document.createElement('i'));
  hit.mockReturnValueOnce(input).mockReturnValue(shell);
  expect(ui.inspect().controls[0]).not.toHaveProperty('nearbyDisabled');
});

it('自动完成的输入消失占位符时可核对原节点，遮挡和敏感内容不读回', () => {
  const {ui,button,hit}=setup();
  button.parentElement!.innerHTML='<div class="ant-select-auto-complete"><div class="ant-select-selector"><input type="search" value="海棠"></div></div>';
  const input=document.querySelector('input')!;
  hit.mockReturnValue(input.parentElement);
  expect(ui.matchesInput(input,'海棠','树种')).toBe(true);
  expect(ui.matchesInput(input,'松树','树种')).toBe(false);
  expect(ui.matchesInput(input,'海棠','口令')).toBeUndefined();
  hit.mockReturnValue(document.body);
  expect(ui.matchesInput(input,'海棠','树种')).toBeUndefined();
  expect(ui.inspect().controls).toHaveLength(0);
});

it('折叠弹出菜单提供展示信息，不把普通按钮误标为本地授权',()=>{
 const {button,ui}=setup();
 button.setAttribute('aria-expanded','false');
 button.setAttribute('aria-haspopup','menu');
 const item=ui.inspect().controls[0];
 expect(item).toMatchObject({expanded:'false',popup:'menu'});
 expect(item?.readOnly).not.toBe(true);
});
