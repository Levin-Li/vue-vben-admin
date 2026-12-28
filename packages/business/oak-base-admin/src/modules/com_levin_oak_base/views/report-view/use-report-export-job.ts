import {reportHint} from './report-errors';
import {evaluateFormats} from '../report-center/report-formats';
import { ref, onBeforeUnmount } from 'vue';
import { downloadExcelXlsx } from '@levin/admin-framework/framework-commons/shared/crud-file-export';
import { formatReportNumber } from './report-number-format';
import { readId } from './report-runtime';
import type { ReportReader,ReportRuntimePage,SliceInput,SliceResponse } from './report-runtime';

type Target=ReportRuntimePage['components'][number];
type Request = {reader:ReportReader;component:Target;columns:{index:number;title:string}[];input:Omit<SliceInput,'requestId'|'pageIndex'|'pageSize'>;version:string};
export function checkBatch(response:SliceResponse,target:Target,version:string){
  const file=response.file;
  if(!file || file.pivot || !response.scopeKey || file.formats?.length!==target.columns.length || file.snapshotId!==version || JSON.stringify(file.columns)!==JSON.stringify(target.columns)
    || (target.outputFieldIds!=null && JSON.stringify(file.outputFieldIds)!==JSON.stringify(target.outputFieldIds))
    || !Number.isSafeInteger(response.total)||response.total<0||response.total>100000
    || file.rows.some(row=>!Array.isArray(row)||row.length!==file.columns.length))throw new Error('导出范围不可用');
  return file;
}
export function useReportExportJob(){
  const hint=ref<string>();
  const progress=ref(0),total=ref(0),title=ref(''),phase=ref<'running'|'packing'|'ready'|'checking'|'failed'|'cancelled'|'expired'|''>('');
  let ticket=0,worker:Worker|undefined,bytes:Uint8Array|undefined,current:Request|undefined;
  let pending:{id:string;controller:AbortController}|undefined, timer:ReturnType<typeof setTimeout>|undefined;
  let rejectWorker:(()=>void)|undefined;
  let scopeKey:string|undefined;
  let transferId:string|undefined;
  function stop(clear=true){
    ticket++;
    if(pending){pending.controller.abort();void current?.reader.cancel(pending.id).catch(()=>{});pending=undefined;}
    worker?.terminate();worker=undefined;rejectWorker?.();rejectWorker=undefined;bytes=undefined;
    clearTimeout(timer);
    if(clear){current=undefined;phase.value='';title.value='';scopeKey=undefined;}
    else {phase.value='cancelled';expire();}
  }
  function expire(){
    clearTimeout(timer);
    timer=setTimeout(()=>{stop();phase.value='expired';},300000);
  }
  function send(data:object){
    return new Promise<{bytes?:Uint8Array}>((resolve,reject)=>{
      if(!worker)return reject();
      rejectWorker=()=>reject();
      worker.onerror=()=>reject();
      worker.onmessage=event=>{rejectWorker=undefined;event.data.failed?reject():resolve(event.data);};
      worker.postMessage(data);
    });
  }
  async function read(job:Request,index:number,size:number,serial:number,verifyOnly=false){
    const requestId=readId(),controller=new AbortController();
    pending={id:requestId,controller};
    try {
      const response=await job.reader.read({...job.input,requestId,pageIndex:index,pageSize:size,exporting:true,transferId,verifyOnly},controller.signal);
      if(serial!==ticket || response.pageIndex!==index || response.pageSize!==size)throw new Error();
      const file=checkBatch(response,job.component,job.version);
      if(scopeKey!=null && scopeKey!==response.scopeKey)throw new Error();
      scopeKey=response.scopeKey;
      return {file,count:response.total};
    } finally {if(pending?.id===requestId)pending=undefined;}
  }
  async function start(job:Request){
    stop();current=job;transferId=readId();
    const serial=ticket;
    phase.value='running';total.value=0;progress.value=0;title.value=job.component.title;
    try{
      worker=new Worker(new URL('./report-workbook.worker',import.meta.url),{type:'module'});
      for(let index=1;index===1||progress.value<total.value;index++){
        const {file,count}=await read(job,index,500,serial);
        if(index===1)total.value=count;
        if(count!==total.value || file.rows.length!==Math.min(500,count-progress.value))throw new Error();
        // 自由格式表先按授权选择投影，传输已计算的数据库结果。
        if(job.component.sheet){
          await send({sheetRows:file.rows.map(row=>job.columns.map(c=>row[c.index])),sheetCells:file.cells});
          if(serial!==ticket)return;
          progress.value+=file.rows.length;
          continue;
        }
        const rows=file.rows.map(row=>job.columns.map(c=>formatReportNumber(row[c.index],file.formats[c.index]).text));
        const paints=job.component.formatRules?.length?file.rows.map(row=>{
          const values=evaluateFormats(job.component.formatRules,file.outputFieldIds,row);
          return job.columns.map(c=>values[c.index]);
        }):undefined;
        await send(paints?{rows,paints}:{rows});
        if(serial!==ticket)return;
        progress.value+=rows.length;
      }
      phase.value='packing';
      const result=await send({title:title.value,columns:job.columns.map(c=>c.title),
        ...(job.component.sheet ? {sheet:job.component.sheet,printOptions:job.component.printOptions,
          ids:job.columns.map(c=>job.component.outputFieldIds?.[c.index])} : {})});
      if(serial!==ticket)return;
      if(!result.bytes)throw new Error();
      bytes=result.bytes;phase.value='ready';expire();
    }catch(error){if(serial===ticket){hint.value=reportHint(error);phase.value='failed';expire();}}
    finally{if(serial===ticket){worker?.terminate();worker=undefined;}}
  }
  async function download(){
    if(!current || !bytes || phase.value!=='ready')return;
    const job=current,serial=ticket;
    phase.value='checking';
    try {
      const response=await read(job,1,1,serial,true);
      if(response.count!==total.value || serial!==ticket || !bytes)throw new Error();
      downloadExcelXlsx(bytes,(title.value.replace(/[\\/:*?"<>|]/g,'_')||'报表')+'.xlsx');
      phase.value='ready';
    }catch(error){if(serial===ticket){hint.value=reportHint(error);bytes=undefined;phase.value='failed';}}
  }
  onBeforeUnmount(()=>stop());
  return {hint,title,phase,progress,total,start,download,stop,retry:()=>current&&start(current)};
}
