// 结构化差旅意图取自本人消息。价格和审批档位取自同一任务已读的现行原文。
import {createHash} from 'node:crypto'
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const day=86400000
const dateOf=t=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date(t))
const iso=t=>new Date(t).toISOString().slice(0,10)
const weekday=c=>'一二三四五六日'.indexOf(c.replace('天','日'))
export const again=/^(?:请)?重新(?:展示|列出|核对)(?:刚才的)?(?:出差申请|出差预算|行程|预算)(?:给我核对)?[。！!]?$/u
export const redo=/^(?:请)?重新生成(?:行程和预算|文件|办公文件)[。！!]?$/u
// 本人反馈只用于回查。该消息既不能确认草稿，也不能当成 OA 的成功回执。
export const receiptQuery=/^(?:(?:已经|已)?提交(?:成功|了)|已提交|提交成功了吗|(?:请问)?(?:刚才|刚提交的)?这张(?:报销|出差)?单(?:到谁了|到哪了|谁在审批|现在什么状态))[。？！?!]?$/u
const plain=m=>m.content?.length===1&&m.content[0].type==='text'?m.content[0].text.trim():''
function dates(text,time){
  const absolute=text.match(/(\d{4}-\d\d-\d\d)\s*(?:至|到)\s*(\d{4}-\d\d-\d\d)/)
  if(absolute&&absolute.slice(1).every(s=>Number.isFinite(Date.parse(s))&&iso(Date.parse(s))===s))return absolute.slice(1)
  const rel=text.match(/(本|这|下)周([一二三四五六日天])\s*(?:到|至)\s*(?:周)?([一二三四五六日天])/)
  if(!rel||!Number.isFinite(time))return
  const from=Date.parse(dateOf(time)),monday=from-((new Date(from).getUTCDay()+6)%7)*day+(rel[1]==='下'?7:0)*day
  return [iso(monday+weekday(rel[2])*day),iso(monday+weekday(rel[3])*day)]
}
export function tripSource(events){
  let source
  for(const e of events){
    const m=e.data
    if(e.type!=='user/message'||m.role!=='user'||m.source?.kind!=='user')continue
    const t=plain(m)
    if(source&&(/^(确认提交|确认提交出差申请)[。！!]?$/u.test(t)||receiptQuery.test(t)||redo.test(t))){source.active=false;continue}
    if(source&&(again.test(t)||/^请重新列出刚才的明细给我核对。?$/.test(t))){source={...source,id:m.id,active:true};continue}
    source=undefined
    if(!/申请/.test(t)||!/往返/.test(t)||!m.id||/不申请|不要|取消|撤回|暂不|改为|改成|[0-9,，]+\s*元|头等舱|商务舱|超标|仅供参考|举例/.test(t))continue
    const flight=t.match(/从([\p{Script=Han}]{2,8}?)(?:乘飞机去|飞往|飞|坐高铁到|乘高铁去)([\p{Script=Han}]{2,8}?)(?:出差)?(?=[，,。\s])/u)
    const meeting=t.match(/(拜访|走访)([^，,。\s]{2,28}?)(谈|洽谈|商谈|沟通|讨论|协商)([^，,。\s]{1,36})/u)
    const span=dates(t,e.time)
    if(!flight||!meeting||!span||span[1]<=span[0]||!/(经济舱|高铁)/.test(t))continue
    const mode=/高铁/.test(flight[0])?'高铁':'飞机'
    if((mode==='飞机')!==t.includes('经济舱')||t.match(/往返/g)?.length!==1)continue
    source={id:m.id,active:true,origin:flight[1],city:flight[2],from:span[0],to:span[1],purpose:meeting[0],target:meeting[2],mode,
      files:/Excel/i.test(t)&&/Word/i.test(t),manager:t.includes('主管')}
  }
  return source
}
export function tripRecord(source,me,children,approvals,lodging){
  if(!source||!lodging||me.常驻城市!==source.origin)return
  const schema=children.approval.find(r=>r.name==='mcp__yunfan_oa__get_form_schema'&&r.value?.form_code==='TRIP')
  const list=children.approval.find(r=>r.name==='mcp__yunfan_oa__list_my_applications'&&Array.isArray(r.value?.applications))
  if(!schema||!list)return
  const doc=children.policy.filter(r=>r.name==='weknora_read_document'&&r.text.startsWith('Document 差旅费用标准与出差申请规定 ')&&r.text.includes('状态：现行')&&r.text.includes('第八条')&&r.text.includes('附表')).at(-1)?.text
  if(!doc)return
  const docNo=doc.match(/文号：([^\n]+)/)?.[1]?.trim()
  const table=doc.split('## 附表').at(-1).split('\n').filter(x=>x.startsWith('|')).map(x=>x.split('|').map(s=>s.trim()))
  const price=table[0]?.indexOf(source.mode==='飞机'?'飞机经济舱':'高铁二等座')
  const route=table.filter(r=>r[1]===source.origin+'-'+source.city||r[1]===source.city+'-'+source.origin)
  const fare=route.length===1?Number(route[0][price]):0
  const local=Number(doc.match(/市内交通费每人每日上限 (\d+) 元/)?.[1])
  const limits=[...doc.matchAll(/^- 预算合计 (\d+) 元及以下：直属主管/gm)].map(m=>Number(m[1]))
  const nights=(Date.parse(source.to)-Date.parse(source.from))/day
  if(!docNo||limits.length!==2||limits[1]<=limits[0]||![local,fare,nights,lodging.lodgingLimit].every(n=>Number.isSafeInteger(n)&&n>0)||nights>90)return
  const data={destination:source.city,start_date:source.from,end_date:source.to,purpose:source.purpose,visit_target:source.target,
    transport_mode:source.mode,transport_budget:fare*2,lodging_per_night:lodging.lodgingLimit,nights,local_transport_budget:local*(nights+1)}
  const total=data.transport_budget+data.lodging_per_night*nights+data.local_transport_budget
  const roles=['直属主管',...(total>limits[0]?['部门负责人']:[]),...(total>limits[1]?['分管副总裁']:[])]
  const tier=doc.split('\n').find(l=>l.startsWith('- ')&&l.includes('城市：')&&l.includes(source.city))?.split('：')[0].slice(2)
  const basis='《差旅费用标准与出差申请规定》'+docNo+'，第四至六条及附表'
  return {kind:'trip',source,me,approvals,data,total,basis,fare,local,roles,tier}
}
export function sameRoute(item,data){
  if(item.form_code!=='TRIP'||item.destination!==data.destination)return false
  const parts=String(item.dates||'').match(/\d{4}-\d{2}-\d{2}/g)
  return !parts||parts.length!==2||parts[0]<=data.end_date&&parts[1]>=data.start_date
}
export async function calculateTrip(id,record,read,today=dateOf(Date.now())){
  const {me,source,data,roles,total,basis,local,fare,tier}=record
  const active=await read('whoami')
  if(!active.工号||['工号','职级','常驻城市','部门','姓名'].some(k=>active[k]!==me[k]))return
  const [schema,list]=await Promise.all([read('forms/TRIP'),read('applications')])
  if(schema.form_code!=='TRIP'||!Array.isArray(list.applications)||list.has_more||!Array.isArray(schema.fields))return
  if(!schema.fields.find(f=>f.key==='transport_mode')?.options?.includes(data.transport_mode)||
    schema.fields.some(f=>f.required&&!data[f.key])||Object.keys(data).some(k=>!schema.fields.some(f=>f.key===k)))return {invalid:['出差表单字段发生变化']}
  if(!(data.start_date>today))return {invalid:['出发日期至少须为明天']}
  const matches=list.applications.filter(x=>['已通过','审批中'].includes(x.status)&&sameRoute(x,data))
  if(matches.length)return {existing:matches.map(x=>({no:x.application_no,dates:x.dates,status:x.status,total:x.amount})),city:data.destination}
  const approvers=roles.every(k=>active[k])?roles.map(k=>k+' '+active[k].split(/[（(]/)[0]).join(' → '):'待核实'
  const body={form_code:'TRIP',data}
  const version=hash([active.工号,id,source.id,source.origin,body,total,basis,approvers,today])
  return {kind:'trip',body,total,version,ok:true,active:source.active,who:active.姓名,origin:source.origin,city:source.city,
    from:source.from,to:source.to,approvers,basis,tier,fare,local,count:3,byType:{往返交通:data.transport_budget,住宿:data.lodging_per_night*data.nights,市内交通:data.local_transport_budget}}
}
export async function findTrip(read,record,expectedNo){
  const {me,data,total}=record
  const unknown={kind:'unknown'}
  const active=await read('whoami')
  if(active.工号!==me.工号||active.职级!==me.职级)return unknown
  const list=(await read('applications')).applications.filter(x=>sameRoute(x,data)&&(!expectedNo||expectedNo===x.application_no))
  if(list.length!==1||!/^TR-\d+-\d+$/.test(list[0].application_no))return unknown
  const no=list[0].application_no,v=await read('applications/'+no)
  if(v.application_no!==no||v.form_code!=='TRIP'||v.status!==list[0].status||Number(v.amount)!==total||Number(list[0].amount)!==total||
    !['审批中','已通过','已驳回','已撤回'].includes(v.status)||Object.keys(data).some(k=>typeof data[k]==='number'?Number(v.data?.[k])!==data[k]:v.data?.[k]!==data[k]))return unknown
  const flow=Array.isArray(v.approval_flow)?v.approval_flow:[]
  const chain=flow.map(x=>[x.节点,x.审批人,x.状态].filter(Boolean).join(' ')).join(' → ')
  const brief=me.姓名+'拟于'+data.start_date+'至'+data.end_date+'赴'+data.destination+data.purpose+'，预算合计'+total.toLocaleString('zh-CN')+'元，单号'+no+'。'+(v.status==='审批中'?'请在 OA 审批。':'请查阅。')
  return {kind:'receipt',form:'TRIP',no,total,status:v.status,approver:v.current_approver,chain,date:v.submitted_at,
    brief:record.source.manager&&brief.length<=120?brief:undefined}
}
