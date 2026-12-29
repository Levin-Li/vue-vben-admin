import {afterEach,expect,it,vi} from 'vitest';
import {registerOperationSurface} from '../../../shared/page-operations';
import {runAgentTurn} from '../chat';
import {connection} from './native-fixture';
import {compactObservations} from '../observation-history';
import {localText} from '../local-text';

afterEach(()=>{sessionStorage.clear();vi.restoreAllMocks();vi.unstubAllGlobals();});
const nav={path:'/form',viewKey:'form',menus:[{name:'演示',path:'/form'}],captureSessionGuard:()=>async()=>{},open:vi.fn(),selectSidebar:vi.fn()};
const turn=()=>runAgentTurn([{role:'User',content:'填写示例并核对'}],'/form',false,'test',vi.fn(),undefined,undefined,undefined,undefined,{navigation:()=>nav});

it('结构化引用可局部覆盖并组合只读动作，对象版本变化后拒绝复用',async()=>{
 let version='one'; const filled:string[]=[]; const read=vi.fn();
 const off=registerOperationSurface(()=>({title:'演示',path:'/form',revision:version,actions:[
  {key:'config',label:'配置',kind:'输入',structured:true,structuredScope:version,readOnly:true,run:v=>{filled.push(v!);}},
  {key:'read',label:'核对',readOnly:true,composable:true,run:read},
  {key:'save',label:'保存',composable:true,run:vi.fn()},
 ]}));
 try {
  let ref='';
  const last=()=>JSON.parse(requests.at(-1).messages.filter((m:any)=>m.role==='tool').at(-1).content);
  const requests:any[]=connection(
   [['observe',{offset:0}]],
   [['structured_input',{id:'@配置',items:[{title:'甲',count:2}],then:['@核对']}]],
   ()=>{ref=last().configurationRef;expect(ref).toMatch(/^cfg-/);return [['structured_input',{id:'@配置',ref,overrides:[{index:0,changes:{count:3}}],then:['@核对']}]];},
   ()=>{version='two';return [['observe',{offset:0}]];},
   ()=>[['structured_input',{id:'@配置',ref}]],
   '完成核对',
  );
  await turn();
  expect(filled).toEqual(['[{"title":"甲","count":2}]','[{"title":"甲","count":3}]']);
  expect(read).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(requests.at(-1).messages)).toContain('配置引用已过期');
 }finally{off();}
});

it('组合拒绝未标记动作和持久化写入，前项失败即停',async()=>{
 const save=vi.fn(), after=vi.fn();
 const off=registerOperationSurface(()=>({title:'演示',path:'/form',revision:'one',actions:[
  {key:'bad',label:'校验',readOnly:true,composable:true,run:()=>false},
  {key:'after',label:'后项',readOnly:true,composable:true,run:after},
  {key:'save',label:'保存',composable:true,run:save},
 ]}));
 try{
  const requests=connection([['observe',{offset:0}]],[['local_operations',{ids:['@校验','@后项']}]],[['observe',{offset:0}]],[['local_operations',{ids:['@保存']}]],'完成核对');
  await turn();expect(after).not.toHaveBeenCalled();expect(save).not.toHaveBeenCalled();
  expect(JSON.stringify(requests.at(-1).messages)).toContain('第1项');
 }finally{off();}
});

it('批量末项允许公共组件明确标记的只读查询',async()=>{
 const fill=vi.fn(),query=vi.fn();
 const off=registerOperationSurface(()=>({title:'演示',path:'/form',revision:'one',actions:[
  {key:'field',label:'条件',kind:'输入',readOnly:true,run:fill},
  {key:'query',label:'查询',readOnly:true,composable:true,run:query},
 ]}));
 try{connection([['observe',{offset:0}]],[['batch',{items:[{id:'@条件',value:'甲'},{id:'@查询',value:''}]}]],'完成核对');await turn();expect(fill).toHaveBeenCalledOnce();expect(query).toHaveBeenCalledOnce();}finally{off();}
});

