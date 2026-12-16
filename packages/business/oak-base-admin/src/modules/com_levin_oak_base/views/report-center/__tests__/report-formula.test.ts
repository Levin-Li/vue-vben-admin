import { expect,it } from 'vitest';
import { formulaInfo, groupItems, logicText } from '../report-formula';
import type { ReportFormula } from '../../../api/report-definition-management-service';

it('公式类型、聚合层次和组内括号', () => {
  const a: ReportFormula = { op:'FIELD',name:'amount' };
  const expr = { op:'DIV',args:[{op:'SUM',args:[a]},{op:'UNIQUE',args:[{op:'BASE'}]}] };
  const fields = [{id:'amount',title:'金额',type:'DECIMAL' as const}];
  expect(formulaInfo(expr,fields,'STRING')).toMatchObject({type:'DECIMAL',aggregate:true});
  expect(() => formulaInfo({op:'ADD',args:[expr,a]},fields,'STRING')).toThrow();
  expect(() => formulaInfo({op:'FIELD',name:'secret'},fields,'STRING')).toThrow();
  const rows: {groupPath?: string}[] = [{},{},{},{}];
  groupItems(rows,1,3,'O');
  groupItems(rows,2,3,'A');
  expect(logicText(rows,false)).toBe('1 且 (2 或 (3 且 4))');
});

it('固定上限、除数和多层分组不会把非汇总字段放进指标公式', () => {
  const tree: ReportFormula={op:'BASE'};
  const fields=[{id:'a',title:'金额',type:'DECIMAL' as const}];
  let expr=tree;
  for(let i=0;i<9;i++)expr={op:'ABS',args:[expr]};
  expect(()=>formulaInfo(expr,fields,'DECIMAL')).toThrow();
  expect(()=>formulaInfo({op:'ROUND',args:[tree,{op:'NUMBER',value:'20'}]},fields,'DECIMAL')).toThrow();
  expect(()=>formulaInfo({op:'ADD',args:[tree,{op:'TEXT',value:'1'}]},fields,'DECIMAL')).toThrow();
  expect(formulaInfo({op:'DIV',args:[tree,{op:'NUMBER',value:'0'}]},fields,'DECIMAL').type).toBe('DECIMAL');
});

import { parseFormula, formulaText } from '../report-formula-input';
it('受控输入识别优先级、字段及函数，拒绝未知名称和语句',()=>{
  const fields=[{id:'amount',title:'金额',type:'DECIMAL' as const}];
  const expr=parseFormula('ROUND(([金额] - 10) / 2 + 1, 2)',fields);
  expect(expr.op).toBe('ROUND');
  expect(expr.args?.[0]?.op).toBe('ADD');
  expect(parseFormula(formulaText(expr),fields)).toEqual(expr);
  for(const text of ['[不存在]','SQL(1)','[金额] +','1; SELECT','[金额] * (1 + 2']) expect(()=>parseFormula(text,fields)).toThrow(/第/);
});
