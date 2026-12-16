import {createHash,randomUUID} from 'node:crypto'
import {checkExpense} from './expense.js'
import {submitPrompt,submitHistory} from './submission.js'
import {tripSource,tripRecord,calculateTrip,again,redo,receiptQuery as statusRequest} from './trip.js'
import {generateTrip,tripFiles} from './trip-files.js'
import {parseWithdrawal,withdrawalSource,withdrawalPrompt,withdrawConfirm,withdrawAgain,withdrawCheck} from './withdrawal.js'
const hash=s=>createHash('sha256').update(s).digest('hex')
const asText=m=>m?.content?.filter(c=>c.type==='text').map(c=>c.text).join('\n')||''
const fromUser=m=>m?.role==='user'&&m.source?.kind==='user'
const sameDay=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date())
const resetRequest=/^(请)?(重新|再次)(列出|展示|核对)(刚才的|这份|当前)?(报销)?(明细|清单)(给我核对)?[。！!]?$/u
const confirm=/^确认提交(?:出差申请)?[。！!]?$/u
const amount=x=>x.toLocaleString('zh-CN',{maximumFractionDigits:2})
const digits={'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9}
const number=s=>Number(s)||digits[s]
const money='(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?'
const lineMoney=new RegExp('('+money+')\\s*元(?:[，,。]|$)')
export function readBills(text){
  const title=text.match(/抬头(?:均为|都是|为|是)\s*[「“"']([^」”"'\n]+)[」”"']/)?.[1]
  if(!title)return
  const items=[]
  for(const line of text.split('\n')){
    const date=line.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0]
    const ticket=line.match(/(?:发票号|行程单号|票号)[：:\s]*([A-Za-z0-9-]+)(?=[，,。；;\s]|$)/)?.[1]
    if(!date&&!ticket&&!/\d+\s*元/.test(line))continue
    const value=line.match(lineMoney)?.[1]
    const types=[/高铁|火车|飞机|机票|城市间交通/,/酒店|住宿/,/打车|市内交通|出租车/].map((r,i)=>r.test(line)?['城市间交通','住宿','市内交通'][i]:null).filter(Boolean)
    if(!date||!ticket||!value||types.length!==1||line.match(/\d+\s*元/g)?.length!==1||line.match(/票号|行程单号/g)?.length!==1)return
    const item={type:types[0],date,amount:Number(value.replaceAll(',','')),invoice_no:ticket,invoice_title:title}
    if(item.type==='住宿')item.nights=number(line.match(/(\d+|[一二两三四五六七八九])\s*晚/)?.[1])
    items.push(item)
  }
  const count=number(text.match(/(\d+|[一二两三四五六七八九])\s*张(?:课堂|模拟|报销|发票|票据)/)?.[1])
  if(items.length&&(!count||count===items.length))return items
}
export function draftSource(events){
  let source
  for(const e of events){
    if(e.type!=='user/message'||!fromUser(e.data))continue
    const text=asText(e.data).trim()
    const items=readBills(text)
    if(items){source={items,seq:e.seq,text,id:e.data.id,active:true};continue}
    if(!source)continue
    if(confirm.test(text)||retry.test(text)){source.active=false;continue}
    if(statusRequest.test(text)){source.active=false;continue}
    if(resetRequest.test(text)){
      // 仅保留同一任务中本次核对前的真实演练记录。重列本身不构成确认。
      source={...source,active:true,id:e.data.id,previous:[...(source.previous||[]),source.id]}
      continue
    }
    const edit=text.match(/^(?:把)?第(\d+|[一二两三四五六七八九])(笔|天)(?:的)?(打车|车费|住宿|酒店|高铁)?(?:费)?(?:金额)?改(?:为|成)\s*([\d,]+(?:\.\d{1,2})?)\s*元[。]?$/)
    if(edit){
      const index=number(edit[1])-1
      let row
      if(edit[2]==='笔')row=source.items[index]
      else if(['打车','车费'].includes(edit[3])){
        const start=Math.min(...source.items.map(r=>Date.parse(r.date)))
        const candidates=source.items.filter(r=>r.type==='市内交通'&&Date.parse(r.date)===start+index*86400000)
        if(candidates.length===1)row=candidates[0]
      }
      if(row&&(!edit[3]||row.type===({'打车':'市内交通','车费':'市内交通','住宿':'住宿','酒店':'住宿','高铁':'城市间交通'})[edit[3]])){
        row.amount=Number(edit[4].replaceAll(',',''))
        source.active=true;source.id=e.data.id
        continue
      }
    }
    // 未识别的补充材料不能落回旧版授权。
    source=undefined
  }
  return source
}
export function results(events){
  const calls=new Map(),out=[]
  for(const e of events){
    if(e.type==='tool/call')calls.set(e.data.callId,e.data.name)
    if(e.type!=='tool/result')continue
    const msg=e.data.message,name=calls.get(msg.toolCallId)
    if(!name||msg.isError)continue
    const text=asText(msg)
    let value
    try{value=JSON.parse(text)}catch{}
    out.push({name,text,value})
  }
  return out
}
const oa='mcp__yunfan_oa__'
export function policyEvidence(history,me,city){
  const doc=history.filter(r=>r.name==='weknora_read_document'&&r.text.startsWith('Document ')&&r.text.includes('第四条')&&r.text.includes('住宿标准')&&r.text.includes('现行')).at(-1)?.text
  if(!doc)return
  const tier=doc.split('\n').map(s=>s.match(/^- (一线城市|二线城市|其他城市)：(.+)。/))
    .find(m=>m&&m[2].split(/[、，]/).some(v=>v.trim().replace(/^包括/,'')===city))?.[1]
  const rank=Number(me.职级?.slice(1))
  const row=doc.split('\n').find(line=>{
    const range=line.match(/^- P(\d+)(?:[–—-]P(\d+)| (及以下))：/)
    return range&&rank>=(range[3]?1:+range[1])&&rank<=+(range[2]||range[1])
  })
  if(!tier||!row)return
  const lodgingLimit=Number(row.split(tier+'每晚 ')[1]?.match(/^(\d+) 元/)?.[1])
  const routes=history.filter(r=>r.name==='weknora_search'||r.name==='weknora_read_document').map(r=>r.text).join('\n')
  const threshold=Number(routes.match(/报销合计 (\d+) 元及以下：直属主管 → 财务审核/)?.[1])
  if(lodgingLimit>0)return {lodgingLimit,threshold}
}
async function logFor(ctx,id){
  const live=ctx.sessions.get(id)
  if(live)return {header:live.header,events:await live.readEvents(live.inheritedEventCount)}
  const h=await ctx.sessionPersistence.open(id,'read')
  try{return {header:h.header,events:(await h.read(h.inheritedEventCount)).events}}finally{await h.close()}
}
export async function evidence(ctx,id){
  const {header,events}=await logFor(ctx,id)
  if(header.agentPreset!=='lead'||header.parentSession||header.cwd!==process.env.YF_WORK)return
  const withdrawal=withdrawalSource(events)
  const source=withdrawal||draftSource(events)||tripSource(events)
  if(!source)return
  const me=results(events).filter(r=>r.name===oa+'whoami').at(-1)?.value
  if(!me?.工号)return
  const delegates=new Set(events.filter(e=>e.type==='user/message'&&e.data.source?.kind==='subagent-settled').map(e=>e.data.source.senderSessionId))
  const children={approval:[],policy:[]}
  for(const child of delegates){
    const {header:h,events:es}=await logFor(ctx,child)
    if(h.parentSession!==id||h.cwd!==header.cwd||!['approval','policy'].includes(h.agentPreset))continue
    children[h.agentPreset].push(...results(es))
  }
  const rows=children.approval
  if(withdrawal){
    if(!rows.some(r=>r.name===oa+'list_my_applications'&&Array.isArray(r.value?.applications)))return
    return {kind:'withdrawal',source,me,approvals:events.filter(e=>e.type==='approval/asked'||e.type==='approval/decided')}
  }
  if(!source.items){
    const record=tripRecord(source,me,children,events.filter(e=>e.type==='approval/asked'||e.type==='approval/decided'),policyEvidence(children.policy,me,source.city))
    if(record){
      const generated=events.filter(e=>e.type==='tool/call'&&e.data.name==='yunfan_office')
      record.dateWarning=generated.some(e=>{
        try{const a=JSON.parse(e.data.arguments);return a.trip&&a.trip.destination===source.city&&(a.trip.start_date!==source.from||a.trip.end_date!==source.to)}catch{return false}
      })
    }
    return record
  }
  if(!rows.some(r=>r.name===oa+'get_form_schema'&&r.value?.form_code==='TRAVEL_EXPENSE'))return
  const trips=new Map()
  for(const r of rows){
    const v=r.value
    if(r.name!==oa+'get_application'||v?.form_code!=='TRIP'||v.status!=='已通过'||!v.data?.destination)continue
    if(!rows.some(x=>x.name===oa+'list_my_applications'&&x.value?.applications?.some(a=>a.application_no===v.application_no&&a.reimbursed===false)))continue
    if(!source.items.every(x=>x.date>=v.data.start_date&&x.date<=v.data.end_date))continue
    if(!source.text.includes(v.data.destination)&&!source.text.includes(v.application_no))continue
    trips.set(v.application_no,v)
  }
  if(trips.size!==1)return
  const trip=[...trips.values()][0], policy=policyEvidence(children.policy,me,trip.data.destination)
  if(!policy)return
  const stated=events.filter(e=>e.seq>source.seq&&e.type==='assistant/message').map(e=>asText(e.data.message).replaceAll('*','')
    .match(/(?:^|\n)\s*(?:总计|合计)[：:\s]*([0-9,]+(?:\.\d+)?)\s*元/)).filter(Boolean).at(-1)
  return {source,me,trip,policy,approvals:events.filter(e=>e.type==='approval/asked'||e.type==='approval/decided'),stated:stated?Number(stated[1].replaceAll(',','')):undefined}
}
export async function oaRead(path){
  if(!process.env.YUNFAN_OA_KEY||!/^((whoami|applications|forms\/(TRIP|TRAVEL_EXPENSE))|applications\/(TR|EX)-\d+-\d+)$/.test(path))throw Error('无效的只读请求')
  const r=await fetch('http://118.24.193.151:8001/api/v1/'+path,{method:'GET',headers:{Authorization:'Bearer '+process.env.YUNFAN_OA_KEY},signal:AbortSignal.timeout(10000),redirect:'error'})
  if(!r.ok)throw Error('未能复核 OA')
  return r.json()
}
export async function calculate(id,record,read=oaRead,today=sameDay()){
  if(record.kind==='trip')return calculateTrip(id,record,read,today)
  const {source,me,trip,policy,stated}=record
  const active=await read('whoami')
  if(!active.工号||active.工号!==me.工号||active.职级!==me.职级)return
  const ref=trip.application_no
  const [schema,list]=await Promise.all([read('forms/TRAVEL_EXPENSE'),read('applications')])
  if(!list.applications?.some(a=>a.application_no===ref&&a.form_code==='TRIP'))return
  const live=await read('applications/'+ref)
  if(['start_date','end_date','destination','purpose'].some(k=>live.data?.[k]!==trip.data[k]))return
  const data={trip_no:ref,items:source.items}
  const checked=checkExpense({schema,mine:list.applications,trip:live,data,today,level:active.职级,lodgingLimit:policy.lodgingLimit})
  if(!checked.ok){
    const invalid=[...new Set(checked.errors.map(e=>e.code))]
    const warnings=[]
    for(const {code,field} of checked.errors){
      if(code!=='R-TRV-02')continue
      const item=data.items[field.match(/^items\[(\d+)\]\.amount$/)?.[1]]
      const limit=policy.lodgingLimit
      if(!item||!Number.isFinite(limit)||limit<=0){
        warnings.push('未核实住宿标准，请先查阅适用的差旅制度。')
        continue
      }
      warnings.push('住宿 '+item.nights+' 晚共 '+amount(item.amount)+' 元，平均每晚 '+amount(item.amount/item.nights)+' 元，超过每晚 '+amount(limit)+' 元的标准。未核实事前超标审批，请核对审批单号。票据金额已保留。')
    }
    return {invalid,...(warnings.length?{warnings}:{})}
  }
  const body={form_code:'TRAVEL_EXPENSE',data}
  const approvers=policy.threshold&&active.直属主管?['直属主管 '+active.直属主管.split(/[（(]/)[0],...(checked.total>policy.threshold?['部门负责人']:[]),'财务审核'].join(' → '):'待核实'
  const versionFor=key=>hash(JSON.stringify([active.工号,id,key,body,live.data.purpose,approvers,today]))
  const version=versionFor(source.id)
  const rehearsed=source.previous?.some(key=>approvalHistory(record.approvals||[],versionFor(key))==='rejected')||false
  return {active:source.active,version,body,who:active.姓名,city:live.data.destination,from:live.data.start_date,to:live.data.end_date,
    purpose:live.data.purpose,approvers,stated,rehearsed,...checked}
}

// 只读演练只核验真实平台决定。旧许可、取消、关窗都不构成 OA 写入授权。
const retry=/^已核对 ([\d,]+(?:\.\d+)?) 元，重新演练拒绝（不提交）$/
const viewOf=version=>version.slice(0,12)
export function approvalHistory(events,version){
  const requested=new Set()
  let outcome
  for(const {type,data} of events){
    if(type==='approval/asked'&&data.toolName==='yunfan_review_expense'&&data.reason==='Review only · '+viewOf(version)){
      requested.add(data.id)
      outcome='unavailable'
    }
    if(type==='approval/decided'&&requested.delete(data.id))outcome=data.outcome
  }
  return outcome
}
export function canAsk(messages,ticket,current,now=Date.now()){
  const input=messages.filter(fromUser)
  if(input.length!==1||!input[0].source.rpcId||input[0].content.length!==1||input[0].content[0].type!=='text'||
     !ticket||!(now<ticket.expires)||!current?.ok||current.approvers==='待核实'||current.version!==ticket.version)return false
  const text=asText(input[0]).trim()
  if(current.kind==='withdrawal')return ticket.mode==='withdraw'&&current.active&&current.live&&!current.outcome&&withdrawConfirm.test(text)
  if(current.kind!=='trip'&&text.includes('出差申请'))return false
  if(ticket.mode==='retry'){
    return !!current.outcome&&current.outcome!=='rejected'&&current.outcome===ticket.outcome&&
      retry.exec(text)?.[1]===amount(current.total)
  }
  return (ticket.mode==='submit')===!!current.live&&!current.outcome&&current.active&&confirm.test(text)
}
export function nativePrompt(current,agent,signal){
  const zh='请用鼠标点「拒绝」，不要按回车。'+current.city+'差旅报销共 '+current.count+' 笔，合计 '+amount(current.total)+' 元。仅演练，任何选择都不写入 OA。'
  return {agent,signal,toolName:'yunfan_review_expense',reason:'Review only · '+viewOf(current.version),
    displayReason:{zh,'zh-CN':zh,en:'Click Reject, not Enter. This is a read-only test. No OA submission.'}}
}
export function presentCard(card,now=Date.now()){
  if(!card?.ok||card.approvers==='待核实'||card.outcome==='rejected')return
  const common={version:card.version,expires:now+15*60000}
  if(card.kind==='withdrawal')return card.active&&!card.outcome?{...common,mode:'withdraw'}:undefined
  if(card.live)return card.active&&!card.outcome?{...common,mode:'submit'}:undefined
  if(card.outcome)return {...common,mode:'retry',outcome:card.outcome}
  if(card.active)return {...common,mode:'initial'}
}
export function installReview(ctx,trace,reader=oaRead,gateway,withdrawals){
  const displayed=new Map(),waiting=new Set(),consumed=new Set(),cache=new Map(),notices=new Map()
  const fetchOne=async id=>{
    const record=await evidence(ctx,id)
    if(!record)return
    if(record.kind==='withdrawal')return withdrawals?.review(id,record)
    const receipt=await gateway?.inspect(record)
    const trip=record.kind==='trip'
    if(receipt){
      if(trip&&receipt.kind==='receipt'&&record.source.files)receipt.files=tripFiles(id,record,receipt.no)
      return {receipt}
    }
    const card=await calculate(id,record,reader)
    if(card?.ok){
      if(trip){
        if(!gateway)return
        card.dateWarning=record.dateWarning
        if(record.source.files)card.files=tripFiles(id,record)
        card.brief=record.source.manager?card.who+'拟于'+card.from+'至'+card.to+'赴'+card.city+record.data.purpose+'，预算合计'+amount(card.total)+'元。申请单号待生成，提交后请在 OA 审批。':undefined
      }
      card.live=!!gateway&&(trip||card.rehearsed)
      card.outcome=card.live?submitHistory(record.approvals,card.version,undefined,trip):approvalHistory(record.approvals,card.version)
    }
    return card
  }
  const route=ctx.connection.fetch.register({path:'/api/yunfan/review',methods:['GET'],requestBody:'buffered',fetch:async req=>{
    const json=data=>new Response(JSON.stringify(data),{headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}})
    const id=new URL(req.url,'http://localhost').searchParams.get('session')
    if(!id||!/^[a-z0-9_-]{8,128}$/i.test(id)||!ctx.sessions.get(id))return json({ok:false})
    const task=hash(id).slice(0,12)
    try{
      const live=ctx.sessions.get(id)
      const key=live.seq
      const capable=new URL(req.url,'http://localhost').searchParams.get('ui')
      if(waiting.has(id))return json({ok:false,pending:true})
      const prev=cache.get(id)
      if(prev&&prev.seq===key&&prev.capable===capable&&prev.until>Date.now())return json(prev.view)
      const card=await fetchOne(id)
      if(ctx.sessions.get(id)!==live||live.seq!==key||waiting.has(id))return json({ok:false})
      const view=card||{ok:false}
      // 旧版页面只知道演练。必须先显示含正式提交提示的新版核对卡。
      if(card?.kind==='withdrawal'&&capable!=='travel-v4')return json({ok:false,offline:true})
      if(card?.live&&!['travel-v4','travel-v3'].includes(capable)&&(card.kind==='trip'||capable!=='expense-v2'))return json({ok:false,offline:true})
      const ticket=presentCard(card)
      if(ticket){
        if(displayed.get(id)?.version!==card.version)trace({task,stage:card.kind==='withdrawal'?'withdraw-review':card.kind==='trip'?'trip-review':'review',version:viewOf(card.version),count:card.count,total:card.total,stated:card.stated})
        displayed.set(id,ticket)
        if(ticket.mode==='retry')view.retryText='已核对 '+amount(card.total)+' 元，重新演练拒绝（不提交）'
      }else displayed.delete(id)
      if(notices.has(id))view.notice=notices.get(id)
      cache.set(id,{seq:key,capable,until:Date.now()+(view.receipt?15000:60000),view})
      return json(view)
    }catch(e){displayed.delete(id);trace({task,stage:'review-error',name:e?.name||'Error'});return json({ok:false,offline:true})}
  }})
  ctx.on('dispose',()=>route?.())
  // 即使模型末条回复超时，只用已核对的同任务原文、本人意图和实时表单交付草稿。
  if(gateway)ctx.on('session/event',(session,e)=>{
    if(e.type!=='turn/end'||session.header.agentPreset!=='lead'||session.header.parentSession)return
    const id=session.id,seq=session.seq
    void (async()=>{
      const r=await evidence(ctx,id)
      if(r?.kind!=='trip'||!r.source.files||!r.source.active||await gateway.inspect(r))return
      const card=await calculate(id,r,reader)
      if(!card?.ok||session.seq!==seq||ctx.sessions.get(id)!==session)return
      await generateTrip(id,r,undefined,AbortSignal.timeout(60000))
      cache.delete(id)
    })().catch(()=>trace({task:hash(id).slice(0,12),stage:'trip-files',outcome:'error'}))
  })
  ctx.on('agent/pre-step',async ({agent,messages,signal,step},next)=>{
    const result=await next()
    if(result.kind!=='enter'||agent.session.header.agentPreset!=='lead'||agent.session.header.parentSession)return result
    const input=messages.filter(fromUser)
    if(input.length===0)return result
    const id=agent.session.id,task=hash(id).slice(0,12)
    const ticket=displayed.get(id)
    displayed.delete(id);cache.delete(id);notices.delete(id)
    const line=asText(input[0]).trim()
    const withdrawIntent=withdrawals&&parseWithdrawal(line)
    const command=withdrawIntent||withdrawConfirm.test(line)||withdrawAgain.test(line)||withdrawCheck.test(line)||retry.test(line)||confirm.test(line)||resetRequest.test(line)||statusRequest.test(line)||again.test(line)||redo.test(line)
    // 对完整票据先用分为单位复算。只将服务端复核值交给模型，不让模型重新计算。
    if(!command||step!==1||messages.length!==1||input[0].content.length!==1){
      const summary=verifiedAmounts(input[0])
      if(!summary)return result
      return {...result,messages:[...result.messages,{role:'user',id:randomUUID(),source:{kind:'yunfan-review'},content:[{type:'text',text:summary}]}]}
    }
    const live=agent.session
    if(withdrawIntent){
      const prev=await evidence(ctx,id).catch(()=>undefined)
      if(!prev)return result
      live.append('user/message',input[0],{surfaceOp:'append'})
      return {...result,messages:[]}
    }
    const current=await fetchOne(id).catch(()=>undefined)
    if(redo.test(line)){
      const record=await evidence(ctx,id)
      if(record?.kind!=='trip'||!record.source.files||(!current?.ok&&current?.receipt?.form!=='TRIP'))return result
      live.append('user/message',input[0],{surfaceOp:'append'})
      waiting.add(id)
      try{
        await generateTrip(id,record,current.receipt?.no,signal)
        trace({task,stage:'trip-files',outcome:'ready'})
      }catch{trace({task,stage:'trip-files',outcome:'error'})}
      finally{waiting.delete(id);cache.delete(id)}
      return {...result,messages:[]}
    }
    if(current?.invalid&&confirm.test(line)){
      live.append('user/message',input[0],{surfaceOp:'append'})
      displayed.delete(id)
      cache.delete(id)
      return {...result,messages:[]}
    }
    if(!current?.ok&&!current?.receipt&&!current?.withdrawn&&!current?.withdrawalMessage&&!retry.test(line)&&!ticket)return result
    const requestId=input[0].source.rpcId
    const accept=!!requestId&&!consumed.has(id+':'+requestId)&&!waiting.has(id)&&canAsk(messages,ticket,current)
    // 只入账真实的本人消息。授权结果占用独立的系统卡片，不再交给模型编写二次解释。
    live.append('user/message',input[0],{surfaceOp:'append'})
    if(requestId)consumed.add(id+':'+requestId)
    if(withdrawAgain.test(line)||withdrawCheck.test(line)||current?.withdrawn||current?.withdrawalMessage||resetRequest.test(line)||again.test(line)||statusRequest.test(line)||current?.receipt){
      cache.delete(id)
      return {...result,messages:[]}
    }
    if(!accept||signal.aborted){
      notices.set(id,'本次没有发起授权。请在核对卡中查看最新状态。')
      return {...result,messages:[]}
    }
    waiting.add(id)
    let writes=0
    try{
      const version=viewOf(current.version)
      const trip=current.kind==='trip',withdraw=current.kind==='withdrawal',kind=withdraw?'withdraw':trip?'trip':'expense'
      trace({task,stage:withdraw?'withdraw-confirmed':trip?'trip-confirmed':'review-confirmed',version,total:current.total,attempt:hash(requestId).slice(0,12)})
      const limit=AbortSignal.any([signal,AbortSignal.timeout(5*60000)])
      const prompt=withdraw?withdrawalPrompt(current,agent,limit):current.live?submitPrompt(current,agent,limit):nativePrompt(current,agent,limit)
      const outcome=await ctx.approval.request(prompt)
      if(!current.live){
        trace({task,stage:'review-decided',version,outcome,writes:0})
      }else{
        trace({task,stage:withdraw?'withdraw-decided':trip?'trip-decided':'submit-decided',version,outcome})
        if(outcome==='allowed-once'&&!limit.aborted){
          // 弹窗期间可能发生账号、单据、票据或日期变动。旧授权对此一律无效。
          const seq=live.seq
          const record=await evidence(ctx,id)
          const fresh=record&&(withdraw?(record.kind==='withdrawal'&&await withdrawals.review(id,record)):await calculate(id,record,reader))
          const valid=()=>ctx.sessions.get(id)===live&&live.seq===seq&&Date.now()<ticket.expires&&
            fresh?.ok&&(withdraw?fresh.kind==='withdrawal':trip?fresh.kind==='trip':fresh.rehearsed)&&fresh.version===current.version&&record.source.active===false&&
            JSON.stringify(fresh.body)===JSON.stringify(current.body)&&!limit.aborted
          const receipt=valid()&&await (withdraw?withdrawals:gateway).commit({id,card:current,record,prompt,decision:outcome,signal:limit,valid,
            mark:()=>{writes=1;trace({task,stage:kind+'-request',version,writes})}})
          if(!receipt)notices.set(id,'授权或明细已失效，本次未发出申请。请重新核对。')
          trace({task,stage:kind+'-result',version,outcome:receipt?.withdrawn?'withdrawn':receipt?.kind||(writes?'unknown':'expired'),writes})
          if(trip&&receipt?.kind==='receipt'&&record.source.files){
            try{
              await generateTrip(id,record,receipt.no,signal)
              trace({task,stage:'trip-files',version,outcome:'ready'})
            }catch{trace({task,stage:'trip-files',version,outcome:'error'})}
          }
        }else trace({task,stage:kind+'-result',version,outcome,writes:0})
      }
    }catch{
      notices.set(id,writes?'提交结果待核实，请先查单，勿重复提交。':'未能复核本次授权，没有提交。请重新核对。')
      trace({task,stage:'review-error',outcome:writes?'unknown':'unavailable',writes})
    }finally{waiting.delete(id);cache.delete(id);displayed.delete(id)}
    return {...result,messages:[]}
  })
}
export function verifiedAmounts(message){
  const items=readBills(asText(message))
  if(!items?.length)return
  const groups=new Map()
  let total=0
  for(const row of items){
    const n=Math.round(row.amount*100)
    if(!Number.isSafeInteger(n)||n<=0)return
    groups.set(row.type,(groups.get(row.type)||0)+n)
    total+=n
  }
  if(!Number.isSafeInteger(total))return
  return '逐笔加总已完成。共 '+items.length+' 笔，'+[...groups].map(([k,v])=>k+' '+amount(v/100)+' 元').join('，')+'，合计 '+amount(total/100)+' 元。此为金额计算结果，合规另行核对。照录上述数字，不能把历史合计错误归因于票据。'
}
