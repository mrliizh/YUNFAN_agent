import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
const base=pathToFileURL(resolve(process.argv[2])+'/')
const {default:handler}=await import(new URL('api/work.js',base))
const {default:exportFile}=await import(new URL('api/export.js',base))
const {checks}=await import(new URL('public/check.js',base))
const {calculate}=await import(new URL('public/office.js',base))

import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
const second='yf_'+randomUUID()
const creds={oa:'yf_'+randomUUID(),kb:'sk-'+randomUUID(),ai:'sk-'+randomUUID()},id='TR-20260801-000',apps=[{application_no:id,status:'审批中',form_code:'TRIP'}]
process.env.AIHUBMIX_API_KEY=creds.ai
process.env.YUNFAN_KB_KEY=creds.kb
let writes=0,sharedCalls=0,denyService=false
global.fetch=async (url,o)=>{
 const u=new URL(url),path=u.pathname, s=u.hostname==='aihubmix.com'?'ai':u.port==='8001'?'oa':'kb'
 if(s!=='oa'){
  sharedCalls++
  assert(!JSON.stringify(o).includes(creds.oa))
  assert(!JSON.stringify(o).includes(second))
  if(denyService)return new Response('not allowed',{status:403})
 }
 if(o.headers.Authorization==='Bearer '+second){
  if(path.endsWith('whoami'))return Response.json({工号:'模拟员工乙',姓名:'乙'})
  if(path.endsWith('applications'))return Response.json({applications:[]})
  throw Error()
 }
 if(o.headers.Authorization==='Bearer yf_invalid_test')return new Response('invalid',{status:401})
 assert.equal(o.headers[s==='kb'?'X-API-Key':'Authorization'],s==='kb'?creds.kb:'Bearer '+creds[s])
 if(s==='ai'){
  assert.equal(u.protocol,'https:')
  const body=JSON.parse(o.body)
  assert(!Object.values(creds).some(k=>o.body.includes(k)))
  assert(!body.tools.some(t=>['submit_application','withdraw_application','commit'].includes(t.function.name)))
  assert(body.tools.some(t=>t.function.name==='weknora_search'))
  assert(!body.messages.some(m=>m.extra))
  assert.equal(body.model,'deepseek-v4.1-flash')
  return Response.json({choices:[{message:{role:'assistant',content:'测试'}}]})
 }
 if(path.endsWith('whoami'))return Response.json({工号:'模拟员工',姓名:'测试'})
 if(path.endsWith('knowledge-bases'))return Response.json({data:[{id:'library',name:'资料库 '+creds.ai+' '+creds.kb}]})
 if(path.endsWith('knowledge-search'))return Response.json({data:[{content:'文档'}]})
 if(path.endsWith('/withdraw')){writes++;return Response.json({ok:true,application_no:id,status:'已撤回'})}
 if(path.endsWith('/applications')&&o.method==='POST'){writes++;return Response.json({ok:true,application_no:'TR-20260801-001',status:'审批中'})}
 if(path.endsWith('/applications'))return Response.json({applications:apps})
 if(path.endsWith('/'+id))return Response.json({...apps[0],title:'测试'})
 if(path.endsWith('/forms/LEAVE'))return Response.json({fields:[{key:'days',required:true}]})
 throw Error()
}
async function hit(s,op,args={},h={}){
 const headers={origin:'https://example.test',host:'example.test','content-type':'application/json','x-classroom-http':'accepted','x-yunfan-service':s,authorization:'Bearer '+creds.oa,...h}
 const r={status(n){this.code=n;return this},json(j){this.data=j.data;this.error=j.error},setHeader(){}}
 await handler({method:'POST',headers,body:{op,args}},r)
 assert(![...Object.values(creds),second].some(k=>JSON.stringify(r).includes(k)));return r
}
const args={messages:[{role:'user',content:'测试',extra:'drop'}],model:'unknown',enabled:{oa:false,kb:false}}
for(const [s,op,a] of [['ai','chat',args],['kb','libraries',{}],['kb','read',{knowledge_id:'abcd'}]]){
 for(const auth of ['','Bearer yf_invalid_test','Bearer '+creds.ai,'Bearer '+creds.kb])
  assert.equal((await hit(s,op,a,{authorization:auth})).code,401)
 assert.equal((await hit(s,op,a,{'x-classroom-http':'no'})).code,403)
 assert.equal((await hit(s,op,a,{origin:'https://elsewhere.example'})).code,403)
}
assert.equal(sharedCalls,0)
assert.equal((await hit('oa','chat',args)).code,400)
assert.equal((await hit('ai','chat',{messages:[{role:'user',content:[{type:'image_url'}]}]})).code,400)
const info={setHeader(){},status(n){assert.equal(n,200);return this},json(data){this.data=data}}
await handler({method:'GET'},info)
assert.equal(info.data.mode,'OA')
assert.equal(info.data.servicesConfigured,true)
assert(!Object.values(creds).some(k=>JSON.stringify(info.data).includes(k)))
const login=(await hit('oa','login')).data
assert.deepEqual(login.services,{ai:true,kb:true})
assert.equal(login.person.姓名,'测试')
delete process.env.AIHUBMIX_API_KEY
delete process.env.YUNFAN_KB_KEY
assert.deepEqual((await hit('oa','login')).data.services,{ai:false,kb:false})
assert.equal((await hit('ai','chat',args)).code,503)
assert.equal((await hit('kb','libraries')).code,503)
assert.equal(sharedCalls,0)
process.env.AIHUBMIX_API_KEY=creds.ai
process.env.YUNFAN_KB_KEY=creds.kb
assert.equal((await hit('kb','libraries')).data[0].name,'资料库 *** ***')
denyService=true
assert.equal((await hit('kb','libraries')).code,503)
denyService=false
assert.equal((await hit('ai','chat',args,{authorization:'Bearer '+second})).code,200)
assert.equal((await hit('oa','list',{}, {'x-classroom-http':'no'})).code,403)
assert.equal((await hit('oa','list',{}, {origin:'https://other.test'})).code,403)
assert.equal((await hit('oa','list')).data.length,1)
assert.equal((await hit('oa','me',{}, {authorization:''})).code,401)
assert.equal((await hit('oa','me',{}, {authorization:'Bearer yf_invalid_test'})).code,401)
assert.equal((await hit('oa','detail',{application_no:id}, {authorization:'Bearer '+second})).code,403)
assert.equal((await hit('oa','me',{}, {authorization:'Bearer '+second})).data.姓名,'乙')
assert.equal((await hit('ai','chat',{messages:[{role:'user',content:creds.oa}]})).code,400)
assert.equal((await hit('kb','search',{query:'制度'})).data.length,1)
assert.equal((await hit('ai','chat',{messages:[{role:'user',content:'测试'}],enabled:{oa:true,kb:true}})).data.message.content,'测试')
assert.equal((await hit('oa','commit',{action:'withdraw',input:{}})).code,403)
for(const input of [{action:'submit',input:{form_code:'LEAVE',data:{days:1}}},{action:'withdraw',input:{application_no:id,reason:'测试'}}]){
 const n=writes,draft=(await hit('oa','prepare',input)).data
 assert(draft.proof)
 assert.equal((await hit('oa','commit',draft)).code,403)
 const header={'x-yunfan-confirm':'once'}
 assert.equal((await hit('oa','commit',{...draft,input:{...draft.input,reason:'changed'}},header)).code,403)
 assert.equal((await hit('oa','commit',draft,{...header,authorization:'Bearer '+second})).code,403)
 assert.equal(writes,n)
 assert.equal((await hit('oa','commit',draft,header)).code,200)
 assert.equal(writes,n+1)
}
for(let n=1;n<18;n++)assert.equal((await hit('ai','chat',args)).code,200)
assert.equal((await hit('ai','chat',args)).code,429)
assert.equal((await hit('ai','chat',args,{authorization:'Bearer '+second})).code,200)
console.log('PASS: OA-only login, upstream separation, disabled services, secret filtering, burst limits')
console.log('mock checks passed: fixed service keys, HTTP consent, origin, OA, KB, tool restrictions, draft changes, submit & withdraw. No remote requests.')
const evidence=checks({})
evidence.record('yunfan_check',{},calculate({quote_comparison:{amount:100,quantity:3,discount:8}}))
assert.match(evidence.pending(),/折后成交价相差 160 元/)
assert.match(evidence.verify('原价相差 220 元'),/报价差额与核算结果不符/)
evidence.record('weknora_search',{},[{document:'课堂办法.md',content:'> 文件名称：《课堂办法》\n> 状态：现行\n> 文号：云帆财〔2026〕8号'}])
assert.match(evidence.verify('《其他办法》云帆财〔2026〕8号'),/课堂办法/)
const travel={start_date:'2026-10-07',end_date:'2026-10-08',purpose:'测试',destination:'示例',transport_budget:100,lodging_per_night:200,local_transport_budget:30}
const stats={quarter:'2026Q3',rows:[{部门:'测试一',合计:100,预算:90},{部门:'测试二',合计:100,预算:110}],total:{合计:200,预算:200}}
for(const kind of ['xlsx','docx','pptx']){
 const headers={origin:'https://example.test',host:'example.test','content-type':'application/json','x-classroom-http':'accepted'}
 const body=kind==='pptx'?{kind,stats}:{kind,travel}
 const res={setHeader(){},status(n){this.code=n;return this},end(bytes){this.bytes=bytes},json(){}}
 await exportFile({headers,body,method:'POST'},res)
 assert.equal(res.code,401)
 headers.authorization='Bearer '+creds.oa
 await exportFile({headers,body,method:'POST'},res)
 assert.equal(res.code,200)
 assert.equal(res.bytes.subarray(0,2).toString(),'PK')
}
console.log('PASS: account isolation, evidence, quotes, authenticated xlsx/docx/pptx exports')
