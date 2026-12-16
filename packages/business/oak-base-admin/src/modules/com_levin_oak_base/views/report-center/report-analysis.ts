import type { ReportAnalysis, ReportDataset } from '../../api/report-definition-management-service';

export const analysisNames = { YOY:'同比',PREVIOUS:'环比',RUNNING:'累计',SHARE:'占比',RANK:'并列排名',DENSE_RANK:'连续排名',
  ROW_NUMBER:'顺序排名',MOVING_AVG:'移动平均',LAG:'上一行',LEAD:'下一行' };
export const ranked=(kind:string)=>['RANK','DENSE_RANK','ROW_NUMBER'].includes(kind);
export const periodCompare=(kind:string)=>['YOY','PREVIOUS'].includes(kind);
export function analysisTitle(item:ReportAnalysis) {
  return analysisNames[item.kind]+(item.mode==='VALUE'?'对比期值':item.mode==='GROWTH'?'增长率（%）':item.mode==='DIFF'?'差额':item.kind==='SHARE'?'（%）':'');
}
export const allGroups=(kind:string)=>['RANK','DENSE_RANK','SHARE'].includes(kind);
export function analysisErrors(dataset:ReportDataset):string[] {
  const errors:string[]=[];
  const dimensions=dataset.fields.filter(f=>f.aggregation==='NONE');
  dataset.fields.forEach((field,index)=>{
    const item=field.analysis;
    if(!item)return;
    const title=field.title||('第 '+(index+1)+' 列');
    if(dataset.aggregationMode || dataset.root==='dailyAccess' || field.aggregation==='NONE' || !dimensions.length ||
        dimensions.some(f=>!f.fieldId||f.grainParameter||f.reduce))
      errors.push(title+'需要固定的分组字段和直接统计方式');
    if(dimensions.some(f=>f.formula||f.coalesce||f.branches) && (!allGroups(item.kind)||item.partitionIds?.length))
      errors.push(title+'使用计算分组时，请对全部分组排名或计算占比，或改用普通字段分组');
    if(!ranked(item.kind) && item.kind!=='SHARE') {
      const order=dimensions.find(f=>f.fieldId===item.orderId);
      if(!order || (periodCompare(item.kind) && (!order.grain || item.kind==='YOY' && order.grain==='WEEK')))
        errors.push(title+'请重新选择排序字段或时间字段');
    }
    if(item.kind==='MOVING_AVG' && (!Number.isInteger(item.span)||item.span!<1||item.span!>365))
      errors.push(title+'的窗口大小应为 1 到 365 行');
    if(item.partitionIds?.some(id=>!dimensions.some(f=>f.fieldId===id)))errors.push(title+'选择的分组字段已失效');
  });
  return errors;
}