it('历史只压缩模型副本中的旧配置和控件，保留用户、配对、失败和最新证据',()=>{
 const entries:any[]=[
  {type:'message',role:'user',content:'最新目标'},
  {type:'function_call_result',name:'observe',callId:'o',status:'completed',output:JSON.stringify({title:'演示',actions:[{id:'field',label:'配置',kind:'输入',structured:true,confirmation:false}]})},
  {type:'function_call',name:'structured_input',callId:'a',arguments:JSON.stringify({id:'@配置',items:[{title:'旧'}]})},
  {type:'function_call_result',name:'structured_input',callId:'a',status:'completed',output:JSON.stringify({configurationRef:'cfg-a',page:{title:'演示',actions:[{id:'new',label:'配置',kind:'输入',structured:true,confirmation:false}],feedback:'目录证据'}})},
  {type:'function_call',name:'structured_input',callId:'b',arguments:JSON.stringify({id:'@配置',items:[{title:'新'}]})},
  {type:'function_call_result',name:'structured_input',callId:'b',status:'completed',output:JSON.stringify({page:{actions:[{id:'new'}],feedback:'真实结果',messages:['未保存']}})},
 ];
 const before=JSON.stringify(entries),result=compactObservations(entries);
 expect(JSON.stringify(entries)).toBe(before);expect(result[0]).toEqual(entries[0]);
 expect(result.filter(v=>v.type==='function_call')).toEqual(entries.filter(v=>v.type==='function_call'));
 expect(JSON.stringify(result)).toContain('目录证据');expect(result.at(-1)).toEqual(entries.at(-1));
});

it('本地文字识别可用时读取汉字数字，不可用时明确失败，不下载依赖',async()=>{
 vi.stubGlobal('TextDetector',class{async detect(){return [{rawValue:'汉字 123.45'},{rawValue:'  '}];}});
 expect(await localText({} as HTMLCanvasElement)).toEqual(['汉字 123.45']);
 vi.stubGlobal('TextDetector',undefined);
 await expect(localText({} as HTMLCanvasElement)).rejects.toThrow('不支持本地文字识别');
});

it('原 act 的完整配置参数、失败和普通业务写入保留，摘要标记不能污染新配置',()=>{
 const actions=[{id:'field',label:'配置',kind:'输入',structured:true,confirmation:false}];
 const result=(callId:string,ok=true):any=>({type:'function_call_result',name:'act',callId,status:'completed',output:ok?JSON.stringify({page:{title:'演示',actions,feedback:'证据'}}):'填写失败'});
 const call=(callId:string,value:string):any=>({type:'function_call',name:'act',callId,arguments:JSON.stringify({id:'@配置',value})});
 const entries:any[]=[{type:'function_call_result',name:'observe',callId:'o',status:'completed',output:JSON.stringify({title:'演示',actions})},call('a','[{"count":1}]'),result('a'),call('b','[{"count":2}]'),result('b',false),call('c','[{"count":3}]'),result('c')];
 const compact=compactObservations(entries);
 expect(compact[1]).toEqual(entries[1]);
 expect(JSON.stringify(compact)).not.toContain('previousConfigurationOmitted');
 expect(compact[3]).toEqual(entries[3]);expect(compact[5]).toEqual(entries[5]);
 const writes=entries.map(v=>v.type==='function_call_result'&&v.output?.startsWith('{')?{...v,output:v.output.replaceAll('"confirmation":false','"confirmation":true')}:v);
 expect(compactObservations(writes).filter(v=>v.type==='function_call')).toEqual(writes.filter(v=>v.type==='function_call'));
});

