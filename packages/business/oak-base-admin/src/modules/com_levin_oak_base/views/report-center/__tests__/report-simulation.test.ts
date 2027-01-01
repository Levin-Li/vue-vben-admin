// @vitest-environment node
import {it,expect} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {simulationPlan,simulationStages} from '../report-simulation';
import {reportSourceLabel,externalLabel} from '../report-source-label';

it('只模拟引用列并用参数执行关联、筛选和汇总后过滤',async()=>{
  const db=new PGlite();
  try{
    const sources=['users','orgs'].map(id=>({id,title:id,moduleName:'基础模块',description:'业务对象',fields:[{id:'name',title:'名称',type:'STRING' as const},{id:'unused',title:'其他列',type:'INTEGER' as const}]}));
    expect(reportSourceLabel(sources[0])).toBe('基础模块 / 业务对象');
    expect(reportSourceLabel({...sources[0]!,modelKey:'demo'})).toBe('基础模块 / 业务对象（动态模型）');
    expect(externalLabel({name:'orders',description:'销售订单'})).toBe('销售订单（orders）');
    const plan=simulationPlan({id:'ds',root:'users',fields:[{name:'name',fieldId:'total',source:'users',aggregation:'COUNT'}],filters:[],relations:['related'],whereExpression:{op:'CONTAINS',args:[{op:'FIELD',name:'users:name'},{op:'TEXT',value:'示例'}]},havingExpression:{op:'GE',args:[{op:'FIELD',name:'total'},{op:'NUMBER',value:'1'}]}},{sources,relations:[{id:'related',leftSource:'users',leftField:'name',rightSource:'orgs',rightField:'name',multipliesLeft:false}]},[]);
    expect(plan.sql).not.toMatch(/unused|users|orgs|c1/);
    expect((await db.query(plan.sql,plan.args)).rows).toEqual([{out0:5}]);
    const stages=simulationStages({id:'d',root:'users',relations:[],filters:[],limit:1,
      fields:[{source:'users',name:'unused',fieldId:'n',aggregation:'NONE',sort:'ASC'},{source:'users',name:'unused',fieldId:'sum',aggregation:'SUM'}],
      whereExpression:{op:'GE',args:[{op:'FIELD',name:'users:unused'},{op:'NUMBER',value:'2'}]},
      havingExpression:{op:'GE',args:[{op:'FIELD',name:'sum'},{op:'NUMBER',value:'3'}]}});
    const counts=[];
    for(const stage of stages){
      const query=simulationPlan(stage.dataset,{sources,relations:[]},[]);
      counts.push((await db.query(query.sql,query.args)).rows.length);
    }
    expect(counts).toEqual([5,4,3,1]);
    await expect(db.query('SELECT FROM WHERE')).rejects.toMatchObject({code:'42601'});
  }finally{await db.close()}
},30000);

it('日期时间按纯日期比较时包含结束日内的时刻',async()=>{
  const db=new PGlite();
  try{
    const catalog={sources:[{id:'s',title:'销售',fields:[{id:'at',title:'创建时间',type:'DATETIME' as const}]}],relations:[]};
    const day=String((await db.query<{d:string}>("select (current_date-1)::text d")).rows[0]!.d);
    const date={op:'DATE',value:day};
    const plan=simulationPlan({id:'d',root:'s',fields:[{name:'at',source:'s',aggregation:'NONE'}],filters:[],relations:[],
      whereExpression:{op:'BETWEEN',args:[{op:'FIELD',name:'s:at'},date,date]}},catalog,[]);
    expect((await db.query(plan.sql,plan.args)).rows).toHaveLength(1);
  } finally {await db.close()}
});
