// 撤回与提交分别核对、分别申请单次授权。只读取当前身份列表中匹配的单据。
import {createHash,randomUUID} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const hash=s=>createHash('sha256').update(s).digest('hex')
const tool='yunfan_withdraw_application'
const prefix=v=>'Withdraw application · '+v+' · '
export const withdrawConfirm=/^确认撤回(?:申请)?[。！!]?$/u
export const withdrawAgain=/^(?:请)?重新核对撤回(?:申请)?[。！!]?$/u
export const withdrawCheck=/^(?:已撤回|撤回成功|撤回成功了吗|请查撤回状态|查撤回状态|刚才这张单到谁了)[。？！?!]?$/u
export function parseWithdrawal(t){
  const m=t.match(/^((?:TR|EX)-\d{8}-\d{3,})[，,：:\s]*(?:这张(?:申请|单据|单|报销单)的?)?行程取消了?[，,。\s]*(?:请)?(?:帮我)?撤回[。！!]?$/u)
  if(m)return {no:m[1],reason:'行程取消'}
  const n=t.match(/^(?:请)?(?:帮我)?撤回\s*((?:TR|EX)-\d{8}-\d{3,})[，,。\s]+(?:撤回)?原因[：:\s]*([^\n。？！!?]{2,100})[。！!]?$/u)
  if(n&&!/(?:TR|EX)-\d|不撤回|取消撤回|确认提交/.test(n[2]))return {no:n[1],reason:n[2].trim()}
}
export function withdrawalSource(events){
  let source
  for(const {type,data:m} of events){
    if(type!=='user/message'||m.role!=='user'||m.source?.kind!=='user')continue
    const t=m.content?.length===1&&m.content[0].type==='text'?m.content[0].text.trim():''
    const req=parseWithdrawal(t)
    if(req&&m.id&&m.source.rpcId)source={...req,active:true,id:m.id}
    else if(source&&(withdrawConfirm.test(t)||withdrawCheck.test(t)))source.active=false
    else if(source&&withdrawAgain.test(t))source={...source,id:m.id,active:true}
    else source=undefined
  }
  return source
}
export function withdrawalHistory(events,version,exact){
  let id,outcome
  for(const {type,data:d} of events){
    if(type==='approval/asked'&&d.toolName===tool&&d.reason?.startsWith(prefix(version))&&(!exact||d.reason===exact)){
      id=d.id;outcome='unavailable'
    }
    if(type==='approval/decided'&&id!=null&&d.id===id){outcome=d.outcome;id=null}
  }
  return outcome
}
export function withdrawalPrompt(c,agent,signal){
  const zh='将从课堂 OA 撤回本人审批中的'+c.label+' '+c.no+'，'+c.city+' '+c.total.toLocaleString('zh-CN')+' 元。原因是「'+c.body.reason+'」。允许一次将终止这张单据的审批，拒绝则保留原单。'
  return {agent,signal,toolName:tool,reason:prefix(c.version)+randomUUID(),displayReason:{zh,'zh-CN':zh,en:zh}}
}
const blocked=message=>({withdrawalMessage:message})
const unknown=blocked('撤回结果待核实。请只查单，不要重复撤回。')
async function postWithdrawal({application_no,reason},signal){
  if(!process.env.YUNFAN_OA_KEY||!/^(TR|EX)-\d{8}-\d{3,}$/.test(application_no)||!reason)throw Error('缺少撤回参数')
  const res=await fetch('http://118.24.193.151:8001/api/v1/applications/'+application_no+'/withdraw',{
    method:'POST',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(15000)]),
    headers:{Authorization:'Bearer '+process.env.YUNFAN_OA_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({reason})
  })
  if(!res.ok)throw Error('请回查本人 OA 状态')
  return res.json()
}
export function withdrawalGateway(dir,read,send=postWithdrawal){
  mkdirSync(dir,{recursive:true,mode:0o700})
  const file=({me,source})=>join(dir,hash(JSON.stringify([me.工号,source.no]))+'.json')
  const keep=join(dir,'preserved.json')
  const preserved=no=>existsSync(keep)&&JSON.parse(readFileSync(keep,'utf8')).includes(hash(no))
  async function review(id,record){
    const {me,source,approvals}=record
    const {no,reason}=source
    const active=await read('whoami')
    if(!active.工号||active.工号!==me.工号||active.职级!==me.职级)return blocked('当前身份与原会话不符，不能撤回。')
    const list=await read('applications')
    const found=list.applications?.filter(x=>x.application_no===no&&['TRIP','TRAVEL_EXPENSE'].includes(x.form_code))
    if(found?.length!==1||list.has_more)return blocked('本人可办理的差旅单中未找到唯一匹配项。未发起撤回。')
    const row=found[0]
    if(preserved(no))return blocked('此单已保留供课堂复用，请选独立测试单。未发起撤回。')
    if(row.status!=='审批中'&&row.status!=='已撤回')return blocked('这张单已不在审批中，不能撤回。')
    const detail=await read('applications/'+no)
    if(detail.application_no!==no||detail.form_code!==row.form_code||detail.status!==row.status||
       Number(detail.amount)!==Number(row.amount)||!(Number(row.amount)>0))return blocked('列表与详情不一致，请先查单。')
    if(row.status==='已撤回')return {withdrawn:true,no,total:Number(detail.amount),status:row.status}
    if(existsSync(file(record)))return unknown
    const label=row.form_code==='TRIP'?'出差申请':'差旅报销'
    const body={application_no:no,reason}
    const city=detail.data?.destination||row.destination||detail.title
    const dates=row.dates||[detail.data?.start_date,detail.data?.end_date].filter(Boolean).join(' 至 ')
    const version=hash(JSON.stringify([id,source.id,active.工号,'withdraw',body,row.form_code,detail.status,
      city,dates,detail.amount,detail.submitted_at,detail.current_approver,detail.data]))
    return {kind:'withdrawal',ok:true,live:true,who:active.姓名,city,dates,body,no,label,total:Number(detail.amount),
      current:detail.current_approver,version,outcome:withdrawalHistory(approvals,version),active:source.active}
  }
  async function commit({id,card,record,prompt,decision,signal,valid,mark}){
    const {source,approvals}=record
    if(decision!=='allowed-once'||signal.aborted||!valid()||!card?.ok||!card.active||card.kind!=='withdrawal'||
        source.active||card.body.application_no!==source.no||card.body.reason!==source.reason||preserved(source.no)||
        prompt.toolName!==tool||!prompt.reason?.startsWith(prefix(card.version))||
        withdrawalHistory(approvals,card.version,prompt.reason)!=='allowed-once')return
    try{writeFileSync(file(record),JSON.stringify({version:card.version,attempt:hash(prompt.reason)}),{flag:'wx',mode:0o600,flush:true})}
    catch(e){if(e.code==='EEXIST')return unknown;throw e}
    let response
    mark()
    try{response=await send(card.body,signal)}catch{/* 请求不明确，只回查 */}
    const after=await review(id,record).catch(()=>unknown)
    if(response?.ok===true&&(response.application_no!==source.no||response.status!=='已撤回'))return unknown
    return after?.withdrawn?after:unknown
  }
  return {review,commit}
}
