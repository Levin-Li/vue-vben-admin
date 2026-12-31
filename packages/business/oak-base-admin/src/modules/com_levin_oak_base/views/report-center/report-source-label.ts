import type {ReportSource} from '../../api/report-definition-management-service';
import {oakBusinessGroup} from '../../business-groups';
/** 展示名称包含模块与分类，真正引用仍使用服务端稳定来源标识。 */
export function reportSourceLabel(source:ReportSource|undefined):string{
  if(!source)return '';
  const group=source.modelKey?'领域模型':source.entityName?oakBusinessGroup(source.entityName):undefined;
  const module=source.moduleId==='com.levin.oak.base'?'基础模块':source.moduleName||source.moduleId;
  return [...new Set([businessName(source.title,source.description),module,group&&!['其他','未分组'].includes(group)?group:undefined].filter((value):value is string=>!!value))].join(' / ');
}

/** 别名只取业务对象名称，模块与包名仍在展示标签中保留。 */
export function reportSourceAliasName(source:ReportSource|undefined):string|undefined {
  const name=source?.entityName?.split('.').at(-1) || source?.title.split(/[.:/\\-]/).at(-1);
  return name&&/[A-Za-z]/.test(name)?name:undefined;
}

// 显示层采用中文业务说明，保留原始标识供检索和执行。
export function businessName(name:string,description?:string|null){
  const chinese=/[\u3400-\u9fff]/;
  if(chinese.test(name))return name;
  if(description&&chinese.test(description))return description.trim();
  return name;
}
export function externalLabel(item:{name:string;description?:string|null}){
  const title=businessName(item.name,item.description);
  return title!==item.name?title+'（'+item.name+'）':item.description?title+'（'+item.description+'）':title;
}
