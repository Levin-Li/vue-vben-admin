import { it,expect } from 'vitest';
import { checkBatch } from '../use-report-export-job';
import type { ReportRuntimePage,SliceResponse } from '../report-runtime';
it('后台导出拒绝版本漂移、输出字段变化、范围缺失和过量下载',()=>{
  const component={id:'a',type:'TABLE',title:'订单',columns:['金额'],outputFieldIds:['sum'],position:{x:0,y:0,width:12,height:4}} as ReportRuntimePage['components'][number];
  const file={columns:['金额'],title:'订单',formats:[{kind:'PLAIN' as const}],outputFieldIds:['sum'],snapshotId:'4',rows:[['10']],hasMore:false};
  const input:SliceResponse={file,total:5012,pageIndex:1,pageSize:500,elapsedMs:80,reused:false,diagnostics:[],scopeKey:'scope'};
  expect(checkBatch(input,component,'4')).toBe(file);
  expect(()=>checkBatch(input,component,'5')).toThrow();
  expect(()=>checkBatch({...input,scopeKey:undefined},component,'4')).toThrow();
  expect(()=>checkBatch({...input,file:{...file,outputFieldIds:['other']}},component,'4')).toThrow();
  expect(()=>checkBatch({...input,total:100001},component,'4')).toThrow();
});
