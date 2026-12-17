import {createHash,createHmac} from 'node:crypto'
import {requestFor} from '../lib/agent.js'
import {calculate,review} from '../public/office.js'

// Browsers authenticate with OA only. Service secrets stay on this server.
import {oa,profile,requireOA} from '../lib/identity.js'
import {release} from '../public/version.js'
const kb='http://118.24.193.151:8002/api/v1'
const ai='https://aihubmix.com/v1'
const serviceNames={ai:'AIHubMix',oa:'课堂 OA',kb:'知识库'}
const codes=new Set(['TRIP','TRAVEL_EXPENSE','DISCOUNT','COUPON','LEAVE','SEAL'])
const num=/^[A-Z]{2}-\d{8}-\d{3,10}$/
const ident=/^[0-9a-zA-Z_-]{4,128}$/
const isObj=x=>x&&typeof x==='object'&&!Array.isArray(x)
const validText=(s,n)=>typeof s==='string'&&s.trim()&&s.length<=n
const assert=(ok,msg='请求格式不正确。',status=400)=>{if(!ok)throw {safe:msg,status}}
const unknown='结果待核实。请到「我的单据」刷新查看，不要再次提交或撤回。'
function sharedServices(){
 const ai=process.env.AIHUBMIX_API_KEY?.trim()
 const kb=process.env.YUNFAN_KB_KEY?.trim()
 return {
  ai:/^sk-[A-Za-z0-9._~-]{8,}$/.test(ai||'')?ai:null,
  kb:kb&&kb!==ai&&/^[!-~]{8,512}$/.test(kb)&&!/^yf_/i.test(kb)?kb:null
 }
}
function clean(v,secrets){
 let body=JSON.stringify(v,(k,x)=>/(?:key|token|secret|password|authorization|credentials|cookie|^url|^env)$/i.test(k)&&k!=='key'?undefined:x)
 for(const secret of secrets)if(secret)body=body.replaceAll(secret,'***')
 return JSON.parse(body.replace(/(?:yf_|sk-|wk-)[A-Za-z0-9._~-]{10,}/gi,'***'))
}
// Per-instance burst control only. Persistent spend limits belong at the model provider.
const bursts=new Map()
function limitChat(person){
 const now=Date.now()
 for(const [id,slot] of bursts)if(slot.end<=now)bursts.delete(id)
 const id=createHash('sha256').update(person.工号).digest('hex')
 const slot=bursts.get(id)||{count:0,end:now+60000}
 assert(slot.count<18,'本分钟模型请求较多，请稍后再试。',429)
 slot.count++
 bursts.set(id,slot)
}
async function run(body,headers,key,shared) {
 const {op,args:a={}}=body
 assert(isObj(a))
 const service=op==='chat'?'ai':['libraries','documents','search','read'].includes(op)?'kb':'oa'
 assert(headers['x-yunfan-service']===service,'请求类型不匹配，请刷新页面。')
 requireOA(key,headers)
 const serialized=JSON.stringify(a)
 assert(!serialized.includes(key)&&!/(?:yf_|sk-|wk-)[A-Za-z0-9_-]{10,}/i.test(serialized),'请勿在业务内容中填写密钥。')
 const me=()=>profile(key,headers)
 // Revalidate even when the caller sends an old session or invokes the API directly.
 const user=service==='oa'?null:await me()
 const credential=service==='oa'?key:shared[service]
 assert(credential,serviceNames[service]+' 尚未开通，请联系站点管理员。',503)
 const call=async(path,data,writing=false)=>{
  const url=({ai,oa,kb})[service]+path
  const auth=service==='kb'?{'X-API-Key':credential}:{Authorization:'Bearer '+credential}
  let response,j
  try{
   response=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(service==='ai'?74000:18000),
    headers:{...auth,Accept:'application/json','Content-Type':'application/json'},method:data?'POST':'GET',body:data?JSON.stringify(data):undefined})
   if(![401,403,429].includes(response.status))j=await response.json()
  }catch{assert(false,writing?unknown:serviceNames[service]+' 暂时无法连接，请检查服务或稍后重试。',502)}
  if([401,403].includes(response.status)){
   if(service==='oa')assert(false,'OA 登录已失效，请重新登录。',401)
   assert(false,serviceNames[service]+' 授权不可用，请联系站点管理员。',503)
  }
  if(response.status===429)assert(false,writing?unknown:'请求过于频繁，请稍后再试。',429)
  if(writing&&Array.isArray(j?.violations)&&j.violations.length) return {ok:false,violations:j.violations}
  assert(response.ok&&isObj(j)&&!j.error&&j.ok!==false&&j.success!==false,writing?unknown:
    serviceNames[service]+' 请求未成功（'+response.status+'），请检查权限、服务状态或模型可用额度。',502)
  return j
 }
 const list=async()=>{const r=await call('/applications');assert(Array.isArray(r.applications),'单据列表不可用。',502);return r.applications}
 const detail=async no=>{assert(num.test(no));const r=await call('/applications/'+no);assert(r.application_no===no&&r.status,'未查到匹配的单据。');return r}
 const libraries=async()=>{const r=await call('/knowledge-bases');assert(Array.isArray(r.data),'未能获取知识库。',502);return r.data.map(x=>({id:x.id,name:x.name}))}
 switch(op){
  case 'login':return {person:await me(),services:{ai:!!shared.ai,kb:!!shared.kb}}
  case 'chat':{
   assert(Array.isArray(a.messages)&&a.messages.some(m=>m?.role==='user'&&validText(m.content,8000)))
   let request
   try{request=requestFor({messages:a.messages,model:a.model,enabled:{oa:true,kb:!!shared.kb}})}
   catch{assert(false,'请检查消息内容，或新建任务再试。')}
   limitChat(user)
   const r=await call('/chat/completions',request),m=r.choices?.[0]?.message
   assert(m&&(m.content||m.tool_calls?.length),'模型未返回有效答复，请检查模型权限。',502)
   return {message:{role:'assistant',content:m.content??null,...(m.tool_calls?.length?{tool_calls:m.tool_calls,reasoning_content:m.reasoning_content}: {})},tokens:r.usage?.total_tokens}
  }
  case 'me':return me()
  case 'forms':return (await call('/forms')).forms
  case 'schema':assert(codes.has(a.form_code));return call('/forms/'+a.form_code)
  case 'list':await me();return list()
  case 'detail':{
   const no=a.application_no
   await me()
   assert((await list()).some(x=>x.application_no===no),'本人列表中未找到该单据。',403)
   return detail(no)
  }
  case 'stats':{
   assert(/^20\d\dQ[1-4]$/.test(a.quarter))
   await me()
   const s=await call('/expense-stats?quarter='+a.quarter)
   const r=calculate({rows:s.rows}).费用分析
   assert(s.total?.合计===r.实际合计&&s.total?.预算===r.预算合计,'统计原表总额与明细不符，暂停生成报表。')
   assert((s.unit||'元')==='元'&&[a.quarter,a.quarter.slice(0,4)+'年第'+a.quarter[5]+'季度'].includes(String(s.quarter).replace(/\s/g,'')),'请核对季度或单位。')
   return {quarter:a.quarter,source:s.source,rows:s.rows,total:s.total,核算:r}
  }
  case 'libraries':return libraries()
  case 'documents':{
   assert(ident.test(a.id))
   const r=await call('/knowledge-bases/'+a.id+'/knowledge?page=1&page_size=100')
   return r.data.map(x=>({id:x.id,title:x.title,status:x.parse_status}))
  }
  case 'read':{
   assert(ident.test(a.knowledge_id))
   const r=await call('/chunks/'+a.knowledge_id+'?page=1&page_size=100')
   return r.data.sort((x,y)=>x.chunk_index-y.chunk_index).map(x=>x.content).join('\n').slice(0,48000)
  }
  case 'search':{
   assert(validText(a.query,500))
   const ids=(await libraries()).filter(x=>!/(历史|废止)/.test(x.name)).map(x=>x.id)
   assert(ids.length,'暂无可检索的现行知识库。')
   const r=await call('/knowledge-search',{query:a.query,knowledge_base_ids:ids})
   return r.data.slice(0,8).map(x=>({knowledge_id:x.knowledge_id,document:x.knowledge_title||x.knowledge_filename,content:String(x.content||'').slice(0,1850)}))
  }
  case 'prepare':
  case 'commit':{
   const {action,input}=a
   assert(['submit','withdraw'].includes(action)&&isObj(input)&&JSON.stringify(input).length<16000)
   const person=await me()
   const issue=(ts)=>createHmac('sha256',key).update(JSON.stringify([ts,action,input,person.工号])).digest('hex')
   if(op==='commit'){
    assert(headers['x-yunfan-confirm']==='once'&&Number.isSafeInteger(a.time)&&Date.now()>=a.time&&Date.now()-a.time<300000&&issue(a.time)===a.proof,'核对内容有变化或已过期，请重新起草。',403)
   }
   const all=await list()
   let path,payload,summary
   if(action==='withdraw'){
    assert(num.test(input.application_no)&&validText(input.reason,500),'请填写单号和撤回原因。')
    assert(all.some(x=>x.application_no===input.application_no&&x.status==='审批中'),'仅可撤回本人审批中的单据。')
    const doc=await detail(input.application_no)
    assert(doc.status==='审批中','当前状态无法撤回。')
    path='/applications/'+doc.application_no+'/withdraw'
    payload={reason:input.reason}
    summary=[doc.title,doc.amount!=null?'金额　'+doc.amount+' 元':'',review({name:'withdraw_application',arguments:input})].filter(Boolean).join('\n')
   }else{
    const {form_code:code,data}=input
    assert(codes.has(code)&&isObj(data),'表单不完整。')
    const f=await call('/forms/'+code),schema=f.fields?f:f.form||f.schema
    assert(Array.isArray(schema?.fields),'无法核实实时表单。')
    for(const field of schema.fields)if(field.required)assert(data[field.key]!=null&&String(data[field.key]).trim(),'还需填写'+field.label)
    assert(Object.keys(data).every(k=>schema.fields.some(f=>f.key===k)),'提交内容含有表单之外的字段。')
    const active=all.filter(x=>['审批中','已通过'].includes(x.status)&&x.form_code===code)
    if(code==='TRIP'){
     const days=calculate({start_date:data.start_date,end_date:data.end_date}).期间
     assert(days.跨夜数>=0&&(data.nights==null||days.跨夜数===data.nights),'请核对出行日期与晚数。')
     for(const x of active.slice(0,40)){
      const d=x.data|| (await detail(x.application_no)).data
      assert(!(d?.start_date===data.start_date&&d?.destination===data.destination),'已有同程单据，请在「我的单据」核实后沿用。')
     }
    }
    if(code==='TRAVEL_EXPENSE'){
     assert(all.some(x=>x.application_no===data.trip_no&&x.status==='已通过'&&x.form_code==='TRIP'),'需关联本人已通过的出差单。')
     const src=await detail(data.trip_no)
     assert(!src.reimbursed&&Array.isArray(data.items)&&data.items.length,'请检查是否已报销及票据是否齐全。')
     for(const x of active.slice(0,40))assert((x.data||(await detail(x.application_no)).data)?.trip_no!==data.trip_no,'该行程已有报销，请勿重复提交。')
    }
    let quote=''
    if(code==='DISCOUNT'){
     let amount
     try{amount=calculate({quote:data}).报价}catch{assert(false,'报价不完整，请核对原价与折扣。')}
     assert(validText(data.customer_name,200)&&validText(data.product,200),'请核对客户和产品。')
     quote='原价合计 '+amount.原价+' 元，'+amount.折扣+' 折，成交总价 '+amount.成交价+' 元。\n'
    }
    summary=quote+review({name:'submit_application',arguments:{form_code:code,data}})
    assert(!summary.includes('无法核算'),'无法核算，先核对金额与明细。')
    path='/applications'
    payload={form_code:code,data}
   }
   const time=Date.now()
   if(op==='prepare')return {action,input,summary,person:person.姓名,time,proof:issue(time)}
   assert(a.summary===summary,'单据或内容发生变化，请重新核对。')
   const result=await call(path,payload,true)
   if(result.violations?.length)return result
   assert(result.ok===true&&num.test(result.application_no)&&result.status&&
    (action!=='withdraw'||(result.status==='已撤回'&&result.application_no===input.application_no)),unknown,502)
   return {ok:true,application_no:result.application_no,status:result.status,amount:result.amount,approval_chain:result.approval_chain}
  }
  default:assert(false)
 }
}
export default async function handler(req,res) {
 res.setHeader('Cache-Control','private, no-store')
 if(req.method==='GET'){
  const shared=sharedServices()
  return res.status(200).json({service:'yunfan-work',version:release,mode:'OA',servicesConfigured:!!(shared.ai&&shared.kb)})
 }
 try{
  const h=req.headers
  assert(req.method==='POST'&&h['content-type']?.startsWith('application/json'),'仅接受 JSON。',405)
  assert(h.origin&&h.origin==='https://'+h.host,'请从云帆工作台操作。',403)
  const key=(h.authorization||'').match(/^Bearer ([!-~]{8,512})$/)?.[1]
  assert(key,'请配置本人密钥。',401)
  const body=req.body
  assert(isObj(body)&&JSON.stringify(body).length<250000)
  const shared=sharedServices()
  const data=await run(body,h,key,shared)
  return res.status(200).json({data:clean(data,[key,shared.ai,shared.kb])})
 }catch(e){return res.status(e?.safe?e.status:502).json({error:e?.safe||'服务响应异常，请先核对连接与单据状态。'})}
}
