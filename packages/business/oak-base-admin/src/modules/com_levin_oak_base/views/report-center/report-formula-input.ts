import type { ReportFormula,ReportSourceField } from '../../api/report-definition-management-service';
import { functions } from './report-formula';

const signs:Record<string,string>={ADD:'+',SUB:'-',MUL:'*',DIV:'/'};
export function formulaText(node:ReportFormula):string {
  if(node.op==='BASE') return '@';
  if(node.op==='FIELD') return '['+node.name+']';
  if(node.op==='TEXT') return JSON.stringify(node.value??'');
  if(node.op==='NUMBER') return node.value??'';
  const args=(node.args??[]).map(formulaText);
  return signs[node.op]?'('+args.join(' '+signs[node.op]+' ')+')':node.op+'('+args.join(', ')+')';
}

// 递归下降解析为与可视化编辑完全相同的受限节点。原文不会提交给服务端。
export function parseFormula(text:string,fields:ReportSourceField[]):ReportFormula {
  let at=0, count=0;
  function error(reason:string):never { throw new Error('第 '+(at+1)+' 个字符附近，'+reason); }
  if(text.length>4096) error('公式过长');
  function space(){while(at<text.length && /\s/.test(text[at]!)) at++;}
  function take(token:string){space(); if(!text.startsWith(token,at)) return false; at+=token.length;return true;}
  function term(depth:number):ReportFormula {
    if(++count>64 || depth>16) error('公式嵌套过深或节点过多');
    if(take('(')){const result=sum(depth+1);if(!take(')'))error('缺少右括号');return result;}
    if(take('@')) return {op:'BASE'};
    if(take('[')){
      const end=text.indexOf(']',at);
      if(end<0)error('字段名缺少右方括号');
      const key=text.slice(at,end);
      const ids=fields.filter(f=>f.id===key);
      const matches=ids.length?ids:fields.filter(f=>f.title===key);
      if(matches.length!==1)error('字段不存在或重名，请从列表重新插入');
      at=end+1;return {op:'FIELD',name:matches[0]!.id};
    }
    const raw=text.slice(at);
    const str=raw.match(/^"(?:[^"\\]|\\.)*"/)?.[0];
    if(str){
      try { const value=JSON.parse(str);at+=str.length;return {op:'TEXT',value}; }
      catch {error('文本转义不正确');}
    }
    const value=raw.match(/^[+-]?\d+(?:\.\d+)?/)?.[0];
    if(value){at+=value.length;return {op:'NUMBER',value};}
    const name=raw.match(/^[a-zA-Z_]+/)?.[0]??'';
    const op=name.toUpperCase();
    if(!Object.hasOwn(functions,op)||['FIELD','BASE','NUMBER','TEXT'].includes(op)) error('请使用已列出的函数、常量或字段');
    at+=name.length;
    if(!take('('))error('函数缺少左括号');
    const args=[sum(depth+1)];
    while(take(','))args.push(sum(depth+1));
    if(!take(')'))error('缺少逗号或右括号');
    return {op,args};
  }
  function product(depth:number):ReportFormula {
    let result=term(depth);
    for(;;){
      const op=take('*')?'MUL':take('/')?'DIV':'';
      if(!op)return result;
      result={op,args:[result,term(depth)]};
    }
  }
  function sum(depth:number):ReportFormula {
    let result=product(depth);
    for(;;){
      const op=take('+')?'ADD':take('-')?'SUB':'';
      if(!op)return result;
      result={op,args:[result,product(depth)]};
    }
  }
  const result=sum(0);space();if(at<text.length)error('存在多余内容');
  return result;
}
