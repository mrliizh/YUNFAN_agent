// 仅供宿主消费一次性授权。前端和模型都没有写接口，入参来自服务端复核的同一份核对卡。
import {createHash,randomUUID} from 'node:crypto'
import {mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {findTrip} from './trip.js'
const hash=s=>createHash('sha256').update(s).digest('hex')
const refKey=(who,ref)=>hash(JSON.stringify(['TRAVEL_EXPENSE',who,ref]))
const unknown={kind:'unknown'}
const money=n=>Math.round(Number(n)*100)
const sortedItems=items=>JSON.stringify(items.map(r=>[r.invoice_no,r.invoice_title,r.date,r.type,money(r.amount),Number(r.nights)||0]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))))
const tool=trip=>trip?'yunfan_submit_trip':'yunfan_submit_expense'
const reason=(v,trip)=>'Submit '+(trip?'TRIP':'TRAVEL_EXPENSE')+' · '+v+' · '
export function submitPrompt(card,agent,signal){
  const trip=card.kind==='trip'
  const r=card.body.data.trip_no
  const action=trip?card.origin+' 往返 '+card.city+' 出差申请，'+card.from+' 至 '+card.to+'，'+card.body.data.purpose+'，预算':card.city+'差旅报销，原单 '+r+'，共 '+card.count+' 笔，合计'
  const zh='正式提交到课堂 OA · '+card.who+' · '+action+' '+card.total.toLocaleString('zh-CN')+' 元。预计 '+card.approvers+'。点「允许一次」发出申请，点「拒绝」保留草稿。'
  return {agent,signal,toolName:tool(trip),reason:reason(card.version,trip)+randomUUID(),displayReason:{zh,'zh-CN':zh,en:zh}}
}
export function submitHistory(events,version,exact,trip=false){
  let id,outcome
  for(const e of events){
    const d=e.data
    if(e.type==='approval/asked'&&d.toolName===tool(trip)&&d.reason?.startsWith(reason(version,trip))&&(!exact||d.reason===exact)){
      id=d.id;outcome='unavailable'
    }
    if(e.type==='approval/decided'&&id!=null&&d.id===id){outcome=d.outcome;id=null}
  }
  return outcome
}
async function postOnce(body,signal){
  const key=process.env.YUNFAN_OA_KEY
  if(!key||!['TRAVEL_EXPENSE','TRIP'].includes(body.form_code))throw Error('缺少本人配置或差旅表单')
  const res=await fetch('http://118.24.193.151:8001/api/v1/applications',{
    method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),
    signal:AbortSignal.any([signal,AbortSignal.timeout(15000)]),redirect:'error'
  })
  if(res.status>=500)throw Error('等待回查')
  return res.json()
}
// 用本人列表限定详情范围，回执须与原单、金额及每笔票据相符。仅一个候选时才关联。
export async function findReceipt(read,record,expectedNo){
  const {me,trip,source}=record
  const active=await read('whoami')
  if(active.工号!==me.工号||active.职级!==me.职级)return unknown
  const ref=trip.application_no
  const list=(await read('applications')).applications
  const mine=list.filter(v=>v.form_code==='TRAVEL_EXPENSE'&&v.trip_no===ref)
  if(mine.length!==1)return unknown
  const n=mine[0].application_no
  if(!/^EX-\d+-\d+$/.test(n)||(expectedNo&&n!==expectedNo))return unknown
  const v=await read('applications/'+n)
  const cents=source.items.reduce((s,x)=>s+money(x.amount),0)
  if(v.application_no!==n||v.form_code!=='TRAVEL_EXPENSE'||(v.trip_no??v.data?.trip_no)!==ref||
    (v.data?.trip_no&&v.data.trip_no!==ref)||money(v.amount)!==cents||money(mine[0].amount)!==cents||
    v.status!==mine[0].status||!['审批中','已通过','已驳回','已撤回'].includes(v.status)||
    !Array.isArray(v.data?.items)||sortedItems(v.data.items)!==sortedItems(source.items))return unknown
  const flow=Array.isArray(v.approval_flow)?v.approval_flow:[]
  const current=flow.filter(a=>a.状态==='审批中')
  const person=typeof v.current_approver==='string'?v.current_approver:undefined
  const node=current.length===1?current[0]:undefined
  const approver=person&&node?.审批人&&!person.includes(node.审批人)?undefined:
    person||(node?.审批人?node.审批人+'（'+node.节点+'）':undefined)
  return {kind:'receipt',no:n,total:cents/100,status:v.status,approver,
    date:v.submitted_at,reason:v.status==='已驳回'?v.reject_reason||flow.find(a=>a.状态==='已驳回')?.意见:undefined}
}
export function expenseGateway(dir,read,send=postOnce){
  mkdirSync(dir,{recursive:true,mode:0o700})
  const fileFor=({me,trip,kind,data})=>join(dir,(kind==='trip'?hash(JSON.stringify(['TRIP',me.工号,data.destination,data.start_date,data.end_date])):refKey(me.工号,trip.application_no))+'.json')
  const lookup=file=>{
    try{return JSON.parse(readFileSync(file,'utf8'))}
    catch(e){return e.code==='ENOENT'?null:unknown}
  }
  const save=(file,row)=>{
    const tmp=file+'.'+randomUUID()
    writeFileSync(tmp,JSON.stringify(row),{flag:'wx',mode:0o600,flush:true})
    renameSync(tmp,file)
  }
  async function inspect(record){
    const past=lookup(fileFor(record))
    if(!past)return
    if(past.kind==='blocked'){
      if(past.source===hash(record.source.id))return {kind:'blocked',rules:past.rules}
      return
    }
    try{return await (record.kind==='trip'?findTrip:findReceipt)(read,record,past.no)}catch{return unknown}
  }
  async function commit({card,record,prompt,decision,signal,valid,mark}){
    const trip=record.kind==='trip'
    if(decision!=='allowed-once'||signal.aborted||!valid()||!card.live||!card.ok||!card.active||
       !record.me.工号||!card.version||(card.kind==='trip')!==trip||card.body.form_code!==(trip?'TRIP':'TRAVEL_EXPENSE')||
       (trip?JSON.stringify(card.body.data)!==JSON.stringify(record.data):card.body.data.trip_no!==record.trip.application_no)||
       prompt.toolName!==tool(trip)||!prompt.reason?.startsWith(reason(card.version,trip))||!prompt.reason.slice(reason(card.version,trip).length)||
       submitHistory(record.approvals,card.version,prompt.reason,trip)!=='allowed-once')return
    const file=fileFor(record)
    const past=lookup(file)
    // 只有服务明确返回未生单且本人重新核对后，才可释放旧失败标记。
    if(past?.kind==='blocked'&&past.source!==hash(record.source.id)){
      renameSync(file,file+'.blocked-'+randomUUID())
    }else if(past)return inspect(record)
    const binding={version:card.version,attempt:hash(prompt.reason),source:hash(record.source.id)}
    try{
      writeFileSync(file,JSON.stringify({...binding,kind:'pending'}),{flag:'wx',mode:0o600,flush:true})
    }catch(e){if(e.code==='EEXIST')return unknown;throw e}
    let res
    try{
      mark()
      res=await send(card.body,signal)
    }catch{/* 不确定是否生单，禁止补发请求。 */}
    if(res?.ok===false&&Array.isArray(res.violations)&&res.violations.length){
      const rules=res.violations.map(x=>({rule:x.rule,basis:x.basis,fix:x.fix,title:x.title,detail:x.detail,field:x.field}))
      save(file,{...binding,kind:'blocked',rules})
      return {kind:'blocked',rules}
    }
    const no=res?.application_no
    if(res?.ok===true&&(trip?/^TR-\d+-\d+$/:/^EX-\d+-\d+$/).test(no)&&['审批中','已通过'].includes(res.status)){
      save(file,{...binding,kind:'sent',no,status:res.status})
    }
    return inspect(record)
  }
  return {commit,inspect}
}
