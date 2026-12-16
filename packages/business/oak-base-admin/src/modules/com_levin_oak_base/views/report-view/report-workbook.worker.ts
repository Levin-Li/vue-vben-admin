import { buildExcelXlsx } from '@levin/admin-framework/framework-commons/shared/crud-file-export';

import type {Paint} from '../report-center/report-formats';
const cellStyles:Paint[][]=[];
const records:Record<string,string>[]=[];
let cells=0,characters=0;
function checked(value:string){
  if(value.length>32767 || /[\uD800-\uDFFF]/u.test(value))throw new Error('无法写入 Excel 的单元格');
  for(const char of value)if(((char.codePointAt(0)??0)&65535)>=65534)throw new Error('字符无效');
  characters+=value.length;
  if(++cells>600000 || characters>12000000)throw new Error('文件过大');
  return value;
}
self.onmessage=(event:MessageEvent<{rows?:string[][];paints?:Paint[][];title:string;columns:string[]}>)=>{
  try{
    const {rows,title,columns}=event.data;
    if(rows){
      if(event.data.paints)cellStyles.push(...event.data.paints);
      for(const row of rows)records.push(Object.fromEntries(row.map((value,i)=>['c'+i,checked(value)])));
      self.postMessage({accepted:records.length});
      return;
    }
    const bytes=buildExcelXlsx({
      fields:columns.map((label,i)=>({key:'c'+i,label,type:'text' as const})),
      records,cellStyles:cellStyles.length?cellStyles:undefined,worksheetName:title,getFieldHeader:f=>checked(String(f.label??'')),
      formatCellValue:(f,row)=>row[f.key]??'',
    });
    self.postMessage({bytes},{transfer:[bytes.buffer]});
    records.length=0;cellStyles.length=0;
  }catch{self.postMessage({failed:true});}
};
