import { PGlite } from '@electric-sql/pglite';
import wasm from '@electric-sql/pglite/pglite.wasm?url';
import init from '@electric-sql/pglite/initdb.wasm?url';
import bundle from '@electric-sql/pglite/pglite.data?url';

// 生产资源 URL 含内容指纹。开发环境路径含依赖版本，缓存仅存这三个静态文件。
const assets = [wasm, init, bundle].map(path => new URL(path, self.location.href).href);
const cacheName = 'oak-report-pglite-v1';
async function database() {
  const cache = await self.caches?.open(cacheName).catch(() => undefined);
  async function read(url:string) {
    const existing = await cache?.match(url).catch(() => undefined);
    if (existing) return existing;
    const response = await fetch(url);
    if (!response.ok) throw Error('无法加载本地模拟引擎');
    await cache?.put(url, response.clone()).catch(() => undefined);
    return response;
  }
  try {
    const [pgliteWasmModule,initdbWasmModule,fsBundle] = await Promise.all([
      read(assets[0]!).then(async r=>WebAssembly.compile(await r.arrayBuffer())),
      read(assets[1]!).then(async r=>WebAssembly.compile(await r.arrayBuffer())),
      read(assets[2]!).then(r=>r.blob()),
    ]);
    const db=new PGlite({pgliteWasmModule,initdbWasmModule,fsBundle});
    await db.waitReady;
    // 新版本成功初始化后清理旧资源，浏览器禁用缓存时仍能直接试算。
    if(cache)for(const key of await cache.keys().catch(()=>[])){
      if(!assets.includes(key.url))await cache.delete(key).catch(()=>false);
    }
    return db;
  }catch(error){
    await Promise.all(assets.map(url=>cache?.delete(url).catch(()=>false)));
    throw error;
  }
}
const ready=database();
// 每条语句自带局部输入，查询结束后不保留样本和结果。
self.onmessage=async ({data})=>{
  try{
    const db=await ready;
    const result=await db.query(data.sql,data.args,{rowMode:'array'});
    self.postMessage({rows:result.rows});
  }catch(error){
    const failure=error as Error & {position?:string};
    self.postMessage({error:failure.message,position:Number(failure.position)});
  }
};
