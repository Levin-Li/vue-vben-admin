import type { ReportDataset, ReportSourceCatalog } from '../../../api/report-definition-management-service';
import { expect,it } from 'vitest';
import { describeReport, formulaFields, joinErrors, switchMode } from '../report-join-rules';
const catalog:ReportSourceCatalog={sources:[{id:'a',title:'组织',fields:[{id:'name',type:'STRING',title:'名称'}]},
  {id:'b',title:'用户',fields:[{id:'id',type:'STRING',title:'编号'}]}],relations:[
    {id:'members',leftSource:'a',rightSource:'b',leftField:'id',rightField:'org',multipliesLeft:true,leftPrimaryKey:true},
    {id:'owner',leftSource:'a',rightSource:'b',leftField:'owner',rightField:'id',multipliesLeft:false},
  ]};
it('预聚合与角色不能误用，业务说明能解释匹配和限榜',()=>{
  const d:ReportDataset={id:'d',root:'a',fields:[{source:'b',name:'id',aggregation:'COUNT'}],filters:[],relations:['members']};
  switchMode(d,catalog,'members','SUMMARY');
  expect(d.fields[0]).toMatchObject({via:'members',reduce:'COUNT',aggregation:'NONE'});
  expect(joinErrors(d,catalog)).toEqual([]);
  expect(describeReport(d,catalog)).toContain('先汇总再关联');
  d.relations.push('owner');
  switchMode(d,catalog,'owner','JOIN');
  expect(joinErrors(d,catalog)).toEqual([]);
  delete d.fields[0]!.via;
  expect(joinErrors(d,catalog).join()).toContain('角色');
});
it('公式只允许当前路径上有权且未被预聚合的字段',()=>{
  const d:ReportDataset={id:'d',root:'a',fields:[],filters:[],relations:['owner']};
  expect(formulaFields(d,catalog,'a').map(f=>f.id)).toEqual(['name','b:id']);
  switchMode(d,catalog,'owner','EXISTS');
  expect(formulaFields(d,catalog,'a').map(f=>f.id)).toEqual(['name']);
});

it('角色的匹配条件和关联保留方式在中文统计口径中可读',()=>{
  const d:ReportDataset={id:'d',root:'a',relations:['members'],leftRelations:['members'],fields:[{source:'a',name:'name',aggregation:'NONE'}],
    filters:[],joinRules:{members:{title:'在职人员',mode:'JOIN',conditions:[{name:'id',operator:'PREFIX',literal:'A'}]}}};
  expect(describeReport(d,catalog)).toContain('匹配编号以此开头A');
  expect(describeReport(d,catalog)).toContain('保留无匹配记录');
});

it('经营统计说明将单选和多选状态翻译为业务名称，不重复分组字样',()=>{
  const c:ReportSourceCatalog={relations:[],sources:[{id:'pay',title:'支付订单',fields:[
    {id:'status',type:'ENUM',title:'支付状态',choices:[{value:'Succeed',label:'已成功'},{value:'Failed',label:'已失败'}]},
    {id:'group',type:'STRING',title:'伙伴分组'},
  ]}]};
  const d:ReportDataset={id:'d',root:'pay',relations:[],fields:[
    {source:'pay',name:'group',aggregation:'NONE'},{source:'pay',name:'status',aggregation:'COUNT'},
  ],filters:[{source:'pay',name:'status',operator:'EQ',literal:'Succeed'}]};
  expect(describeReport(d,c)).toContain('支付状态等于已成功');
  expect(describeReport(d,c)).not.toContain('分组分组');
  d.filters=[{source:'pay',name:'status',operator:'ONE_OF',literals:['Succeed','Failed']}];
  expect(describeReport(d,c)).toContain('已成功、已失败');
});

it('关联计数的说明包括实际参与的条件',()=>{
  const d:ReportDataset={id:'d',root:'a',fields:[{source:'a',name:'name',aggregation:'NONE'},
    {source:'b',name:'id',aggregation:'COUNT',branches:[{match:'ALL',result:{mode:'FIELD'},conditions:[
      {source:'b',name:'id',operator:'PREFIX',literal:'A'}]}],otherwise:{mode:'NULL'}}],filters:[],relations:['members']};
  switchMode(d,catalog,'members','SUMMARY');
  expect(d.fields[1]).toMatchObject({reduce:'COUNT',aggregation:'SUM'});
  expect(describeReport(d,catalog)).toContain('编号以此开头A');
  expect(describeReport(d,catalog)).toContain('计数合计');
});
