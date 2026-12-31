import {Modal} from 'ant-design-vue';
import type {ReportDataset,ReportPageDesign,ReportSourceCatalog} from '../../api/report-definition-management-service';
import {simulate} from './report-simulation-engine';
import {simulationPlan} from './report-simulation';

// 只检查本次改动的定义。公共引用只读，公共数据集自身在其编辑页检查。
export async function checkBeforeSave(design:ReportPageDesign,previous:ReportPageDesign|undefined,
  catalogFor:(dataset:ReportDataset)=>ReportSourceCatalog,current:()=>boolean){
  const failures:string[]=[];
  const parametersChanged=JSON.stringify(previous?.parameters)!==JSON.stringify(design.parameters);
  for(const dataset of design.datasets??[]){
    if(!current())return false;
    const saved=previous?.datasets?.find(item=>item.id===dataset.id);
    if(dataset.sharedDatasetId||(!parametersChanged&&JSON.stringify(saved)===JSON.stringify(dataset)))continue;
    try{
      const catalog=catalogFor(dataset);
      const variables=[...(catalog.filterVariables??[]).map(v=>({...v,type:['AUTHORIZED_ORG_IDS','AUTHORIZED_USER_IDS'].includes(v.id)?'LIST:'+v.type:v.type})),
        ...(design.parameters??[]).filter(v=>!v.owner||design.components.some(c=>c.id===v.owner&&c.dataset===dataset.id)).map(v=>({id:v.key,title:v.title||v.key,type:v.type,page:true}))];
      await simulate(simulationPlan(dataset,catalog,variables));
    }catch(error){
      failures.push((dataset.title||dataset.id)+' · '+(error as Error).message);
    }
  }
  if(!current())return false;
  if(!failures.length)return true;
  // 本地模拟错误不拦截合法草稿，继续保存仍由服务端校验版本和权限。
  return new Promise<boolean>(resolve=>{
    Modal.confirm({title:'SQL 模拟未通过，仍要保存草稿吗？',content:failures.join('；'),
      okText:'仍然保存',cancelText:'返回修改',zIndex:1800,
      onOk:()=>{resolve(current())},onCancel:()=>{resolve(false)},afterClose:()=>resolve(false)});
  });
}