it('只读引用在同对象同版本重验后可复用，切换对象后拒绝旧引用',async()=>{
 let boundary='one',revision=0;const fill=vi.fn(()=>{revision++;});
 const off=registerOperationSurface(()=>({title:'演示',path:'/form',revision:String(revision),actions:[{key:'field',label:'条件',kind:'输入',readOnly:true,referenceScope:boundary,run:fill}]}));
 try{
  let id='';
  const last=()=>JSON.parse(requests.at(-1).messages.filter((m:any)=>m.role==='tool').at(-1).content);
  const requests:any[]=connection(
   [['observe',{offset:0}]],
   ()=>{id=last().actions[0].id;expect(last().actions[0].reusable).toBe(true);expect(id).toContain('条件');return [['act',{id,value:'甲'}]];},
   [['observe',{offset:0}]],
   ()=>{expect(last().actions[0].id).toBe(id);return [['act',{id,value:'乙'}]];},
   ()=>{boundary='two';return [['observe',{offset:0}]];},
   ()=>{expect(last().actions[0].id).not.toBe(id);return [['act',{id,value:'丙'}]];},
   '完成核对',
  );
  await turn();expect(fill).toHaveBeenCalledTimes(2);
 }finally{off();}
});

it('无效结构化 JSON 在触发控件前拒绝，原生对象输入可继续且原引用不清空',async()=>{
 const fill=vi.fn();
 const off=registerOperationSurface(()=>({title:'演示',path:'/form',revision:'one',actions:[{key:'config',label:'配置',kind:'输入',readOnly:true,structured:true,run:fill}]}));
 try{
  const requests=connection([['observe',{offset:0}]],[['act',{id:'@配置',value:'{count:1}'}]],[['structured_input',{id:'@配置',items:[{count:1}]}]],'完成核对');
  await turn();expect(fill).toHaveBeenCalledTimes(1);expect(fill.mock.calls[0]?.[0]).toBe('[{"count":1}]');
  expect(JSON.stringify(requests.at(-1).messages)).toContain('尚未填写：需要有效 JSON');
 }finally{off();}
});

it('act 的原生对象输入复用配置校验和只读组合，普通输入与持久化组合拒绝',async()=>{
 const fill=vi.fn(),plain=vi.fn(),read=vi.fn(),save=vi.fn();
 const off=registerOperationSurface(()=>({title:'演示',path:'/form',revision:'one',actions:[
  {key:'config',label:'配置',kind:'输入',readOnly:true,structured:true,structuredScope:'one',run:fill},
  {key:'plain',label:'普通',kind:'输入',readOnly:true,run:plain},
  {key:'read',label:'核对',readOnly:true,composable:true,run:read},
  {key:'save',label:'保存',run:save},
 ]}));
 try{
  let reference='';
  const last=()=>JSON.parse(requests.at(-1).messages.filter((m:any)=>m.role==='tool').at(-1).content);
  const requests:any[]=connection([['observe',{offset:0}]],[['act',{id:'@配置',value:[{count:1}],then:['@核对']}]],
   ()=>{reference=last().configurationRef;expect(reference).toMatch(/^cfg-/);return [['act',{id:'@配置',value:reference}]];},
   [['act',{id:'@普通',value:{count:1}}]],[['act',{id:'@保存',value:'',then:['@核对']}]],'完成核对');
  await turn();expect(fill).toHaveBeenCalledTimes(2);expect(fill.mock.calls[0]?.[0]).toBe('[{"count":1}]');expect(read).toHaveBeenCalledOnce();expect(plain).not.toHaveBeenCalled();expect(save).not.toHaveBeenCalled();
 }finally{off();}
});

it('控制器的实际回读决定核验结果，界面变化和工作副本单独反馈', async () => {
  const {captureWriteEvidence}=await import('../../../agent-operation-policy');
  let revision=0;
  const off=registerOperationSurface(()=>({title:'工作台',path:'/form',revision:String(revision),summary:revision>=3?'已显示第二组':'第一组',actions:[
    {key:'run',label:'触发',readOnly:true,run:()=>{revision++;}},
    {key:'field',label:'草案',kind:'输入',structured:true,readOnly:true,run:()=>{revision++;}},
    {key:'show',label:'展示',readOnly:true,run:()=>{revision++;}},
    {key:'read',label:'取回',readOnly:true,run:()=>{captureWriteEvidence()?.('a',1);}},
  ]}));
  try {
    const requests=connection([['observe',{offset:0}]],[['act',{id:'@草案',value:[{name:'示例'}]}]],[['act',{id:'@触发',value:''}]],[['act',{id:'@展示',value:''}]],[['act',{id:'@取回',value:''}]],'已核对');
    await turn();
    const effects=requests.at(-1).messages.filter((m:any)=>m.role==='tool').map((m:any)=>JSON.parse(m.content).effect).filter(Boolean);
    expect(effects).toEqual(['working-copy','triggered','view','verified']);
  } finally { off(); }
});

