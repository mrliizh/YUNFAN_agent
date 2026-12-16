import { officeDefinition } from './office.js'
import {tripSource} from './trip.js'
import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

export const name='yunfan-write-guard'
export const inject=['tools','agentPresets','subagents']
const prefix='mcp__yunfan_oa__'
export const sets={
  lead:['whoami'].map(s=>prefix+s),
  policy:['weknora_list_knowledge_bases','weknora_search','weknora_read_document'],
  approval:['get_application','get_form_schema','list_forms','list_my_applications','query_expense_stats'].map(s=>prefix+s)
}
const own=['subagent','list_agents','send_message','wait_agent','skill','yunfan_office']
const skills=['yunfan-redlines','yunfan-templates','yunfan-travel']
const hash=x=>createHash('sha256').update(String(x)).digest('hex').slice(0,12)
export function trace(data){
  if (!process.env.DSH_HOME) return
  const path=join(process.env.DSH_HOME,'evidence')
  mkdirSync(path,{recursive:true,mode:0o700})
  appendFileSync(join(path,'events.jsonl'),JSON.stringify({at:new Date().toISOString(),...data})+'\n',{mode:0o600})
}
export const blocked=({name})=>/(?:^|__)(?:submit_application|withdraw_application)$/.test(name)
  ? '云帆正在做只读验证，暂不允许提交或撤回。':undefined
