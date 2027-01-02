import { effectScope, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { datasetLinkKey } from '../../report-center/report-dataset-link';
import PreviewCard from '../../report-center/report-design-preview-card.vue';
import { canvasKey, useSavedCanvas, type CanvasSource } from '../saved-canvas';

function setup() {
  const page = { snapshotId:'7', layout:'GRID' as const, title:'经营', parameters:[], background:{},
    components:[{ id:'orders', title:'订单', type:'TABLE' as const, columns:['金额'],
      outputFieldIds:['field-0'], position:{x:0,y:0,width:1,height:1} }] };
  const read = vi.fn(async () => ({
    result:{ snapshotId:'7', outputFieldIds:['field-0'], rows:[[123]], hasMore:false },
    pageIndex:1, pageSize:10, total:1, elapsedMs:1, reused:false, diagnostics:[],
  }));
  const config = { version: '7', page:vi.fn(async()=>page), query:vi.fn(), reader:{read,cancel:vi.fn(async()=>{})} };
  const state = ref<CanvasSource>('sample');
  const scope = effectScope();
  const canvas = scope.run(() => useSavedCanvas(() => state.value))!;
  return {config, read, page, state, canvas, scope};
}
it('已保存时读取真实行，修改或撤权时立即清除，撤销后重新读取',async()=>{
  const {config,read,state,canvas,scope}=setup();
  try {
    expect(canvas.value.mode).toBe('sample');
    state.value=config; await flushPromises();
    expect(canvas.value.runtime?.state.components.orders?.result?.rows).toEqual([[123]]);
    state.value='sample';
    expect(canvas.value.runtime).toBeUndefined();
    state.value=config; await flushPromises();
    expect(read).toHaveBeenCalledTimes(2);
    state.value='denied';
    expect(canvas.value.mode).toBe('denied');
    expect(canvas.value.runtime).toBeUndefined();
  } finally {scope.stop()}
});
it('旧版本、缺少参数和查询失败都不回退为示例',async()=>{
  const {config,page,read,state,canvas,scope}=setup();
  try {
    state.value={...config,version:'8'};await flushPromises();
    expect(canvas.value.mode).toBe('failed');
    expect(read).not.toHaveBeenCalled();
    state.value={...config,page:async()=>({...page,parameters:[{key:'region',title:'地区',type:'TEXT' as const,required:true,requiredForAll:true}]})};
    await flushPromises();
    expect(canvas.value.runtime?.state.missingRequired).toBe(true);
    expect(read).not.toHaveBeenCalled();
    read.mockRejectedValueOnce(Error('失败'));
    state.value=config;await flushPromises();
    expect(canvas.value.runtime?.state.components.orders?.error).toBe(true);
    expect(canvas.value.mode).toBe('real');
  } finally {scope.stop()}
});
it('已离开的报表不处理迟到的目录响应',async()=>{
  const {config,page,read,state,canvas,scope}=setup();
  try {
    let resolve!:(value:typeof page)=>void;
    state.value={...config,page:()=>new Promise<typeof page>(done=>{resolve=done})};
    await flushPromises();state.value='denied';resolve(page);await flushPromises();
    expect(canvas.value.mode).toBe('denied');
    expect(read).not.toHaveBeenCalled();
  } finally {scope.stop()}
});

it('目录无版本时仍用已保存版本校验每一片，不显示过期行', async () => {
  const { config, page, state, canvas, scope } = setup();
  try {
    const withoutVersion = { ...page, snapshotId: undefined };
    state.value = { ...config, version: '8', page: async () => withoutVersion };
    await flushPromises();
    const result = canvas.value.runtime?.state.components.orders;
    expect(result?.versionMismatch).toBe(true);
    expect(result?.result).toBeNull();
  } finally { scope.stop(); }
});

it('画布读取草稿时标题可以打开数据集，整张预览不带编辑按钮', async () => {
  const {config, state, canvas, scope} = setup();
  const open = vi.fn();
  state.value = config;
  await flushPromises();
  const wrapper = mount(PreviewCard, {
    props: {
      live: true,
      component: {id:'orders', title:'订单', type:'TABLE', position:{x:0,y:0,width:1,height:1}, bindings:{}, dataset:'orders-data'},
      dataset: {id:'orders-data',title:'订单明细',root:'orders',fields:[],filters:[],relations:[]},
      catalog: {sources:[],relations:[]},
    },
    global: {provide: {
      [canvasKey]: canvas,
      [datasetLinkKey]: {open, readOnly:()=>false, source:()=> '订单', fallback:()=> '订单明细'},
    }},
  });
  try {
    await wrapper.get('.report-card-header button.dataset-link').trigger('click');
    expect(open).toHaveBeenCalledWith('orders-data');
    await wrapper.setProps({full:true});
    expect(wrapper.find('button.dataset-link').exists()).toBe(false);
  } finally { wrapper.unmount(); scope.stop(); }
});