it('普通只读失败能继续核对其它结果，不能当作成功或直接结束任务',async()=>{
 const next=vi.fn();
 const off=registerOperationSurface(()=>({title:'观察',path:'/form',revision:'a',actions:[
  {key:'bad',label:'检查',readOnly:true,run:()=>false},
  {key:'next',label:'读取',readOnly:true,run:next},
 ]}));
 try {
  const requests=connection([['observe',{offset:0}]],[['act',{id:'@检查',value:''}]],[['observe',{offset:0}]],[['act',{id:'@读取',value:''}]],'已复查');
  await turn();
  expect(next).toHaveBeenCalledOnce();
  expect(JSON.stringify(requests.at(-1).messages)).toContain('只读操作未完成');
 }finally{off();}
});
it('无效参数提供明确的外层写法，不发送用户参数，不执行错误调用',async()=>{
 const fill=vi.fn();
 const off=registerOperationSurface(()=>({title:'编辑',path:'/form',revision:'a',actions:[
  {key:'field',label:'设置项',kind:'输入',structured:true,readOnly:true,run:fill},
 ]}));
 try {
  const requests=connection([['observe',{offset:0}]],[['act',{invalid:'hidden-arg'}]],[['act',{id:'@设置项',value:[{valid:true}]}]],'完成');
  await turn();
  expect(fill).toHaveBeenCalledOnce();
  const replies=requests.at(-1).messages.filter((x:any)=>x.role==='tool').map((x:any)=>x.content).join(' ');
  expect(replies).toContain('"id":"@设置项"');
  expect(replies).not.toContain('hidden-arg');
 }finally{off();}
});

it('同轮并发等价失败在队列出队前拦截，仍允许不同目标',async()=>{
 const run=vi.fn();
 const off=registerOperationSurface(()=>({title:'演示',path:'/form',revision:'a',actions:[
  {key:'field',label:'设置',kind:'输入',structured:true,readOnly:true,run},
 ]}));
 try{
  const calls=connection([['observe',{offset:0}]],
    [...Array.from({length:8},()=>['structured_input',{wrong:true}] as [string,object]),['act',{id:'@设置',value:[{a:2}]}]],'完成');
  await turn();
  const errors=calls.at(-1).messages.filter((x:any)=>x.role==='tool'&&x.content.includes('branch_paused'));
  expect(errors).toHaveLength(5);
  expect(run).toHaveBeenCalledOnce();
 }finally{off();}
});

it('重复详情按调用编号缩减，不跨最新用户指令，不丢失工作引用或分页证据',()=>{
 const detail={detail:{id:'c1',label:'示例',format:'约束'.repeat(120)}};
 const result=(callId:string,data:unknown)=>({type:'function_call_result',name:'observe',callId,status:'completed',output:JSON.stringify(data)});
 const page={actions:[],work:{references:[{ref:'cfg-sample'}]},list:{page:2,total:null}};
 const input:any[]=[result('a',detail),{type:'message',role:'user',content:'继续'},result('b',detail),result('c',page),result('d',detail),result('e',{actions:[]})];
 const compact=compactObservations(input);
 expect(compact[0]).toEqual(input[0]);
 expect(JSON.stringify(compact[2])).toContain('sameAsCall');
 expect(compact[4]).toEqual(input[4]);
 expect(JSON.stringify(compact[3])).toContain('cfg-sample');
 expect(JSON.stringify(compact[3])).toContain('total');
});
