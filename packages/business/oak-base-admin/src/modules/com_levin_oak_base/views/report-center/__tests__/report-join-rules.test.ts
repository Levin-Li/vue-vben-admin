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
  expect(describeReport(d,catalog)).toContain('先按关联键汇总');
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
  expect(describeReport(d,catalog)).toContain('匹配编号开头是A');
  expect(describeReport(d,catalog)).toContain('保留无匹配记录');
});
