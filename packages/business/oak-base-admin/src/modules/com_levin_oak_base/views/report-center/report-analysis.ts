import type { ReportAnalysis, ReportDataset } from '../../api/report-definition-management-service';

export const analysisNames = { YOY:'同比',PREVIOUS:'环比',RUNNING:'累计',SHARE:'占比',RANK:'并列排名',DENSE_RANK:'连续排名',
  ROW_NUMBER:'顺序排名',MOVING_AVG:'移动平均',LAG:'上一行',LEAD:'下一行' };
export const ranked=(kind:string)=>['RANK','DENSE_RANK','ROW_NUMBER'].includes(kind);
export const periodCompare=(kind:string)=>['YOY','PREVIOUS'].includes(kind);
export function analysisTitle(item:ReportAnalysis) {
  return analysisNames[item.kind]+(item.mode==='VALUE'?'对比期值':item.mode==='GROWTH'?'增长率（%）':item.mode==='DIFF'?'差额':item.kind==='SHARE'?'（%）':'');
}
export function analysisErrors(dataset:ReportDataset):string[] {
  const errors:string[]=[];
  const dimensions=dataset.fields.filter(f=>f.aggregation==='NONE');
  dataset.fields.forEach((field,index)=>{
    const item=field.analysis;
    if(!item)return;
    const title=field.title||('第 '+(index+1)+' 列');
    if(dataset.aggregationMode || dataset.root==='dailyAccess' || field.aggregation==='NONE' || !dimensions.length ||
        dimensions.some(f=>!f.fieldId||f.grainParameter||f.formula||f.reduce||f.coalesce||f.branches))
      errors.push(title+'的分析需要普通分组维度、固定时间粒度及数据库直接汇总');
    if(!ranked(item.kind) && item.kind!=='SHARE') {
      const order=dimensions.find(f=>f.fieldId===item.orderId);
      if(!order || (periodCompare(item.kind) && (!order.grain || item.kind==='YOY' && order.grain==='WEEK')))
        errors.push(title+'请重新选择有效的排序或时间维度');
    }
    if(item.kind==='MOVING_AVG' && (!Number.isInteger(item.span)||item.span!<1||item.span!>365))
      errors.push(title+'的窗口大小应为 1 到 365 行');
    if(item.partitionIds?.some(id=>!dimensions.some(f=>f.fieldId===id)))errors.push(title+'的分区维度已失效');
  });
  return errors;
}
