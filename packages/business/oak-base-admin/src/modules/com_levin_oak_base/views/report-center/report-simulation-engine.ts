import type {simulationPlan} from './report-simulation';

// 同页多数据集共用一个实例，排队执行以隔离回调和每次超时。
let engine:Worker|undefined;
let queue=Promise.resolve();
function execute(plan:ReturnType<typeof simulationPlan>){
  return new Promise<unknown[][]>((resolve,reject)=>{
    const worker=engine??=new Worker(new URL('./report-simulation.worker.ts',import.meta.url),{type:'module'});
    const timer=window.setTimeout(()=>finish('模拟超时，请检查连接条件'),30000);
    function finish(error?:string,rows?:unknown[][]){
      window.clearTimeout(timer);
      worker.onmessage=null;
      worker.onerror=null;
      worker.onmessageerror=null;
      if(error){
        worker.terminate();
        engine=undefined;
        reject(Error(error));
      }else resolve(rows??[]);
    }
    worker.onmessage=({data})=>{
      const prefix=plan.sql.slice(0,data.position-1).split('\n');
      finish(data.error?(data.position?'第 '+prefix.length+' 行，第 '+(prefix.at(-1)!.length+1)+' 列 · ':'')+data.error:undefined,data.rows);
    };
    worker.onerror=worker.onmessageerror=()=>finish('模拟引擎加载失败，请重试');
    try{worker.postMessage(plan)}catch{finish('模拟参数无效')}
  });
}
export function simulate(plan:ReturnType<typeof simulationPlan>){
  const result=queue.then(()=>execute(plan));
  queue=result.then(()=>{},()=>{});
  return result;
}
