import OpenAI from 'openai'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const [baseURL,apiKey]=readFileSync(0,'utf8').split('\n')
const sdk=new OpenAI({baseURL,apiKey,maxRetries:0,timeout:115000})
const models=await sdk.models.list()
const model=models.data[0].id
assert.deepEqual(await sdk.models.retrieve(model),models.data[0])
console.log('SDK models:',models.data.length)
const content='Reply with exactly the word OK.'
for(const stream of [false,true]){
 for(const mode of ['chat','responses']){
 const want=mode==='chat'
 const answer=want?await sdk.chat.completions.create({model,messages:[{role:'user',content}],stream}):await sdk.responses.create({model,input:content,stream})
 let text='',events=0,done=false
 if(!stream)text=want?answer.choices[0].message.content:answer.output_text
 else {
 for await(const event of answer){
 events++
 if(want){text+=event.choices[0].delta.content??'';done ||= event.choices[0].finish_reason==='stop'}
 else if(event.type==='response.output_text.delta')text+=event.delta
 else if(event.type==='response.completed')done=true
 }
 assert(done)
 }
 assert(text?.trim())
 console.log(mode,stream?'stream':'text',events,'events',text.length,'characters')
 }
}

if (process.env.LEVIN_LIVE_CODEX === 'yes') {
  const tools = [{type:'function',function:{name:'get_marker',description:'Read a marker from a client',parameters:{type:'object',properties:{},additionalProperties:false}}}]
  for(const stream of [false,true]){
    const messages=[{role:'user',content:'Use get_marker, then return only the exact marker.'}]
    const result=await sdk.chat.completions.create({model,messages,tools,tool_choice:'required',parallel_tool_calls:false,stream,...(stream?{stream_options:{include_usage:true}}:{}),max_completion_tokens:1024})
    let call
    if(stream){
      let finish, usage
      for await(const chunk of result){
        const c=chunk.choices[0]
        if(c?.delta.tool_calls)call=c.delta.tool_calls[0]
        if(c?.finish_reason)finish=c.finish_reason
        if(chunk.usage)usage=chunk.usage
      }
      assert.equal(finish,'tool_calls')
      console.log('reported usage', usage?.total_tokens)
    }else{
      assert.equal(result.choices[0].finish_reason,'tool_calls')
      call=result.choices[0].message.tool_calls[0]
    }
    assert.equal(call.function.name,'get_marker')
    assert.deepEqual(JSON.parse(call.function.arguments),{})
    const marker=crypto.randomUUID()
    const reply=await sdk.chat.completions.create({model,tools,messages:[...messages,{role:'assistant',content:null,tool_calls:[{type:'function',id:call.id,function:call.function}]},{role:'tool',tool_call_id:call.id,content:marker}]})
    assert(reply.choices[0].message.content.includes(marker))
    console.log('tool round trip',stream?'stream':'text','OK')
  }
}
