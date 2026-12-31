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
