import { contextTitle } from './report-context-options';
import type { ReportDataset,ReportDatasetField,ReportJoinRule,ReportSourceCatalog } from '../../api/report-definition-management-service';
import { analysisTitle } from './report-analysis';
import { logicText,periods } from './report-formula';
import { operators,validFixed } from './report-operators';

export const joinModes = { JOIN:'关联明细',SUMMARY:'先汇总再关联',EXISTS:'存在符合条件的记录',NOT_EXISTS:'不存在符合条件的记录' };
export const stats = { NONE:'分组',COUNT:'计数',UNIQUE:'去重计数',SUM:'求和',AVG:'平均值',MIN:'最小值',MAX:'最大值',CALC:'汇总公式' };
export const modeOf=(d:ReportDataset,id:string)=>d.joinRules?.[id]?.mode??'JOIN';
export function roles(d:ReportDataset,c:ReportSourceCatalog,id:string){
  return c.relations.filter(r=>r.rightSource===id && d.relations.includes(r.id));
}
export function roleName(d:ReportDataset,c:ReportSourceCatalog,id:string) {
  const edge=c.relations.find(r=>r.id===id);
  const source=c.sources.find(s=>s.id===edge?.rightSource);
  const left=c.sources.find(s=>s.id===edge?.leftSource);
  return d.joinRules?.[id]?.title || (source?.title??'关联')+' · '+(left?.fields.find(f=>f.id===edge?.leftField)?.title??('路径 '+(d.relations.indexOf(id)+1)));
}
export function assignRole(d:ReportDataset,f:ReportDatasetField,id:string) {
  f.via=id;
  if(modeOf(d,id)==='SUMMARY') {
    f.reduce=['COUNT','UNIQUE','SUM','AVG','MAX','MIN'].includes(f.aggregation)?f.aggregation as ReportDatasetField['reduce']:'COUNT';
    f.aggregation='NONE';
  } else if(f.reduce) {
    f.aggregation=f.reduce;
    delete f.reduce;
  }
}
export function switchMode(d:ReportDataset,c:ReportSourceCatalog,id:string,mode:ReportJoinRule['mode']) {
  const rules=d.joinRules??={};
  const r=c.relations.find(e=>e.id===id);
  if(!r || !d.relations.includes(id))return;
  rules[id]={...rules[id],mode};
  const paths=roles(d,c,r.rightSource);
  for(const f of d.fields.filter(f=>f.source===r.rightSource)) {
    if(!f.via)f.via=d.relations.find(key=>paths.some(edge=>edge.id===key));
    if(f.via===id && (mode==='JOIN'||mode==='SUMMARY')){
      // 按主表字段分组时，可加的明细指标先按主记录计算，再汇总到分组。
      const sum=mode==='SUMMARY' && !f.reduce && r.multipliesLeft && r.leftPrimaryKey && r.leftSource===d.root
        && ['SUM','COUNT'].includes(f.aggregation) && d.fields.some(g=>g.source===d.root && g.aggregation==='NONE');
      assignRole(d,f,id);
      if(sum)f.aggregation='SUM';
    }
  }
}
export function formulaFields(d:ReportDataset,c:ReportSourceCatalog,current:string) {
  return c.sources.flatMap(s=>{
    if(s.id===current)return s.fields;
    const paths=roles(d,c,s.id);
    if(s.id!==d.root && (paths.length!==1 || modeOf(d,paths[0]!.id)!=='JOIN'))return [];
    return s.fields.map(f=>({...f,id:s.id+':'+f.id,title:s.title+' / '+f.title}));
  });
}
export function joinErrors(d:ReportDataset,c:ReportSourceCatalog) {
  const errors:string[]=[];
  for(const [id,rule] of Object.entries(d.joinRules??{})) {
    const edge=c.relations.find(r=>r.id===id);
    if(!edge || !d.relations.includes(id)){errors.push('关联已失效，请移除后重选');continue;}
    const source=c.sources.find(s=>s.id===edge.rightSource);
    const paths=roles(d,c,edge.rightSource);
    if(rule.title!=null && !rule.title.trim())errors.push('请填写关联角色名称');
    if((rule.mode!=='JOIN'||paths.length>1) && c.relations.some(r=>r.leftSource===edge.rightSource && d.relations.includes(r.id)))
      errors.push('只检查记录是否存在、先汇总或多次使用同一对象时，不能再添加下一级关联');
    if((rule.mode!=='JOIN'||paths.length>1) && d.filters.some(f=>f.source===edge.rightSource))
      errors.push('请把该对象的明细筛选移到对应角色的匹配条件');
    for(const condition of rule.conditions??[]) {
      const field=source?.fields.find(f=>f.id===condition.name);
      if(!field || !validFixed(field,{...condition,source:edge.rightSource},false,true))
        errors.push('请检查'+roleName(d,c,id)+'的匹配条件');
    }
  }
  for(const f of d.fields){
    const paths=roles(d,c,f.source);
    const id=f.via??paths[0]?.id;
    if((paths.length>1&&!f.via)||(f.via&&!paths.some(p=>p.id===f.via)))errors.push('请为字段选择有效的关联角色');
    if(!id)continue;
    const mode=modeOf(d,id);
    if(mode==='EXISTS'||mode==='NOT_EXISTS')errors.push('只判断记录是否存在时，请移除该关联的展示字段');
    if((mode==='SUMMARY')!==!!f.reduce)errors.push('请选择关联数据的统计方式');
    if(f.reduce && (f.aggregation==='CALC'||f.grain||f.grainParameter))errors.push('先汇总再关联时，请使用逐条计算的公式，时间分组请放在主要业务对象上');
  }
  return [...new Set(errors)];
}
export function reducedLabel(f:ReportDatasetField){
  if(!f.reduce)return stats[f.aggregation];
  const first=stats[f.reduce];
  if(f.aggregation==='NONE')return first;
  if(f.aggregation==='SUM')return f.reduce==='SUM'?'合计':first+'合计';
  return first+'的'+stats[f.aggregation];
}
export function describeReport(d:ReportDataset,c:ReportSourceCatalog){
  const source=(id:string)=>c.sources.find(s=>s.id===id);
  const title=(s:string,key:string)=>source(s)?.fields.find(f=>f.id===key)?.title??'不可用字段';
  const fields=d.fields.map(f=>f.title || (f.via?roleName(d,c,f.via)+'的':'')+title(f.source,f.name)+(f.analysis?analysisTitle(f.analysis):f.reduce?reducedLabel(f):f.aggregation==='NONE'?'':stats[f.aggregation]));
  const cmp=(op:string)=>operators('DECIMAL').concat(operators('STRING')).find(o=>o.value===op)?.label??'属于';
  const display=(id:string,key:string,value:string)=>{
    const field=source(id)?.fields.find(f=>f.id===key);
    return field?.choices?.find(choice=>choice.value===value)?.label??value;
  };
  const parts=['从'+(source(d.root)?.title??'主对象')+'读取'];
  for(const id of d.relations) {
    const rule=d.joinRules?.[id];
    const mode=modeOf(d,id);
    const edge=c.relations.find(r=>r.id===id);
    const matching=rule?.conditions?.map(item=>title(edge?.rightSource??'',item.name)+cmp(item.operator)+display(edge?.rightSource??'',item.name,item.literal??'')).join(' 且 ');
    parts.push(roleName(d,c,id)+'采用“'+joinModes[mode]+'”'+(matching?'，匹配'+matching:'')+(['SUMMARY','JOIN'].includes(mode)&&d.leftRelations?.includes(id)?'，保留无匹配记录':''));
  }
  const active=d.filters.filter(f=>!f.context||!!f.groupPath);
  const combine=(items:{groupPath?:string}[],any:boolean,labels:string[])=>logicText(items,any).replace(/\d+/g,i=>labels[Number(i)-1]??'失效条件');
  const condition=(f:ReportDataset['filters'][number])=>title(f.source,f.name)+(f.context?cmp(f.operator)+(contextTitle(f.context,c)):f.period?f.period==='COMPLETE'?'过去'+f.days+'个完整自然日（不含今天）':f.period==='RECENT'?'最近'+f.days+'天':periods[f.period]:cmp(f.operator)+(f.compareField?title(f.source,f.compareField):f.parameter?'输入参数':(f.literal!=null?[f.literal]:f.literals??[]).map(value=>display(f.source,f.name,value)).join('、')));
  if(active.length)parts.push('筛选'+combine(active,d.filterMatch==='ANY',active.map(condition)));
  const metricText=fields.map((name,i)=>{
    const f=d.fields[i]!;
    const b=f.branches?.[0];
    if(!f.formula && f.branches?.length===1 && b?.result.mode==='FIELD' && f.otherwise?.mode==='NULL')
      return name+'（仅统计'+combine(b.conditions,b.match==='ANY',b.conditions.map(condition))+'的记录）';
    return name;
  });
  const identities=d.filters.filter(f=>f.context && !f.groupPath);
  if(identities.length)parts.push('同时应用身份条件：'+identities.map(condition).join(' 且 '));
  const groups=fields.filter((_,i)=>d.fields[i]?.aggregation==='NONE'),metrics=metricText.filter((_,i)=>d.fields[i]?.aggregation!=='NONE');
  if(groups.length)parts.push(metrics.length?'按'+groups.join('、')+(groups.at(-1)?.endsWith('分组')?'汇总':'分组'):'展示'+metricText.join('、'));
  if(metrics.length)parts.push('统计'+metrics.join('、'));
  if(d.having?.length)parts.push('汇总后保留'+combine(d.having,d.havingMatch==='ANY',d.having.map(h=>(fields[d.fields.findIndex(f=>f.fieldId===h.fieldId)]??'失效指标')+cmp(h.operator)+(h.literal??''))));
  const order=d.fields.map((f,i)=>({f,i})).filter(({f})=>f.sort).sort((a,b)=>(a.f.sortPriority??65)-(b.f.sortPriority??65));
  if(order.length)parts.push('按'+order.map(({f,i})=>fields[i]+(f.sort==='DESC'?'从高到低':'从低到高')).join('、')+'排列');
  if(d.limit)parts.push('取前 '+d.limit+' 条');
  return parts.join('，')+'。';
}