export function enforce(role,exec) {
  if(blocked(exec)) return blocked(exec)
  const n=exec.name, a=exec.arguments||{}
  if(!sets[role]?.includes(n) && !(role==='lead'&&own.includes(n))) return '当前角色没有该工具的权限。'
  if(n==='weknora_search'&&(a.knowledge_ids?.length||/高管|受控|其他员工/.test(a.query))) return '请限定本人授权范围，勿按文档号检索。'
  if(n==='skill'&&!skills.includes(a.name)) return '仅支持云帆课堂技能。'
  if(n==='subagent'&&!['policy','approval'].includes(a.agent_preset)) return '请明确指定 policy 或 approval。'
  if(n===prefix+'query_expense_stats'&&!/^\d{4}Q[1-4]$/.test(a.quarter)) return '先明确要查的季度。'
  if(n===prefix+'get_form_schema'&&!['TRIP','TRAVEL_EXPENSE'].includes(a.form_code)) return '1.0 仅处理出差和差旅报销。'
}
export function unpack(result) {
  if(result.isError) return null
  const v=result.value
  if(v?.structuredContent) return v.structuredContent
  const text=v?.content?.[0]?.text
  if(text) {try{return JSON.parse(text)}catch{return null}}
  return v
}
export const records=new Map()
export const isReport=text=>/季度|[Qq][1-4]|部门|超支|费用分析|费用汇总/.test(text)&&!/我(的|本人)|个人单据|报销单号|申请单号/.test(text)
export function identify(ctx,agent){
  if(!agent) return
  const root=ctx.subagents.rootOf(agent)
  const role=ctx.agentPresets.composedPreset(agent.ctx)
  if(role==='lead' ? root!==agent : root===agent) return
  if(ctx.agentPresets.composedPreset(root.ctx)!=='lead') return
  return {root,role,task:hash(root.session.id),session:hash(agent.session.id)}
}
export function recordOf(root){
  if(!records.has(root.session.id)) records.set(root.session.id,{applications:new Map(),details:new Map(),stats:new Map(),docs:[],skills:new Set()})
  return records.get(root.session.id)
}
function installMask(ctx,role) {
  let clear, changing=false, prev=''
  function update(){
    if(changing)return
    changing=true
    try{
      const have=new Set(ctx.tools.getAll().map(t=>t.name))
      const allow=[...sets[role],...(role==='lead'?own:[])].filter(n=>have.has(n))
      if(clear && prev===allow.join(','))return
      const old=clear
      clear=ctx.tools.restrict({allow})
      prev=allow.join(',')
      old?.()
    }finally{changing=false}
  }
  update()
  ctx.on('tools/change',update)
}
export function apply(ctx,config={}) {
  if(config.role) {
    installMask(ctx,config.role)
    return
  }
  if (ctx.tools.register) ctx.tools.register(officeDefinition(exec=>recordOf(identify(ctx,exec.agent).root)))
  ctx.tools.guard(exec=>{
    if(blocked(exec))return blocked(exec)
    const caller=identify(ctx,exec.agent)
    if(!caller)return '缺少已绑定的云帆会话。'
    const state=recordOf(caller.root)
    if(caller.role==='approval'&&state.report&&exec.name!==prefix+'query_expense_stats')return '本次仅分析部门费用，只能查询季度汇总。'
    if(exec.name===prefix+'get_application'&&!state.applications.has(exec.arguments.application_no))return '请先查询本人单据列表，仅允许读取列表中的申请。'
    if(exec.name.startsWith(prefix)&&exec.name!==prefix+'whoami'&&!state.me)return '请主任务先验证本人身份。'
    return enforce(caller.role,exec)
  })
  ctx.on('tools/pre-execute',(exec,next)=>{
    const reason=blocked(exec)
    return reason?{kind:'deny',reason}:next()
  })
  const limits=new Map()
  ctx.on('session/event',(session,e)=>{
    if(e.type==='user/message'&&e.data.source?.kind==='user'){
      const state=recordOf({session})
      state.intent=tripSource([e])||state.intent
      state.report=isReport(e.data.content.filter(t=>t.type==='text').map(t=>t.text).join(''))
      state.stats.clear()
    }
    if(e.type==='turn/end'){
      const limit=limits.get(session.id)
      limit?.clear?.()
      limits.delete(session.id)
    }
  })
  ctx.on('tools/result',(exec,res)=>{
    const id=identify(ctx,exec.agent)
    if(!id)return
    const {task,root,session,role}=id
    const state=recordOf(root),n=exec.name,v=unpack(res),a=exec.arguments
    if(role==='policy'&&sets.policy.includes(n)){
      const sid=exec.agent.session.id
      const count=limits.get(sid)||{calls:0,read:0}
      limits.set(sid,count)
      count.calls++
      if(n==='weknora_read_document'&&v?.content&&!v.has_more&&!v.truncated)count.read++
      if(!count.clear && (count.read>=3||count.calls>=8)) count.clear=exec.agent.ctx.tools.restrict({allow:[]})
    }
    if(n===prefix+'whoami'){
      if(!v?.工号 || state.me&&state.me.工号!==v.工号)records.delete(root.session.id)
      if(v?.工号)recordOf(root).me=v
    }
    if(n===prefix+'list_my_applications'&&Array.isArray(v?.applications)){
      state.applications=new Map(v.applications.map(x=>[x.application_no,x]))
    }
    if(n===prefix+'get_application'&&v?.application_no===a.application_no)state.details.set(v.application_no,v)
    if(n===prefix+'query_expense_stats'&&Array.isArray(v?.rows))state.stats.set(a.quarter,v)
    if(n===prefix+'get_form_schema'&&v?.fields)state.schema=v
    if(n==='weknora_read_document'&&v?.content)state.docs.push({title:v.title,content:v.content})
    if(n==='skill'&&!res.isError)state.skills.add(a.name)
    trace({task,session,role,tool:n,attempt:hash(exec.callId),success:!res.isError,
      ...(n==='skill'&&skills.includes(a?.name)?{skill:a.name}:{}),...(n==='subagent'&&sets[a?.agent_preset]?{delegate:a.agent_preset}:{}),
      ...(n==='weknora_read_document'&&v?.content?{document:hash(v.knowledge_id),chars:v.content.length}:{}),
      ...(v?.application_no?{receipt:hash(v.application_no),status:v.status}:{}),
      ...(res.isError?{code:res.error?.code}:{} )})
  })
}
