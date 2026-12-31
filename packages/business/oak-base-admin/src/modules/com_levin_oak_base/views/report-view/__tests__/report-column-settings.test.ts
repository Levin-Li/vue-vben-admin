import { afterEach, expect, it, vi } from 'vitest';
import { effectScope, reactive } from 'vue';
import { useReportColumns } from '../report-column-settings';

afterEach(()=>vi.unstubAllGlobals());

it('授权列默认全显，排序和隐藏仅对同一浏览器身份、报表和组件生效',()=>{
  const saved = new Map<string,string>();
  vi.stubGlobal('localStorage',{
    getItem:(key:string)=>saved.get(key)??null,
    setItem:(key:string,value:string)=>saved.set(key,value),
    removeItem:(key:string)=>saved.delete(key),
  });
  const state=reactive({scope:'user-a:tenant-a:report-1',id:'a',labels:['状态','金额','总数'],ids:['status','amount','count']});
  const scope=effectScope();
  try {
    const table=scope.run(()=>useReportColumns(()=>state))!;
    const order=()=>table.visible.value.map(field=>field.index);
    expect(order()).toEqual([0,1,2]);
    table.move('id:count','id:status');
    table.toggle('id:amount',false);
    expect(order()).toEqual([2,0]);
    state.id='b';
    expect(order()).toEqual([0,1,2]);
    state.id='a';
    expect(order()).toEqual([2,0]);
    state.scope='user-b:tenant-a:report-1';
    expect(order()).toEqual([0,1,2]);
    state.scope='user-a:tenant-a:report-1';
    state.ids=['status','other','new'];
    expect(order()).toEqual([0,1,2]);
    table.reset();
    expect(saved.size).toBe(0);
  } finally {scope.stop();}
});
