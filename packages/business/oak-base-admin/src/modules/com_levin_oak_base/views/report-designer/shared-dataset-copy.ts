import { expressionParameterHints, expressionParameters } from '../report-center/report-query-expression';
import type { ReportParameter, ReportDatasetField } from '../../api/report-definition-management-service';
import { canDisableScope } from '../report-center/report-scope-conditions';
import type { ReportDataset, ReportSourceCatalog } from '../../api/report-definition-management-service';

/** 服务端实体的可选 null 按报表 JSON 约定转为缺省；保留 false、0 和空数组。 */
export function cloneReportDatasetDefinition(definition: ReportDataset): ReportDataset {
  return JSON.parse(JSON.stringify(definition, (_key, value) => value === null ? undefined : value)) as ReportDataset;
}

/** 独立副本重新接受当前主体的范围校验，不擅自改变共享快照中的关闭条件。 */
export function canCopyScopeConditions(definition: ReportDataset, catalog: ReportSourceCatalog): boolean {
  return (definition.scopeConditions || []).every((condition) => condition.enabled ||
    canDisableScope(condition.kind,catalog));
}

/** 复制配置而不保留共享对象引用；报表中的标识必须唯一。 */
export function copySharedDataset(definition: ReportDataset, existing: ReportDataset[]): ReportDataset {
  if (existing.length >= 32) throw new Error('单个报表最多支持 32 个数据集');
  let suffix = 1;
  while (existing.some((item) => item.id === `dataset${suffix}`)) suffix++;
  const copy: ReportDataset = { ...cloneReportDatasetDefinition(definition), permissionModel:'DATASET', id: `dataset${suffix}` };
  const ids=new Set(copy.fields.map(field=>field.fieldId).filter(Boolean));
  for(const field of copy.fields)if(!field.fieldId){let index=1;while(ids.has(`field${index}`))index++;field.fieldId=`field${index}`;ids.add(field.fieldId);}
  delete copy.sharedDatasetId;
  delete copy.sharedDatasetVersion;
  // 页面参数键属于来源报表，不能带入另一张报表的参数空间。
  delete copy.parameterBindings;
  return copy;
}

export function referenceSharedDataset(definition: ReportDataset, existing: ReportDataset[], id: string, version: number): ReportDataset {
  if (!id || !Number.isSafeInteger(version) || version < 1) throw new Error('数据集版本不可用');
  return { ...copySharedDataset(definition, existing), sharedDatasetId: id, sharedDatasetVersion: version };
}

/** 公共定义中的参数只携带类型提示，标题、必填和默认值由引用报表管理。 */
export function sharedDatasetParameters(dataset:ReportDataset,existing:ReportParameter[]):ReportParameter[]{
  const hints=expressionParameterHints(dataset);const added:ReportParameter[]=[];
  for(const key of expressionParameters(dataset)){
    const type=hints[key];if(!type||!['TEXT','NUMBER','DATE','DATETIME','DATE_RANGE','DATETIME_RANGE','BOOLEAN','ORGANIZATION','ENUM','TIME_GRAIN'].includes(type))throw new Error(`页面变量 ${key} 缺少有效类型，请先完善公共定义`);
    const previous=existing.find(parameter=>parameter.key===key);
    if(previous){if(previous.owner||previous.type!==type)throw new Error(`页面变量 ${key} 与本报表的类型或归属不一致`);continue;}
    added.push({key,title:key,type:type as ReportParameter['type'],required:type==='TIME_GRAIN',requiredForAll:false});
  }
  if(existing.length+added.length>32)throw new Error('页面变量不能超过 32 个');return added;
}

function computationIdentity(field:ReportDatasetField){
  function canonical(value:unknown):unknown {if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object'){let node=value as Record<string,unknown>;const prefix=field.via?'via:'+field.via:field.source;if(node.op==='BASE'&&!field.branches&&!field.coalesce&&!field.otherwise)node={op:'FIELD',name:prefix+':'+field.name};if(node.op==='FIELD'&&typeof node.name==='string'&&(!node.name.includes(':')||node.name.startsWith(field.source+':')))node={...node,name:prefix+':'+node.name.split(':').at(-1)};return Object.fromEntries(Object.keys(node).filter(key=>!(node.op==='CASE'&&key==='name')).sort().map(key=>[key,canonical(node[key])]));}return value;}
  return JSON.stringify(canonical({source:field.source,name:field.name,aggregation:field.aggregation,grain:field.grain,grainParameter:field.grainParameter,via:field.via,reduce:field.reduce,analysis:field.analysis,formula:field.formula,formulaType:field.formulaType,branches:field.branches,otherwise:field.otherwise,coalesce:field.coalesce}));
}
/** 公共定义修改计算含义时更新列身份，内部引用同时迁移，引用报表继续保留原版本。 */
export function renewSharedDatasetFields(previous:ReportDataset|undefined,dataset:ReportDataset){
  if(!previous)return;
  const originals=new Map(previous.fields.filter(field=>field.fieldId).map(field=>[field.fieldId!,field]));const changed=new Set<string>();
  for(const field of dataset.fields)if(field.fieldId&&originals.has(field.fieldId)&&computationIdentity(originals.get(field.fieldId)!)!==computationIdentity(field))changed.add(field.fieldId);
  let added=true;while(added){added=false;for(const field of dataset.fields)if(field.fieldId&&!changed.has(field.fieldId)&&[field.analysis?.orderId,...field.analysis?.partitionIds??[]].some(id=>id&&changed.has(id))){changed.add(field.fieldId);added=true;}}
  const ids=new Map<string,string>();const used=new Set([...originals.keys(),...dataset.fields.map(field=>field.fieldId).filter((id):id is string=>!!id)]);
  for(const id of changed){let fresh:string;do{fresh='f'+crypto.randomUUID().replaceAll('-','');}while(used.has(fresh));used.add(fresh);ids.set(id,fresh);}
  for(const field of dataset.fields){if(field.fieldId)field.fieldId=ids.get(field.fieldId)??field.fieldId;if(field.analysis?.orderId)field.analysis.orderId=ids.get(field.analysis.orderId)??field.analysis.orderId;if(field.analysis?.partitionIds)field.analysis.partitionIds=field.analysis.partitionIds.map(id=>ids.get(id)??id);}
  for(const condition of dataset.having??[])condition.fieldId=ids.get(condition.fieldId)??condition.fieldId;
  function remap(node?:import('../../api/report-definition-management-service').ReportFormula){if(!node)return;if(node.op==='FIELD'&&node.name)node.name=ids.get(node.name)??node.name;node.args?.forEach(remap);}remap(dataset.havingExpression);
}
