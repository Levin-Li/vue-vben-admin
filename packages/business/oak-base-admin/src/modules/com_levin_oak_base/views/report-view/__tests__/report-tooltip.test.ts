import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parse } from 'vue/compiler-sfc';
import { expect, it } from 'vitest';

it('报表模板禁用原生提示，图标按钮必须有 Tooltip 和可访问名称', () => {
  const root=resolve(__dirname, '../..');
  const problems:string[]=[];
  for(const file of readdirSync(root,{recursive:true,encoding:'utf8'})){
    if(!/^report-.*\.vue$/.test(file)) continue;
    const {descriptor}=parse(readFileSync(join(root,file),'utf8'));
    function scan(node:any,parent?:any) {
      if(node.type===1){
        const prop=(key:string)=>node.props.some((p:any)=>p.name===key||p.name==='bind'&&p.arg?.content===key);
        const button=['button','Button','a-button'].includes(node.tag);
        const location=file+':'+node.loc.start.line;
        if(prop('title') && (button || (node.tagType===0 && node.tag!=='iframe'))) problems.push(location+' 原生 title');
        if (node.tag === 'input' && node.props.some((p:any) => p.name === 'type' && p.value?.content === 'color'))
          problems.push(location+' 应使用公共取色组件');
        const icon=button && node.children.every((c:any)=>c.type===3 ||
          c.type===1 && ['svg','IconifyIcon','Icon','img'].includes(c.tag) ||
          c.type===2 && !/[a-zA-Z0-9\u4e00-\u9fff]/.test(c.content) ||
          c.type===5 && /▸|★/.test(c.loc.source));
        if(icon && (!prop('aria-label') || !['Tooltip','a-tooltip'].includes(parent?.tag))) problems.push(location+' 缺按钮提示');
      }
      for(const c of node.children??[]) scan(c,node);
    }
    if(descriptor.template) scan(descriptor.template.ast);
  }
  expect(problems).toEqual([]);
});
