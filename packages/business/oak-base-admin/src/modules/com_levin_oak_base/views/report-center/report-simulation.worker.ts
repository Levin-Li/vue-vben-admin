import {PGlite} from '@electric-sql/pglite';

// 每次模拟独占一个临时实例，关闭弹窗或超时可直接结束线程。
self.onmessage=async ({data})=>{
  try{
    const db=new PGlite();
    const result=await db.query(data.sql,data.args,{rowMode:'array'});
    self.postMessage({rows:result.rows});
  }catch(error){
    const failure=error as Error & {position?:string};
    self.postMessage({error:failure.message,position:Number(failure.position)});
  }
};
