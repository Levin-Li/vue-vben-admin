import { dateKey } from './report-date-comparison';
import { compare } from './report-formats';
import type { ReportDataset, ReportFormula, ReportParameter, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { conditionGroup, conditionLeaf, readConditionTree, writeConditionTree, type ConditionNode, type ConditionRow } from './report-condition-tree';

export interface ExpressionField { key: string; title: string; type: string; code?: string; hidden?:boolean; choices?: Array<{label:string;value:string}> }
export interface ExpressionVariable { id: string; title: string; type: string; local?: boolean; page?: boolean }
export interface ExpressionCondition extends ConditionRow { condition: ReportFormula }
export const expressionOperators: Record<string, string> = {
  EQ:'等于',NE:'不等于',GT:'大于',GE:'大于等于',LT:'小于',LE:'小于等于',
  CONTAINS:'包含',PREFIX:'以此开头',SUFFIX:'以此结尾',ONE_OF:'在集合内',NOT_IN:'不在集合内',IN:'在集合内',
  BETWEEN:'介于…之间',NOT_BETWEEN:'不介于…之间',IS_NULL:'为空',NOT_NULL:'不为空',
};
export const expressionFunctions: Record<string,string> = {
  SUM:'求和',AVG:'平均值',COUNT:'计数',UNIQUE:'去重计数',MIN:'最小值',MAX:'最大值',
  ADD:'加',SUB:'减',MUL:'乘',DIV:'除',ABS:'绝对值',ROUND:'四舍五入',CONCAT:'拼接',SUBSTR:'截取',
  YEAR:'年份',MONTH:'月份',DAY:'日期中的日',HOUR:'小时',MINUTE:'分钟',SECOND:'秒',CURRENT_DATE:'当前日期',CURRENT_TIMESTAMP:'当前时间',
  LENGTH:'长度',TRIM:'去除两端空格',UPPER:'转大写',LOWER:'转小写',DAYS:'日期差',NULLIF:'相等时返回空',COALESCE:'首个非空值',MEDIAN:'中位数',PERCENTILE:'连续分位数',
  VAR_POP:'总体方差',STDDEV_POP:'总体标准差',WEIGHTED_AVG:'加权平均',
};
export const scalarFunctions = ['SUM','AVG','COUNT','UNIQUE','MIN','MAX'];
export const allAggregateFunctions = [...scalarFunctions,'MEDIAN','PERCENTILE','VAR_POP','STDDEV_POP','WEIGHTED_AVG'];
const canonical = (type:string) => ['NUMBER','INTEGER','DECIMAL'].includes(type) ? 'DECIMAL' : ['TEXT','ENUM','TIME_GRAIN'].includes(type) ? 'STRING' : type;
const environmentTypes:Record<string,string>={
  CURRENT_USER_ID:'STRING',CURRENT_TENANT_ID:'STRING',CURRENT_ORG_ID:'ORGANIZATION',AUTHORIZED_ORG_IDS:'LIST:ORGANIZATION',
  AUTHORIZED_USER_IDS:'LIST:STRING',CURRENT_CONFIDENTIAL_LEVEL:'DECIMAL',CURRENT_USER_NAME:'STRING',CURRENT_USER_LOGIN_NAME:'STRING',
  CURRENT_USER_NICKNAME:'STRING',CURRENT_USER_EMAIL:'STRING',CURRENT_USER_TELEPHONE:'STRING',CURRENT_ORG_NAME:'STRING',
};

/** 预览短名称与执行结构分离，分支默认只展示名称。 */
export function expressionTitle(node:ReportFormula,fields:ExpressionField[],variables:ExpressionVariable[]=[]):string {
  const args=node.args??[];
  if(node.op==='FIELD')return fields.find(field=>field.key===node.name)?.title??node.name??'请选择字段';
  if(node.op==='BASE')return '原字段值';
  if(node.op==='CASE')return node.name||'分支值';
  if(node.op==='ENV'||node.op==='PARAM'){const title=variables.find(variable=>variable.id===node.name&&!!variable.page===(node.op==='PARAM'))?.title??node.name??'请选择变量';return title+(node.op==='PARAM'&&node.value?.endsWith(':START')?' · 开始':node.op==='PARAM'&&node.value?.endsWith(':END')?' · 结束':'');}
  if(node.op==='NULL')return '空值';
  if(node.op==='TEXT')return `“${node.value??''}”`;
  if(['NUMBER','DATE','DATETIME','BOOLEAN'].includes(node.op))return node.value??'未填写';
  if(node.op==='LIST')return args.map(arg=>expressionTitle(arg,fields,variables)).join('、');
  if(node.op==='AND'||node.op==='OR')return args.map(arg=>expressionTitle(arg,fields,variables)).join(node.op==='AND'?' 并且 ':' 或 ');
  if(node.op==='NOT')return `取反（${args[0]?expressionTitle(args[0],fields,variables):'条件'}）`;
  if((node.op==='BETWEEN'||node.op==='NOT_BETWEEN')&&args.length===3){
    const [field,start,end]=args.map(arg=>expressionTitle(arg,fields,variables));
    return field+(node.op==='BETWEEN'?' 介于 ':' 不介于 ')+(start||'起始值')+' 和 '+(end||'结束值')+' 之间';
  }
  if(expressionOperators[node.op])return [args[0]?expressionTitle(args[0],fields,variables):'字段',expressionOperators[node.op],...args.slice(1).map(arg=>expressionTitle(arg,fields,variables))].join(' ');
  return `${expressionFunctions[node.op]??node.op}（${args.map(arg=>expressionTitle(arg,fields,variables)).join('，')}）`;
}

/** 查询预览和本地 PostgreSQL 模拟共用同一套按日边界。只接收已渲染的受控表达式。 */
export function calendarPredicate(
  node:ReportFormula, render:(value:ReportFormula)=>string, fieldType:(value:ReportFormula)=>string|undefined,
){
  const [left,start,end]=node.args??[];
  if(!left||!start||!['EQ','NE','LT','LE','GT','GE','BETWEEN','NOT_BETWEEN'].includes(node.op))return;
  function type(arg:ReportFormula):string|undefined{
    if(arg.op==='CURRENT_DATE')return 'DATE';
    if(arg.op==='CURRENT_TIMESTAMP')return 'DATETIME';
    if(arg.op==='PARAM')return arg.value?.split(':')[0]?.replace(/_RANGE$/,'')??fieldType(arg);
    if(arg.op==='FIELD'||arg.op==='BASE')return fieldType(arg);
    if(['COALESCE','NULLIF','CASE'].includes(arg.op)){
      const result=arg.args?.find((item,index)=>item.op!=='NULL'&&(arg.op!=='CASE'||index%2===1||index===arg.args!.length-1));
      if(result)return type(result);
    }
    return arg.op;
  }
  if(type(left)!=='DATETIME')return;
  const range=node.op.endsWith('BETWEEN');
  if(range?(!end||type(end)!=='DATE'):type(start)!=='DATE')return;
  const x=render(left), y=render(start);
  const upper="(cast("+(range?render(end!):y)+" as date) + interval '1 day')";
  if(node.op==='LT'||node.op==='GE')return '('+x+(node.op==='LT'?' < ':' >= ')+y+')';
  if(node.op==='GT'||node.op==='LE')return '('+x+(node.op==='GT'?' >= ':' < ')+upper+')';
  const negated=node.op==='NE'||node.op==='NOT_BETWEEN';
  return (negated?'NOT ':'')+'('+x+' >= '+y+' AND '+x+' < '+upper+')';
}

/** 悬停语句只作可读预览，字段来自目录，变量保持引用不固化查看者身份。 */
export function expressionPreview(node:ReportFormula,fields:ExpressionField[],depth=0):string {
  const args=node.args??[];
  const render=(child:ReportFormula)=>expressionPreview(child,fields,depth+1);
  if(node.op==='FIELD')return fields.find(field=>field.key===node.name)?.code??node.name??'?';
  if(node.op==='BASE')return '原值';
  if(node.op==='NULL')return 'NULL';
  if(node.op==='ENV'||node.op==='PARAM')return `:${node.name??'变量'}${node.op==='PARAM'&&node.value?.endsWith(':START')?'_start':node.op==='PARAM'&&node.value?.endsWith(':END')?'_end':''}`;
  if(['TEXT','DATE','DATETIME'].includes(node.op))return `'${(node.value??'').replaceAll("'","''")}'`;
  if(node.op==='NUMBER'||node.op==='BOOLEAN')return node.value??'?';
  if(node.op==='CASE') {
    const lines=['CASE'];
    for(let index=0;index<args.length-1;index+=2)lines.push(`  WHEN ${render(args[index]!)} THEN ${render(args[index+1]!)}`);
    lines.push(`  ELSE ${args.length?render(args.at(-1)!):'NULL'}`,'END');return lines.join('\n');
  }
  if(node.op==='AND'||node.op==='OR')return `(${args.map(render).join(` ${node.op} `)})`;
  if(node.op==='NOT')return `NOT (${args[0]?render(args[0]):'?'})`;
  if(node.op==='LIST')return args.map(render).join(', ');
  if(node.op==='IS_NULL'||node.op==='NOT_NULL')return `${args[0]?render(args[0]):'?'} IS ${node.op==='NOT_NULL'?'NOT ':''}NULL`;
  const days=calendarPredicate(node,render,arg=>fields.find(f=>f.key===arg.name)?.type);
  if(days)return days;
  if(node.op==='BETWEEN'||node.op==='NOT_BETWEEN')return `${render(args[0]!)} ${node.op==='NOT_BETWEEN'?'NOT ':''}BETWEEN ${render(args[1]!)} AND ${render(args[2]!)}`;
  const comparison:Record<string,string>={EQ:'=',NE:'<>',GT:'>',GE:'>=',LT:'<',LE:'<=',IN:'IN',ONE_OF:'IN',NOT_IN:'NOT IN'};
  if(comparison[node.op])return `${args[0]?render(args[0]):'?'} ${comparison[node.op]} ${['IN','ONE_OF','NOT_IN'].includes(node.op)?`(${args[1]?render(args[1]):'?'})`:args[1]?render(args[1]):'?'}`;
  if(['CONTAINS','PREFIX','SUFFIX'].includes(node.op))return `${render(args[0]!)} LIKE ${node.op==='PREFIX'?`CONCAT(${render(args[1]!)}, '%')`:node.op==='SUFFIX'?`CONCAT('%', ${render(args[1]!)})`:`CONCAT('%', CONCAT(${render(args[1]!)}, '%'))`}`;
  if(node.op==='UNIQUE')return `COUNT(DISTINCT ${render(args[0]!)})`;
  const binary:Record<string,string>={ADD:'+',SUB:'-',MUL:'*',DIV:'/'};
  if(binary[node.op])return `(${render(args[0]!)} ${binary[node.op]} ${render(args[1]!)})`;
  return `${node.op}(${args.map(render).join(', ')})`;
}

// 固定值在提交前给出反馈。日期时间使用本地日历顺序，不经浏览器时区转换。
function validateBounds(start:ReportFormula,end:ReportFormula){
  if([start,end].some(v=>v.op==='NULL'||(v.op==='TEXT'&&!v.value)))throw Error('请填写范围开始和结束');
  const a=start.value??'',b=end.value??'';
  let reversed=false;
  if(start.op==='NUMBER'&&end.op==='NUMBER'){
    reversed=compare(a,b,'NUMBER')>0;
  }else if(start.op==='TEXT'&&end.op==='TEXT')reversed=a>b;
  else if([start,end].every(v=>['DATE','DATETIME'].includes(v.op))){
    reversed=dateKey(a)>dateKey(b,true);
  }
  if(reversed)throw Error('范围开始不能大于结束');
}

/** 前端检查与后端值树保持同一类型/聚合语义，不执行用户文本。 */
export function queryExpressionInfo(root:ReportFormula,fields:ExpressionField[],variables:ExpressionVariable[]=[],base='DECIMAL',allowHints=false) {
  let count=0;
  type Info={type:string;row:boolean;aggregate:boolean;label:string};
  const compatible=(a:string,b:string):string=>{
    if(a==='NULL')return b;if(b==='NULL')return a;if(a===b)return a;
    if([a,b].every(type=>['ORGANIZATION','STRING'].includes(type)))return 'STRING';
    throw new Error('表达式值类型不一致');
  };
  function visit(node:ReportFormula,depth=0):Info {
    if(depth>32||++count>512)throw new Error('表达式最多支持 32 层、512 项');
    const args=node.args??[];
    const simple=(type:string,row=false):Info=>({type:canonical(type),row,aggregate:false,label:expressionTitle(node,fields,variables)});
    if(node.op==='FIELD'){
      const field=fields.find(field=>field.key===node.name);if(!field)throw new Error('请选择有效字段');return simple(field.type,true);
    }
    if(node.op==='BASE')return simple(base,true);
    if(node.op==='NULL')return simple('NULL');
    if(node.op==='NUMBER') {if(!/^[+-]?\d+(\.\d+)?$/.test(node.value??''))throw new Error('请输入有效数字');return simple('DECIMAL');}
    if(node.op==='TEXT')return simple('STRING');
    if(node.op==='DATE'||node.op==='DATETIME'){if(!node.value||((node.op==='DATE')!==(node.value.length===10)))throw new Error('请选择日期或时间');dateKey(node.value);return simple(node.op);}
    if(node.op==='BOOLEAN'){if(!['true','false'].includes(node.value??''))throw new Error('请选择是或否');return simple('BOOLEAN');}
    if(node.op==='ENV'||node.op==='PARAM') {
      const variable=variables.find(variable=>variable.id===node.name&&!!variable.page===(node.op==='PARAM'));
      const type=variable?.type??(node.op==='ENV'?environmentTypes[node.name??'']:allowHints?node.value?.split(':')[0]:undefined);
      if(!type)throw new Error('请选择有效变量');
      if(type.endsWith('_RANGE')){if(!node.value?.endsWith(':START')&&!node.value?.endsWith(':END'))throw new Error('请选择范围开始或结束');return simple(type.replace(/_RANGE$/,''));}
      return simple(type);
    }
    if(node.op==='CURRENT_DATE'||node.op==='CURRENT_TIMESTAMP'){if(args.length)throw new Error('此函数不需要参数');return simple(node.op==='CURRENT_DATE'?'DATE':'DATETIME');}
    const children=args.map(arg=>visit(arg,depth+1));
    const first=children[0];
    const combined=(type:string):Info=>({type,row:children.some(child=>child.row),aggregate:children.some(child=>child.aggregate),label:expressionTitle(node,fields,variables)});
    if(['YEAR','MONTH','DAY','HOUR','MINUTE','SECOND'].includes(node.op)){if(children.length!==1||!['DATE','DATETIME'].includes(first?.type??'')||['HOUR','MINUTE','SECOND'].includes(node.op)&&first?.type!=='DATETIME')throw new Error('请选择日期或日期时间参数');return combined('DECIMAL');}
    if(['LENGTH','TRIM','UPPER','LOWER'].includes(node.op)){if(children.length!==1||first?.type!=='STRING')throw new Error('请选择文本参数');return combined(node.op==='LENGTH'?'DECIMAL':'STRING');}
    if(node.op==='LIST') {if(!children.length||children.length>100)throw new Error('请填写集合值');return combined('LIST:'+children.reduce((type,child)=>compatible(type,child.type),'NULL'));}
    if(node.op==='CASE') {
      if(args.length<3||args.length%2!==1)throw new Error('分支至少需要一个条件、返回值及否则值');
      let type='NULL';for(let index=0;index<children.length-1;index+=2){if(children[index]!.type!=='BOOLEAN')throw new Error('分支条件无效');type=compatible(type,children[index+1]!.type);}
      type=compatible(type,children.at(-1)!.type);if(type==='NULL')throw new Error('分支至少要有一个有类型的返回值');return combined(type);
    }
    if(node.op==='AND'||node.op==='OR'){if(!children.length||children.some(child=>child.type!=='BOOLEAN'))throw new Error('条件组不能为空');return combined('BOOLEAN');}
    if(node.op==='NOT'){if(children.length!==1||first?.type!=='BOOLEAN')throw new Error('取反对象必须为条件');return combined('BOOLEAN');}
    if(expressionOperators[node.op]) {
      const size=['IS_NULL','NOT_NULL'].includes(node.op)?1:['BETWEEN','NOT_BETWEEN'].includes(node.op)?3:2;
      if(children.length!==size)throw new Error('比较条件缺少取值');
      const ordered=['EQ','NE','GT','GE','LT','LE','BETWEEN','NOT_BETWEEN'].includes(node.op);
      for(const child of children.slice(1)){
        if(ordered && first!.type==='DATETIME' && child.type==='DATE')continue;
        compatible(first!.type,child.type.replace(/^LIST:/,''));
      }
      if(size===3)validateBounds(args[1]!,args[2]!);
      return combined('BOOLEAN');
    }
    if(allAggregateFunctions.includes(node.op)) {
      if(!first||first.aggregate)throw new Error('统计函数不能重复汇总');
      if(!['COUNT','UNIQUE'].includes(node.op)&&first.type!=='DECIMAL')throw new Error('统计函数需要数值');
      return {type:'DECIMAL',row:false,aggregate:true,label:expressionTitle(node,fields,variables)};
    }
    if(!expressionFunctions[node.op]||!first)throw new Error('请选择有效函数');
    if(children.some(child=>child.aggregate)&&children.some(child=>child.row))throw new Error('统计结果不能与未分组明细直接运算');
    let resultType=first.type;
    for(const child of children.slice(1))resultType=compatible(resultType,child.type);
    return combined(node.op==='DAYS'?'DECIMAL':resultType);
  }
  const result=visit(root);if(result.aggregate&&result.row)throw new Error('请检查统计结果与未分组明细混用');return result;
}

/** 同一条件树既用于筛选，又用于 CASE 的 WHEN。 */
export function conditionRowsFromExpression(expression:ReportFormula):ExpressionCondition[] {
  function convert(node:ReportFormula):ConditionNode<ExpressionCondition>{
    const {enabledWhen,...condition}=node;
    if(node.op==='NOT'){const child=convert(node.args?.[0]??{op:'AND',args:[]});child.not=!child.not;if(enabledWhen)child.enabledWhen=enabledWhen;return child;}
    const item=node.op==='AND'||node.op==='OR'?conditionGroup((node.args??[]).map(convert),node.op):conditionLeaf<ExpressionCondition>({condition});
    item.enabledWhen=enabledWhen;
    return item;
  }
  const tree=convert(expression);return writeConditionTree(tree.kind==='group'?tree:conditionGroup([tree]));
}
export function conditionExpressionFromRows(rows:ExpressionCondition[]):ReportFormula {
  function convert(node:ConditionNode<ExpressionCondition>):ReportFormula {
    const value=node.kind==='condition'?node.row.condition:{op:node.logic,args:node.children.map(convert)};
    const result:ReportFormula=node.not?{op:'NOT',args:[value]}:value;
    return node.enabledWhen?{...result,enabledWhen:node.enabledWhen}:result;
  }
  return convert(readConditionTree(rows));
}

/** 直接参数引用与原有绑定同时参与必填检查。 */
export function expressionParameters(dataset:ReportDataset):string[]{
  const result=new Set<string>();
  function visit(node?:ReportFormula){if(!node)return;if(node.op==='PARAM'&&node.name)result.add(node.name);if(node.enabledWhen)visit(node.enabledWhen);node.args?.forEach(visit);}
  visit(dataset.whereExpression);visit(dataset.havingExpression);dataset.fields.forEach(field=>visit(field.formula));Object.values(dataset.joinRules??{}).forEach(rule=>visit(rule.expression));return [...result];
}

export function expressionParameterHints(dataset:ReportDataset):Record<string,string>{
  const result:Record<string,string>=Object.create(null);function visit(node?:ReportFormula){if(!node)return;if(node.op==='PARAM'&&node.name&&node.value){const type=node.value.split(':')[0]!;if(result[node.name]&&result[node.name]!==type)throw new Error('页面变量类型不一致');result[node.name]=type;}if(node.enabledWhen)visit(node.enabledWhen);node.args?.forEach(visit);}visit(dataset.whereExpression);visit(dataset.havingExpression);dataset.fields.forEach(field=>visit(field.formula));Object.values(dataset.joinRules??{}).forEach(rule=>visit(rule.expression));return result;
}

/** 页面枚举选项来自比较字段的目录，不能由表达式提供任意标签。 */
export function expressionEnumParameters(dataset:ReportDataset,catalog:ReportSourceCatalog,parameters:ReportParameter[]){
  const result=new Map<string,Array<{label:string;value:string}>>();
  function descriptor(key:string,output:boolean){let source=dataset.root,name=key;if(output){const field=dataset.fields.find(field=>field.fieldId===key);if(!field||field.aggregation!=='NONE'||field.formula)return;source=field.source;name=field.name;}else if(key.startsWith('via:')){const parts=key.split(':');source=catalog.relations.find(edge=>edge.id===parts[1])?.rightSource??'';name=parts.at(-1)??'';}else if(key.includes(':'))[source,name]=key.split(':') as [string,string];return(catalog.conditionSources??catalog.sources).find(item=>item.id===source)?.fields.find(field=>field.id===name);}
  function params(node:ReportFormula):string[]{return[node.op==='PARAM'?node.name:undefined,...(node.args??[]).flatMap(params)].filter((name):name is string=>!!name);}
  function visit(node:ReportFormula|undefined,output=false){if(!node)return;if(['EQ','NE','IN','ONE_OF','NOT_IN'].includes(node.op)&&node.args?.length===2)for(let index=0;index<2;index++){const value=node.args[index];if(value?.op!=='FIELD'||!value.name)continue;const field=descriptor(value.name,output);if(field?.type!=='ENUM')continue;for(const name of params(node.args[1-index]!))if(parameters.some(parameter=>parameter.key===name&&parameter.type==='ENUM')){const choices=field.choices??[];const previous=result.get(name);const signature=(values:Array<{label:string;value:string}>)=>JSON.stringify([...values].sort((a,b)=>a.value.localeCompare(b.value)));if(previous&&signature(previous)!==signature(choices))throw new Error(`页面变量 ${name} 的枚举选项不一致`);result.set(name,choices);}}node.args?.forEach(child=>visit(child,output));}
  visit(dataset.whereExpression);visit(dataset.havingExpression,true);dataset.fields.forEach(field=>visit(field.formula));Object.values(dataset.joinRules??{}).forEach(rule=>visit(rule.expression));return result;
}

export function expressionFields(node?:ReportFormula):Set<string>{const result=new Set<string>();function visit(value?:ReportFormula){if(!value)return;if(value.op==='FIELD'&&value.name)result.add(value.name);value.args?.forEach(visit);}visit(node);return result;}
