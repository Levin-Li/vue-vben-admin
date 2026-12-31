import type {ReportSource} from '../../api/report-definition-management-service';
// 所属模块由后端提供，菜单分组不参与业务对象命名。
export function reportSourceLabel(source:ReportSource|undefined):string{
  if(!source)return '';
  const module=source.moduleName||source.moduleId;
  const label=module==='com.levin.oak.base'?'基础模块':module;
  const title=businessName(source.title,source.description);
  const suffix=source.modelKey&&!/[（(]动态模型[）)]$/.test(title)?'（动态模型）':'';
  return [label,title+suffix].filter(Boolean).join(' / ');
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
