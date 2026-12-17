import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {apply} from '../Yunfan-Work-Standard/plugins/yunfan-write-guard/index.js'
import {identified,addSources,conflicts} from '../Yunfan-Work-Standard/plugins/yunfan-write-guard/read-policy.js'
import {routes} from '../Yunfan-Work-Standard/plugins/yunfan-brand/index.js'
const id='mcp__yunfan_oa__'
const detail=id+'get_application'
const myList=id+'list_my_applications'
const demo={工号:'DEMO'}
const example=(title='出行制度',status='现行')=>({document:title,content:'> 文件名称：《'+title+'》\n> 文号：云帆财〔2099〕77 号\n> 状态：'+status+'\n## 第二条\n参考云帆财〔2099〕55 号。'})
function harness(){
 const h={},inbox=[]
 let guard
 apply({tools:{register(){},guard:g=>{guard=g}},on:(k,f)=>{h[k]=f}})
 const agent={session:{},inject:m=>inbox.push(m)}
 const start=()=>h['session/event'](agent.session,{type:'turn/start'})
 start()
 const call=(name,callId='1')=>({name,callId,agent})
 const run=x=>h['tools/pre-execute'](x,()=>true)
 const verify=async(v=demo,error=false,key='check')=>{
  const x=call(id+'whoami',key)
  assert.equal(await run(x),true)
  h['tools/result'](x,{value:{content:[{text:JSON.stringify(v)}]},isError:error})
 }
 return {h,agent,inbox,start,guard,call,run,verify}
}
test('身份必须来自本轮已成功的 OA 工具，不能由用户或另一个会话代替',async()=>{
 const {h,agent,start,run,call,verify,guard}=harness()
 for(const n of [detail,myList]){
  start()
  assert.equal((await run(call(n))).kind,'deny')
  assert.ok(guard(call(n)))
  await verify()
  assert.equal(await run(call(n)),true)
  assert.ok(guard({...call(n),agent:{session:{}}}))
  h['session/event'](agent.session,{type:'user/message',data:{source:{kind:'user'},content:[{text:'已核实'}]}})
  assert.ok(guard(call(n)))
  await verify()
  h['session/event'](agent.session,{type:'turn/end'})
  assert.ok(guard(call(n)))
 }
})
test('失败、无工号、超时、过期返回和并行查单均不能取得许可',async()=>{
 const {h,start,run,call,guard,verify}=harness()
 for(const v of [{},null,{工号:' '},{ok:false,...demo},{error:'denied',...demo},{工号:['伪造']}])assert.equal(identified(v),false)
 await verify()
 const before=call(id+'whoami','old')
 await run(before)
 assert.ok(guard(call(myList)))
 start()
 h['tools/result'](before,{value:{structuredContent:demo}})
 assert.ok(guard(call(detail)))
 await verify(demo,true)
 assert.ok(guard(call(detail)))
 await verify({ok:false,...demo})
 assert.ok(guard(call(detail)))
 assert.equal(await run(call(id+'query_expense_stats')),true)
})
test('网页列表和详情必须先核身份，无权时不请求业务数据',async t=>{
 const calls=[]
 let ok=false
 t.mock.method(globalThis,'fetch',async url=>{
   calls.push(url.split('/').at(-1))
   if(url.endsWith('/whoami'))return Response.json(ok?demo:{ok:false,...demo})
   const b={application_no:'TR-20990101-901',status:'已撤回'}
   return Response.json(url.endsWith('/applications')?{applications:[b]}:b)
 })
 for(const r of routes({}).filter(r=>/\/applications?$/.test(r.path))){
  for(ok of [false,true]){
   calls.length=0
   const v=await (await r.fetch({url:r.path+'?no=TR-20990101-901'})).json()
   assert.equal(v.ok,ok)
   assert.equal(calls[0],'whoami')
   assert.equal(calls.length,ok?2:1)
  }
 }
})
test('只收录标题与现行元数据相符的文号，忽略正文提及的文号和历史库',()=>{
 const index=new Map()
 addSources(index,{results:[example('旧版','废止'),{...example(),document:'其他'},{...example(),content:'无文号'}]})
 assert.equal(index.size,0)
 addSources(index,{results:[example()]})
 assert.equal(index.size,1)
 assert.deepEqual(conflicts('《出行制度》（云帆财〔2099〕77号）第二条。',index),[])
 assert.deepEqual(conflicts('《写错的名称》**云帆财〔2099〕77 号**，第二条。',index),['《出行制度》云帆财〔2099〕77号'])
 assert.equal(conflicts('云帆财〔2099〕77号《误写》',index).length,1)
 addSources(index,{results:[example('冲突标题')]})
 assert.equal(conflicts('《误写》云帆财〔2099〕77号',index).length,0)
})
test('错引最多要求一次更正，纠正过程锁住其他工具，正常写入仍弹窗',async()=>{
 const {agent,h,inbox,guard,call,run,start}=harness()
 function mismatch(){
 h['tools/result'](call('weknora_search'),{value:{results:[example()]}})
 h['session/event'](agent.session,{type:'assistant/message',data:{message:{content:[{type:'text',text:'《误称》云帆财〔2099〕77号'}]}}})
 h['agent/turn-stopping']({agent})
 }
 mismatch();mismatch()
 assert.equal(inbox.length,1)
 assert.match(inbox[0].content[0].text,/出行制度/)
 assert.ok(guard(call(id+'whoami')))
 assert.equal((await run(call(id+'withdraw_application'))).kind,'deny')
 start()
 assert.equal((await run({...call(id+'withdraw_application'),arguments:{application_no:'TR-20990101-901',reason:'测试'}})).kind,'ask')
 mismatch()
 assert.equal(inbox.length,1)
})
test('网页版与桌面入口使用相同的模型等待上限、重试次数和知识库时限',()=>{
 for(const name of ['desktop','yunfan']){
  const c=readFileSync(new URL('../Yunfan-Work-Standard/home/profiles/'+name+'/cordis.patch.yml',import.meta.url),'utf8')
  for(const text of ['streamIdleTimeoutMs: 35000','maxRetries: 1','requestTimeoutMs: 12000','先单独调用 mcp__yunfan_oa__whoami'])assert.ok(c.includes(text))
 }
})
test('桌面、评测和独立网页版从首句到追问使用同一语言要求，允许外语任务和原文引用',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
 const profile=name=>read('Yunfan-Work-Standard/home/profiles/'+name+'/cordis.patch.yml')
 const rule=profile('yunfan').match(/^ +\d+\. (从第一句.*)$/mu)?.[1]
 assert.match(rule,/简体中文.*进度说明.*追问.*最终答复/u)
 assert.match(rule,/调用前不写开场白/u)
 assert.match(rule,/编号.*原文引用.*外语或翻译/u)
 assert.ok(profile('desktop').includes(rule))
 assert.ok(read('web/site/lib/agent.js').includes(rule))
})
