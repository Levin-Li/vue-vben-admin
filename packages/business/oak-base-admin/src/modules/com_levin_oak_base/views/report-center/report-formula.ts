import { queryExpressionInfo } from './report-query-expression';
import type { ReportDatasetFilter, ReportFormula, ReportSourceField } from '../../api/report-definition-management-service';

export const functions: Record<string,string> = {
  BASE:'当前字段值',FIELD:'其他字段',NUMBER:'数字',TEXT:'文本',
  ADD:'加 +',SUB:'减 −',MUL:'乘 ×',DIV:'除 ÷',ROUND:'四舍五入',ABS:'绝对值',CONCAT:'拼接',SUBSTR:'截取',
  DAYS:'日期差（天）',NULLIF:'相等时返回空',COALESCE:'第一个非空值',
  MEDIAN:'中位数',PERCENTILE:'连续分位数',WEIGHTED_AVG:'加权平均',STDDEV_POP:'总体标准差',VAR_POP:'总体方差',
  SUM:'求和',AVG:'平均值',COUNT:'计数',UNIQUE:'去重计数',MIN:'最小值',MAX:'最大值',
};
export const aggregates = ['MEDIAN','PERCENTILE','WEIGHTED_AVG','STDDEV_POP','VAR_POP','SUM','AVG','COUNT','UNIQUE','MIN','MAX'];
export const periods: Record<string,string> = {
  TODAY:'今天',YESTERDAY:'昨天',WEEK:'本周',LAST_WEEK:'上周',MONTH:'本月',LAST_MONTH:'上月',YEAR:'今年',RECENT:'最近 N 天（含今天）',COMPLETE:'过去 N 个完整自然日（不含今天）',
};
const numeric = (type:string) => ['DECIMAL','INTEGER'].includes(type) ? 'DECIMAL' : type;
type Info = { type:string; row:boolean; aggregate:boolean; label:string };
export function crossesSources(node:ReportFormula):boolean {
  return node.op==='FIELD' ? !!node.name?.includes(':') : !!node.args?.some(crossesSources);
}
export function formulaInfo(root: ReportFormula, fields: ReportSourceField[], base:string) {
  const extended=(node:ReportFormula):boolean=>['CASE','NULL','ENV','PARAM','BOOLEAN','DATE','DATETIME'].includes(node.op)||!!node.args?.some(extended);
  if(extended(root))return queryExpressionInfo(root,fields.map(f=>({key:f.id,title:f.title,type:f.type})),[],base,true);
  let size = 0;
  function visit(node:ReportFormula, depth=0):Info {
    if (++size>64 || depth>8) throw new Error('公式最多 64 项、8 层嵌套');
    const { op, args = [] } = node;
    const simple = (type:string,label:string,row=false):Info => ({type:numeric(type),label,row,aggregate:false});
    if (op==='BASE') return simple(base,'当前值',true);
    if (op==='FIELD') {
      const field = fields.find(f=>f.id===node.name);
      if (!field) throw new Error('请重新选择公式中的字段');
      return simple(field.type,field.title,true);
    }
    if (op==='NUMBER' || op==='TEXT') {
      if (node.value == null || node.value.length>256 || (op==='NUMBER' && !/^[+-]?\d+(\.\d+)?$/.test(node.value))) throw new Error('请输入有效常量');
      return simple(op==='TEXT'?'STRING':'DECIMAL',op==='TEXT' ? JSON.stringify(node.value) : node.value);
    }
    const aggregate = aggregates.includes(op);
    const count = op==='PERCENTILE'||op==='WEIGHTED_AVG'?2:aggregate || op==='ABS' ? 1 : op==='SUBSTR' ? 3 : 2;
    if (!Object.hasOwn(functions,op) || args.length!==count) throw new Error('公式操作或参数数量无效');
    const children = args.map(item=>visit(item,depth+1));
    const a=children[0]!, b=children[1] ?? a;
    const label = functions[op]+'('+children.map(c=>c.label).join('，')+')';
    if (aggregate) {
      // 分位点必须是受控常量。权重仅能选择同一授权目录内的数值字段。
      if(op==='PERCENTILE'&&(args[1]?.op!=='NUMBER'||!/^(?:0(?:[.][0-9]{1,8})?|1(?:[.]0{1,8})?)$/.test(args[1]?.value??'')))
        throw new Error('分位点请填写 0 到 1 之间的数字，最多八位小数');
      if(op==='WEIGHTED_AVG'&&(!['FIELD','BASE'].includes(args[0]!.op)||args[1]?.op!=='FIELD'||b.type!=='DECIMAL'))
        throw new Error('加权平均请选择数值字段和数值权重字段');
      if (!a.row || a.aggregate || (!['UNIQUE','COUNT'].includes(op) && a.type!=='DECIMAL')) throw new Error('汇总函数需要合适的明细字段，不能重复汇总');
      return { type:'DECIMAL',row:false,aggregate:true,label };
    }
    if (children.some(c=>c.aggregate) && children.some(c=>c.row)) throw new Error('汇总结果不能与未汇总的字段直接运算');
    let type = a.type;
    if (op==='ROUND' || op==='SUBSTR') {
      if (a.type!==(op==='ROUND'?'DECIMAL':'STRING') || args.slice(1).some(arg=>arg.op!=='NUMBER' || !/^\d{1,7}$/.test(arg.value??'') ||
          (op==='ROUND' ? Number(arg.value)>18 : Number(arg.value)<1 || Number(arg.value)>1000000))) throw new Error('请检查类型、舍入位数或截取位置与长度');
    } else if (a.type!==b.type) throw new Error('两个参数的类型不一致');
    else if (op==='DAYS') {
      if (!['DATE','DATETIME'].includes(a.type)) throw new Error('日期差需要两个同类型时间字段');
      type='DECIMAL';
    } else if (!['NULLIF','COALESCE'].includes(op) && (op==='CONCAT' ? a.type!=='STRING' : a.type!=='DECIMAL')) throw new Error('函数参数类型不匹配');
    return {type,label,row:children.some(c=>c.row),aggregate:children.some(c=>c.aggregate)};
  }
  const value=visit(root);
  if (!['STRING','DECIMAL'].includes(value.type) || (!value.row && !value.aggregate) || (value.aggregate && value.type!=='DECIMAL'))
    throw new Error('公式需要引用字段，返回数字或文本');
  return value;
}

