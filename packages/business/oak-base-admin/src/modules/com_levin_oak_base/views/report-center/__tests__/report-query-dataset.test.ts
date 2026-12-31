import { DOMWrapper, flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, reactive } from 'vue';
import { describe, expect, it } from 'vitest';
import type { ReportDataset, ReportPageDesign, ReportSourceCatalog } from '../../../api/report-definition-management-service';
import QueryDataset from '../report-query-dataset.vue';
const Modal=defineComponent({props:['open','title'],emits:['ok','cancel'],setup(props,{slots,emit}){return()=>props.open?h('section',{'data-modal':props.title},[slots.default?.(),h('button',{'data-action':'ok',onClick:()=>emit('ok')},'确定'),h('button',{'data-action':'cancel',onClick:()=>emit('cancel')},'取消')]):null;}});
const Button=defineComponent({setup(_,{attrs,slots}){return()=>h('button',attrs,slots.default?.());}});
const Input=defineComponent({props:['value','disabled'],emits:['update:value'],setup(props,{attrs,emit}){return()=>h('input',{...attrs,value:props.value,disabled:props.disabled,onInput:(event:Event)=>emit('update:value',(event.target as HTMLInputElement).value)});}});
const NumberInput=defineComponent({props:['value'],emits:['change'],setup(props,{attrs,emit}){return()=>h('input',{...attrs,value:props.value,onInput:(event:Event)=>emit('change',(event.target as HTMLInputElement).value||null)});}});
const Select=defineComponent({props:['value','options','filterOption'],setup(props,{attrs}){return()=>h('select',attrs,(props.options??[]).map((option:{label:string;value:string})=>h('option',{value:option.value},option.label)));}});
const Tag=defineComponent({props:['closable'],emits:['close'],setup(props,{slots,emit}){return()=>h('span',{'data-scope-tag':true},[slots.default?.(),props.closable?h('button',{'aria-label':'删除默认条件',onClick:(event:MouseEvent)=>emit('close',event)},'×'):null]);}});
const catalog:ReportSourceCatalog={sources:[{id:'users',title:'用户',entityName:'User',fields:[{id:'name',title:'姓名',type:'STRING'},{id:'orgId',title:'组织',type:'ORGANIZATION'}]},{id:'organizations',title:'组织',entityName:'Organization',fields:[{id:'id',title:'组织标识',type:'ORGANIZATION'}]}],relations:[{id:'userOrg',leftSource:'users',leftField:'orgId',rightSource:'organizations',rightField:'id',multipliesLeft:false}]};
function fixture(){const dataset:ReportDataset=reactive({id:'data',root:'users',permissionModel:'DATASET',relations:[],fields:[{fieldId:'name',source:'users',name:'name',aggregation:'NONE'}],filters:[],limit:20} as ReportDataset);const design={version:1,title:'测试',layout:'GRID',background:{},datasets:[dataset],parameters:[],components:[]} as ReportPageDesign;return{dataset,wrapper:mount(QueryDataset,{attachTo:document.body,props:{dataset,design,catalog},global:{stubs:{AModal:Modal,AButton:Button,AInput:Input,AInputNumber:NumberInput,ASelect:Select,ATag:Tag,ATooltip:{template:'<span><slot/></span>'},ReportHavingEditor:defineComponent({props:['dataset','design','catalog','disabled','sortOnly'],setup(){return()=>h('div');}})}}})};}
describe('独立数据集编辑的回滚与无限制',()=>{
  it('关联表排在目录第一位时新增分支仍属于业务对象',async()=>{
    const {dataset,wrapper}=fixture();
    dataset.relations.push('userOrg');
    await wrapper.setProps({catalog:{...catalog,sources:[...catalog.sources].reverse()}});
    await wrapper.findAll('button').find(button=>button.text()==='＋ 分支字段')!.trigger('click');
    expect(dataset.fields.at(-1)).toMatchObject({source:'users',name:'name'});
    wrapper.unmount();
  });
  it('输出选择按显示名称及公共拼音匹配，不依赖内部字段标识',()=>{
    const {wrapper}=fixture();
    const picker=wrapper.findAllComponents(Select).find(component=>component.attributes('aria-label')==='选择输出字段')!;
    const matches=picker.props('filterOption') as (input:string,option:{label:string;value:string})=>boolean;
    expect(matches('xm',{label:'用户 / 姓名',value:'opaque:opaque'})).toBe(true);
    expect(matches('name',{label:'User / name',value:'opaque:opaque'})).toBe(true);
    wrapper.unmount();
  });
  it('默认条件按服务端资格删除与恢复，只读不能删除',async()=>{
    const {dataset,wrapper}=fixture();dataset.scopeConditions=[{source:'users',kind:'TENANT',enabled:true},{source:'users',kind:'ORG_ACCESS',enabled:true},{source:'users',kind:'CONFIDENTIAL',enabled:true},{source:'users',kind:'PERSONAL',enabled:true}];
    await wrapper.findAll('nav button').find(button=>button.text()==='筛选条件')!.trigger('click');
    expect(wrapper.findAll('[aria-label="删除默认条件"]')).toHaveLength(0);
    await wrapper.setProps({catalog:{...catalog,scopeConditionPermissions:{canDisableTenant:true,canDisableOrganization:true,canDisableConfidential:true,canDisablePersonal:true}}});
    expect(wrapper.findAll('[aria-label="删除默认条件"]')).toHaveLength(4);
    expect(wrapper.get('.query-fixed').text()).toContain('用户.租户 等于 用户租户');
    expect(wrapper.findAll('.query-fixed .report-operator')).toHaveLength(4);
    await wrapper.get('[aria-label="删除默认条件"]').trigger('click');expect(dataset.scopeConditions[0]?.enabled).toBe(false);
    expect(wrapper.findAll('[data-scope-tag]').map(tag=>tag.text()).join('')).not.toContain('用户.租户 等于 用户租户');
    await wrapper.get('.query-removed-scopes summary').trigger('click');
    await wrapper.findAll('.query-removed-scopes button').find(button=>button.text().startsWith('恢复 用户')&&button.text().endsWith('等于 用户租户'))!.trigger('click');
    expect(dataset.scopeConditions[0]?.enabled).toBe(true);
    await wrapper.setProps({disabled:true});expect(wrapper.findAll('[aria-label="删除默认条件"]')).toHaveLength(0);wrapper.unmount();
  });
  it('对象别名同时用于可见标签和结构预览，不泄漏内部命名空间',()=>{
    const {wrapper}=fixture();expect(wrapper.get('[aria-label="业务对象别名"]').text()).toBe('u');
    expect(wrapper.get('pre').text()).toContain('SELECT u.name');expect(wrapper.get('pre').text()).toContain('FROM User u');expect(wrapper.get('pre').text()).not.toContain('undefined');wrapper.unmount();
  });
  it('嵌套在数据集内新增条件直接保存仍更新真实模型及摘要',async()=>{
    const {dataset,wrapper}=fixture();
    await wrapper.findAll('nav button').find(button=>button.text()==='筛选条件')!.trigger('click');
    await wrapper.get('.node-action').trigger('click');await flushPromises();await new DOMWrapper(document.body).findAll('[role="menuitem"]')[0]!.trigger('click');
    await wrapper.findAll('[data-modal="编辑条件"] [aria-label="比较方式"] button').find(button=>button.text()==='不为空')!.trigger('click');
    await wrapper.get('[data-modal="编辑条件"] [data-action="ok"]').trigger('click');
    expect(JSON.stringify(dataset.whereExpression)).toContain('NOT_NULL');expect(wrapper.get('.condition-sentence').text()).toContain('不为空');wrapper.unmount();
  });
  it('清空记录限制与可选字段名后保存缺省语义',async()=>{
    const {dataset,wrapper}=fixture();await wrapper.get('[aria-label="记录数输出限制"]').setValue('');expect(dataset.limit).toBeUndefined();
    dataset.fields[0]!.title='别名';await wrapper.get('[aria-label="输出字段名称"]').setValue('');expect(dataset.fields[0]!.title).toBeUndefined();wrapper.unmount();
  });
  it('取消新增分支不留下一个未定义的输出列',async()=>{
    const {dataset,wrapper}=fixture();await wrapper.findAll('button').find(button=>button.text()==='＋ 分支字段')!.trigger('click');expect(dataset.fields).toHaveLength(2);
    await wrapper.get('[data-modal="编辑字段表达式"] [data-action="cancel"]').trigger('click');expect(dataset.fields).toHaveLength(1);wrapper.unmount();
  });
  it('取消新增关联清掉关联方式、匹配条件和临时范围属性',async()=>{
    const {dataset,wrapper}=fixture();const before=JSON.stringify(dataset);
    await wrapper.findAll('button').find(button=>button.text()==='＋ 添加关联对象')!.trigger('click');
    expect(dataset.relations).toEqual(['userOrg']);expect(dataset.leftRelations).toEqual(['userOrg']);
    await wrapper.get('[data-modal="添加关联对象"] [data-action="cancel"]').trigger('click');expect(JSON.stringify(dataset)).toBe(before);wrapper.unmount();
  });
});
