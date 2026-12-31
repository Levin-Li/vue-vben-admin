import {expect,it,vi} from 'vitest';
import {mount} from '@vue/test-utils';
import DatabaseIcon from '../report-database-icon.vue';
import {simulate} from '../report-simulation-engine';

it('同一页面复用线程，发生错误后销毁并重建',async()=>{
  const terminate=vi.fn();
  let count=0;
  class TestWorker{
    onmessage?: (event:object)=>void;
    constructor(){count++}
    postMessage(data:{sql:string}){this.onmessage?.({data:data.sql==='bad'?{error:'语法错误'}:{rows:[[data.sql]]}})}
    terminate=terminate;
  }
  vi.stubGlobal('Worker',TestWorker);
  try{
    const query=(sql:string)=>simulate({sql,args:[]});
    expect(await Promise.all([query('first'),query('second')])).toEqual([[['first']],[['second']]]);
    expect(count).toBe(1);
    await expect(query('bad')).rejects.toThrow('语法错误');
    expect(terminate).toHaveBeenCalledOnce();
    expect(await query('next')).toEqual([['next']]);
    expect(count).toBe(2);
  }finally{vi.unstubAllGlobals()}
});

it('按数据库品牌渲染不同本地矢量图标，未知品牌使用通用数据库',()=>{
  const paths=new Set<string>();
  for(const type of ['MySQL','Oracle','PostgreSQL','MariaDB','SQLServer','ClickHouse','SQLite','MongoDB','Redis','DuckDB']){
    const wrapper=mount(DatabaseIcon,{props:{type}});
    paths.add(wrapper.get('svg path').attributes('d')!);
    wrapper.unmount();
  }
  expect(paths.size).toBe(10);
  const fallback=mount(DatabaseIcon,{props:{type:'unknown'}});
  expect(fallback.get('svg').attributes('data-database')).toBe('generic');
  fallback.unmount();
});