export function specialOperand(filter:ReportDatasetFilter, fields:ReportSourceField[]) {
  const input=fields.find(f=>f.id===filter.name);
  if (!input || filter.context || filter.parameter || filter.literal!=null || filter.literals || filter.boundary) return false;
  if (filter.period) return !filter.compareField && filter.operator==='EQ' && ['DATE','DATETIME'].includes(input.type)
    && Object.hasOwn(periods,filter.period) && (!['RECENT','COMPLETE'].includes(filter.period) || (Number.isInteger(filter.days) && filter.days!>=1 && filter.days!<=36500));
  return !!filter.compareField && fields.some(f=>f.id===filter.compareField && f.type===input.type)
    && (['EQ','NE'].includes(filter.operator) || ['INTEGER','DECIMAL','DATE','DATETIME'].includes(input.type) && ['LT','LE','GT','GE'].includes(filter.operator));
}

type Row={groupPath?:string};
export function groupItems(items:Row[],start:number,end:number,mode:'A'|'O') {
  const part=items.slice(start,end+1);
  const prefix=part[0]?.groupPath ?? '';
  if (part.length<2 || part.some(r=>(r.groupPath??'')!==prefix) || prefix.split('/').length>=6) return false;
  let num=1;
  const paths=items.flatMap(r=>r.groupPath?.split('/') ?? []);
  while (paths.includes(mode+num)) num++;
  for (const item of part) item.groupPath=[prefix,mode+num].filter(Boolean).join('/');
  return true;
}
export function logicText(items:Row[],any:boolean) {
  const paths=items.map(item=>item.groupPath?.split('/') ?? []);
  function show(start:number,end:number,depth:number,or:boolean):string {
    const terms:string[]=[];
    for(let i=start;i<end;) {
      const key=paths[i]?.[depth];
      if(!key){terms.push(String(++i));continue;}
      let j=i+1;
      while(j<end && paths[j]?.[depth]===key) j++;
      terms.push((key.startsWith('N')?'排除':'')+'('+show(i,j,depth+1,key.startsWith('O'))+')');
      i=j;
    }
    return terms.join(or?' 或 ':' 且 ');
  }
  return show(0,items.length,0,any);
}
