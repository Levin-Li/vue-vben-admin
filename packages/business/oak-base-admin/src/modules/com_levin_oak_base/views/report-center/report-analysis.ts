import type { ReportAnalysis, ReportDataset } from '../../api/report-definition-management-service';

export const analysisNames = {
  TOP_N:'分组限榜',ABC:'ABC 分类',PERCENTILE:'百分位数',VARIANCE:'总体方差',STDDEV:'总体标准差',
  GROUP_TOTAL:'分组重算合计',FILL_ZERO:'缺期补零',CLOSING_BALANCE:'期末余额', YOY:'同比',PREVIOUS:'环比',RUNNING:'累计',SHARE:'占比',RANK:'并列排名',DENSE_RANK:'连续排名',
  ROW_NUMBER:'顺序排名',MOVING_SUM:'移动合计',RUNNING_SHARE:'累计占比',MOVING_AVG:'移动平均',LAG:'上一行',LEAD:'下一行' };
export const ranked=(kind:string)=>['RANK','DENSE_RANK','ROW_NUMBER','TOP_N'].includes(kind);
export const partitions=(kind:string)=>ranked(kind)||['SHARE','ABC','GROUP_TOTAL','PERCENTILE','VARIANCE','STDDEV'].includes(kind);
export const calendarAnalysis=(kind:string)=>['FILL_ZERO','CLOSING_BALANCE'].includes(kind);
export const groupedAnalysis=(kind:string)=>calendarAnalysis(kind)||['ABC','GROUP_TOTAL','PERCENTILE','VARIANCE','STDDEV','TOP_N'].includes(kind);
export const periodCompare=(kind:string)=>['YOY','PREVIOUS'].includes(kind);
export function analysisTitle(item:ReportAnalysis) {
  return analysisNames[item.kind]+(item.mode==='VALUE'?'对比期值':item.mode==='GROWTH'?'增长率（%）':item.mode==='DIFF'?'差额':['SHARE','RUNNING_SHARE'].includes(item.kind)?'（%）':'');
}
export const allGroups=(kind:string)=>['RANK','DENSE_RANK','SHARE'].includes(kind);
export function analysisErrors(dataset:ReportDataset):string[] {
  const errors:string[]=[];
  const dimensions=dataset.fields.filter(f=>f.aggregation==='NONE');
  const tops=dataset.fields.filter(f=>f.analysis?.kind==='TOP_N');
  const dates=new Set(dataset.fields.filter(f=>f.analysis&&calendarAnalysis(f.analysis.kind)).map(f=>f.analysis?.orderId));
  if(tops.length>1||dates.size>1||tops.length&&dates.size)errors.push('同一数据集只能设置一个分组限榜或一个补期日期字段');
  dataset.fields.forEach((field,index)=>{
    const item=field.analysis;
    if(!item)return;
    const title=field.title||('第 '+(index+1)+' 列');
    if(dataset.aggregationMode || dataset.root==='dailyAccess' || field.aggregation==='NONE' || !dimensions.length ||
        dimensions.some(f=>!f.fieldId||f.grainParameter||f.reduce))
      errors.push(title+'需要固定的分组字段和直接统计方式');
    if(dimensions.some(f=>f.formula||f.coalesce||f.branches) && (!allGroups(item.kind)||item.partitionIds?.length))
      errors.push(title+'使用计算分组时，请对全部分组排名或计算占比，或改用普通字段分组');
    if(groupedAnalysis(item.kind)&&dataset.dataSourceId)errors.push(title+'需要内置数据源');
    if(item.kind==='CLOSING_BALANCE'&&field.aggregation!=='SUM')errors.push(title+'期末余额请对每期净变化额求和');
    if(item.kind==='GROUP_TOTAL'&&field.aggregation==='UNIQUE')errors.push(title+'各组去重数不可直接合计');
    if(item.kind==='TOP_N'&&(!Number.isInteger(item.span)||item.span!<1||item.span!>100))errors.push(title+'的分组限榜应为 1 到 100 条');
    if(item.kind==='PERCENTILE'&&(!Number.isInteger(item.span)||item.span!<0||item.span!>100))errors.push(title+'的百分位数应为 0 到 100 的整数');
    if(!partitions(item.kind)) {
      const order=dimensions.find(f=>f.fieldId===item.orderId);
      if(!order || calendarAnalysis(item.kind)&&!order.grain || (periodCompare(item.kind) && (!order.grain || item.kind==='YOY' && order.grain==='WEEK')))
        errors.push(title+'请重新选择排序字段或时间字段');
    }
    // 移动窗口按实际分组行数计算，缺期不会补零。
    if(['MOVING_AVG','MOVING_SUM'].includes(item.kind) && (!Number.isInteger(item.span)||item.span!<1||item.span!>365))
      errors.push(title+'的窗口大小应为 1 到 365 行');
    if(item.partitionIds?.some(id=>!dimensions.some(f=>f.fieldId===id)))errors.push(title+'选择的分组字段已失效');
  });
  return errors;
}
