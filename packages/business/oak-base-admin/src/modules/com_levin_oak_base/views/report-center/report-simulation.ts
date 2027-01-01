import {calendarPredicate} from './report-query-expression';
import {simulatedExpression} from './report-activation';
import type {ReportDataset,ReportFormula,ReportSourceCatalog} from '../../api/report-definition-management-service';
import type {ExpressionVariable} from './report-query-expression';

import {readConditionTree,type ConditionNode,type ConditionRow} from './report-condition-tree';

// 只从本次用到的目录项生成编号，不拼接物理名称或用户文本。
export function simulationPlan(inputDataset:ReportDataset,catalog:ReportSourceCatalog,variables:ExpressionVariable[]){
  const active=(node?:ReportFormula)=>node?simulatedExpression(node,variables):undefined;
  const d:ReportDataset={...inputDataset,whereExpression:active(inputDataset.whereExpression),havingExpression:active(inputDataset.havingExpression),
    fields:inputDataset.fields.map(field=>({...field,formula:active(field.formula)}))};
  const args:unknown[]=[];
  const param=(v:unknown)=>{args.push(v);return '$'+args.length};
  const tables=new Map<string,Map<string,string>>();
  const aliases=new Map<string,string>();
  const roles=new Map<string,string>();
  function table(id:string,role?:string){
    if(!tables.has(id))tables.set(id,new Map());
    const alias='t'+aliases.size;
    if(role)roles.set(role,id);
    aliases.set(role?'via:'+role:id,alias);
    return 'sample'+[...tables.keys()].indexOf(id)+' '+alias;
  }
  // 在引用字段时才创建模拟列，未选中的字段不会进入模拟库。
  function column(owner:string,name:string){
    const id=owner.startsWith('via:')?roles.get(owner.slice(4)):owner;
    const meta=(catalog.conditionSources??catalog.sources).find(s=>s.id===id)?.fields.find(f=>f.id===name);
    const cols=id&&tables.get(id);
    const alias=aliases.get(owner)??[...roles].filter(([,v])=>v===id).map(([k])=>aliases.get('via:'+k))[0];
    if(!cols||!meta||!alias)throw Error('请检查字段和关联对象是否有效');
    if(!cols.has(name)){
      const sample:Record<string,string>={INTEGER:'i',DECIMAL:'i::numeric',BOOLEAN:'i%2=1',DATE:'current_date-i',DATETIME:"localtimestamp-i*interval '1 day'"};
      const choices=meta.choices?.map(c=>c.value);
      cols.set(name,choices?.length?'('+param(choices)+'::text[])[1+(i-1)%'+choices.length+']':sample[meta.type]??"('示例'||i)");
    }
    return alias+'.c'+[...cols.keys()].indexOf(name);
  }
  const outputs=new Map<string,string>();
  const binary:Record<string,string>={EQ:'=',NE:'<>',GT:'>',GE:'>=',LT:'<',LE:'<=',ADD:'+',SUB:'-',MUL:'*',DIV:'/',IN:'IN',ONE_OF:'IN',NOT_IN:'NOT IN'};
  // 操作符、函数和类型只允许设计器支持的集合。变量使用虚构值。
  function render(n:ReportFormula,owner=d.root,base='',having=false):string{
    const op=n.op,key=n.name??'';
    if(op==='FIELD'){
      if(having){const expr=outputs.get(key);if(!expr)throw Error('汇总后过滤条件引用了无效输出字段');return expr}
      const last=key.lastIndexOf(':');
      return column(last<0?owner:key.slice(0,last),key.slice(last+1));
    }
    if(op==='BASE')return column(owner,base);
    if(op==='NULL')return 'NULL';
    if(op==='ENV'||op==='PARAM'){
      const v=variables.find(v=>v.id===key&&!!v.page===(op==='PARAM'));
      if(!v)throw Error('请检查变量 '+key);
      if(v.type.startsWith('LIST:'))return "('示例1','示例2')";
      return ({NUMBER:'1',DECIMAL:'1',DATE:'current_date',DATETIME:'localtimestamp',BOOLEAN:'true'} as Record<string,string>)[v.type.replace('_RANGE','')]??"'示例1'";
    }
    const type=new Map([['DATE','date'],['DATETIME','timestamp'],['TEXT','text'],['NUMBER','numeric'],['BOOLEAN','boolean']]).get(op);
    if(type)return param(n.value)+'::'+type;
    const child=(x:ReportFormula)=>render(x,owner,base,having);
    const days=calendarPredicate(n,child,arg=>{
      if(arg.op==='PARAM')return variables.find(v=>v.page&&v.id===arg.name)?.type.replace(/_RANGE$/,'');
      const output=having?d.fields.find(f=>f.fieldId===arg.name):undefined;
      if(output?.formulaType)return output.formulaType;
      const key=arg.op==='BASE'?base:arg.name??'';
      const i=key.lastIndexOf(':');
      const source=output?.source??(i<0?owner:key.slice(0,i));
      const id=source.startsWith('via:')?roles.get(source.slice(4)):source;
      return (catalog.conditionSources??catalog.sources).find(s=>s.id===id)?.fields.find(f=>f.id===(output?.name??key.slice(i+1)))?.type;
    });
    if(days)return days;
    const a=(n.args??[]).map(child);
    const [x,y,z]=a;
    if(op==='AND'||op==='OR')return '('+a.join(' '+op+' ')+')';
    if(op==='NOT')return 'NOT ('+x+')';
    if(op==='LIST')return '('+a.join(',')+')';
    if(Object.hasOwn(binary,op))return '('+x+' '+binary[op]+' '+y+')';
    if(op==='IS_NULL'||op==='NOT_NULL')return x+(op==='IS_NULL'?' IS NULL':' IS NOT NULL');
    if(op==='BETWEEN'||op==='NOT_BETWEEN')return '('+x+(op==='BETWEEN'?' BETWEEN ':' NOT BETWEEN ')+y+' AND '+z+')';
    if(op==='CONTAINS')return 'strpos('+x+','+y+')>0';
    if(op==='PREFIX'||op==='SUFFIX')return (op==='PREFIX'?'left':'right')+'('+x+',length('+y+'))='+y;
    if(op==='CASE')return 'CASE '+a.slice(0,-1).map((s,i)=>i%2?' THEN '+s:' WHEN '+s).join('')+' ELSE '+a.at(-1)+' END';
    if(op==='UNIQUE')return 'COUNT(DISTINCT '+x+')';
    if(op==='CURRENT_DATE'||op==='CURRENT_TIMESTAMP')return op;
    if(['YEAR','MONTH','DAY','HOUR','MINUTE','SECOND'].includes(op))return 'extract('+op+' from '+x+')';
    if(op==='DAYS')return '('+x+'::date-'+y+'::date)';
    if(op==='ROUND')return 'round('+x+'::numeric,'+y+'::integer)';
    if(op==='SUBSTR')return 'substr('+x+','+y+'::integer,'+z+'::integer)';
    if(op==='MEDIAN'||op==='PERCENTILE')return 'percentile_cont('+(y??'0.5')+') within group(order by '+x+')';
    if(op==='WEIGHTED_AVG')return 'sum('+x+'*'+y+')/nullif(sum('+y+'),0)';
    if(['COUNT','AVG','SUM','MIN','MAX','LENGTH','TRIM','UPPER','LOWER','CONCAT','ABS','COALESCE','NULLIF','STDDEV_POP','VAR_POP'].includes(op))return op+'('+a.join(',')+')';
    throw Error('模拟暂不支持该表达式');
  }
  // 不静默忽略旧规则，以免误判查询结果。
  if(!d.fields.length)throw Error('请先选择输出字段');
  if(d.aggregationMode==='FACT_DISTINCT')throw Error('旧版条件或去重汇总请使用保存后预览');
  const lines=['FROM '+table(d.root)];
  for(const id of d.relations){
    const e=catalog.relations.find(e=>e.id===id),rule=d.joinRules?.[id];
    if(!e||rule&&rule.mode!=='JOIN'||rule?.conditions?.length)throw Error('请检查关联方式和条件');
    const target=table(e.rightSource,id);
    const condition=active(rule?.expression);
    if(rule?.expression&&!condition)throw Error('关联条件不能全部失效');
    const on=condition?render(condition):column(e.leftSource,e.leftField)+' = '+column('via:'+id,e.rightField);
    lines.push((d.leftRelations?.includes(id)?'LEFT JOIN ':'JOIN ')+target+' ON '+on);
  }
  const groups:number[]=[];
  const select=d.fields.map((f,i)=>{
    if(f.branches||f.coalesce||f.reduce||f.analysis||f.grainParameter)throw Error('该字段使用了旧版计算，请保存后预览');
    const owner=f.via?'via:'+f.via:f.source;
    let expr=f.formula?render(f.formula,owner,f.name):column(owner,f.name);
    if(f.grain&&['DAY','MONTH','WEEK','YEAR','QUARTER'].includes(f.grain))expr="date_trunc('"+f.grain+"',"+expr+")";
    if(f.aggregation==='NONE')groups.push(i+1);
    else if(f.aggregation==='UNIQUE')expr='COUNT(DISTINCT '+expr+')';
    else if(['COUNT','AVG','SUM','MIN','MAX'].includes(f.aggregation))expr=f.aggregation+'('+expr+')';
    if(f.fieldId)outputs.set(f.fieldId,expr);
    return expr+' AS out'+i;
  });
  // 旧版条件沿用原分组和取反标记，参数以相应类型的虚构值代替。
  function legacy<T extends ConditionRow>(items:T[],any:boolean,leaf:(item:T)=>string){
    function visit(node:ConditionNode<T>):string{
      const body=node.kind==='condition'?leaf(node.row):node.children.map(visit).join(' '+node.logic+' ');
      return (node.not?'NOT ':'')+'('+body+')';
    }
    return items.length?visit(readConditionTree(items,any)):'';
  }
  function literal(value:string|undefined,type?:string):ReportFormula{
    const op=['INTEGER','DECIMAL'].includes(type??'')?'NUMBER':type&&['DATE','DATETIME','BOOLEAN'].includes(type)?type:'TEXT';
    return {op,value:value??({DATE:'2026-01-01',DATETIME:'2026-01-01T00:00',BOOLEAN:'true',NUMBER:'1',TEXT:'示例1'} as Record<string,string>)[op]};
  }
  const where=legacy(d.filters,d.filterMatch==='ANY',f=>{
    if(f.period)throw Error('相对时间条件请使用保存后预览');
    const type=(catalog.conditionSources??catalog.sources).find(s=>s.id===f.source)?.fields.find(c=>c.id===f.name)?.type;
    let rhs:ReportFormula=f.compareField?{op:'FIELD',name:f.compareField}:literal(f.literal,type);
    if(['ONE_OF','IN','NOT_IN'].includes(f.operator))rhs={op:'LIST',args:(f.literals??[f.literal]).map(v=>literal(v,type))};
    const left={op:'FIELD',name:f.name};
    return render({op:f.operator,args:['IS_NULL','NOT_NULL'].includes(f.operator)?[left]:[left,rhs]},f.source);
  });
  const filters=[where,d.whereExpression?.args?.length?render(d.whereExpression):''].filter(Boolean);
  if(filters.length)lines.push('WHERE '+filters.join(' AND '));
  if(groups.length&&groups.length<select.length)lines.push('GROUP BY '+groups.join(','));
  const having=legacy(d.having??[],d.havingMatch==='ANY',f=>{
    const field=d.fields.find(c=>c.fieldId===f.fieldId);
    const left={op:'FIELD',name:f.fieldId};
    const type=field?.formulaType??(field?.aggregation==='NONE'?catalog.sources.find(s=>s.id===field.source)?.fields.find(c=>c.id===field.name)?.type:'DECIMAL');
    return render({op:f.operator,args:f.literal==null?[left]:[left,literal(f.literal,type)]},d.root,'',true);
  });
  const after=[having,d.havingExpression?.args?.length?render(d.havingExpression,d.root,'',true):''].filter(Boolean);
  if(after.length)lines.push('HAVING '+after.join(' AND '));
  const order=d.fields.flatMap((f,i)=>f.sort?[{priority:f.sortPriority??65,sql:(i+1)+(f.sort==='DESC'?' DESC':' ASC')+(f.nulls==='FIRST'?' NULLS FIRST':' NULLS LAST')}]:[]).sort((a,b)=>a.priority-b.priority);
  if(order.length)lines.push('ORDER BY '+order.map(v=>v.sql).join(','));
  lines.push('LIMIT '+Math.min(10,Math.max(1,Math.trunc(d.limit??10))));
  // 临时输入只存在于这一条查询中。
  const inputs=[...tables.values()].map((cols,i)=>'sample'+i+' AS (SELECT '+([...cols.values()].map((s,j)=>s+' AS c'+j).join(', ')||'1')+' FROM generate_series(1,5) i)');
  return {sql:['WITH '+inputs.join(',\n'),'SELECT '+select.join(',\n       '),...lines].join('\n'),args};
}

// 只投影虚构数据的本地试算阶段。永远不修改设计或放宽真实查询约束。
export function simulationStages(dataset: ReportDataset) {
  const stages: { title: string; dataset: ReportDataset }[] = [];
  const hasRows = dataset.filters.length || dataset.whereExpression?.args?.length;
  const hasGroups = dataset.having?.length || dataset.havingExpression?.args?.length;
  const beforeLimit = { ...dataset, limit: undefined };
  const beforeHaving = { ...beforeLimit, having: [], havingExpression: undefined };
  if (hasRows) stages.push({title:'行筛选前的统计',dataset:{...beforeHaving,filters:[],whereExpression:undefined}});
  if (hasGroups) stages.push({title:'汇总后过滤前',dataset:beforeHaving});
  if (dataset.limit) stages.push({title:'限榜前',dataset:beforeLimit});
  stages.push({title:'最终结果',dataset});
  return stages;
}
