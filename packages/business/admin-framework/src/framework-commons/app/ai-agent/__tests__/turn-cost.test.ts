import {expect,it} from 'vitest';
import {summarizeCost,readUsage} from '../turn-cost';

it('按供应商实际用量聚合，缓存计入输入一次，缺失与零区分',()=>{
 const a=readUsage({prompt_tokens:121,completion_tokens:11,prompt_cache_hit_tokens:70,secret:'private'});
 expect(a).toEqual({input:121,output:11,hit:70});
 expect(readUsage({prompt_tokens:1})).toBeUndefined();
 const total=summarizeCost([{kind:'request',bytes:12,ms:30,usage:a},{kind:'request',ms:18,bytes:22,failed:true},{kind:'tool',ms:6,failed:true},{kind:'resume'}]);
 expect(total).toMatchObject({requests:2,measured:1,hit:70,input:121,output:11,modelMs:48,toolMs:6,recoveries:1,failedRequests:1});
});
