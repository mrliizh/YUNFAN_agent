import {randomUUID} from 'node:crypto'
import {approvalIssue,discountApproval,quoteGapIssue} from './discount.js'

const oa='mcp__yunfan_oa__'
const personal=new Set([oa+'list_my_applications',oa+'get_application'])
const normalize=s=>s.replace(/\s+/gu,'')
const refPattern=/云帆[\u4e00-\u9fa5]{1,6}\s*〔\s*\d{4}\s*〕\s*\d{1,5}\s*号/u
function unpack(res){
  if(!res || res.isError)return
  const v=res.value
  if(v?.structuredContent)return v.structuredContent
  if(typeof v?.content?.[0]?.text==='string'){
    try{return JSON.parse(v.content[0].text)}catch{return}
  }
  return v
}
export function identified(v){
  return !!v && (v.ok===undefined || v.ok===true) && !v.error &&
    typeof v.工号==='string' && v.工号.trim().length>0
}

// 只解析文件头元数据，不把正文中引用的另一条文号、命中排名或历史手册当作出处。
export function addSources(index,value){
  const hits=Array.isArray(value?.results)?value.results:
    typeof value?.content==='string'?[{document:value.title,content:value.content}]:[]
  for(const h of hits){
    if(typeof h?.content!=='string'||typeof h.document!=='string')continue
    const header=h.content.split(/^##\s/mu,1)[0].slice(0,800)
    const field=k=>header.match(new RegExp('^>\\s*'+k+'[：:]\\s*([^\\r\\n]+)','mu'))?.[1].trim()
    const title=field('文件名称')?.match(/^《([^《》]+)》$/u)?.[1]
    const no=field('文号')
    if(field('状态')!=='现行'||!title||!no||no.match(refPattern)?.[0]!==no)continue
    if(!/^[\p{Script=Han}A-Za-z\d ０-９（）·、\-()]{2,60}$/u.test(title))continue
    if(normalize(title)!==normalize(h.document.replace(/\.md$/i,'').replace(/^《|》$/gu,'')))continue
    const id=normalize(no)
    if(index.has(id)&&index.get(id)!==title)index.set(id,null)
    else index.set(id,title)
  }
}
export function conflicts(text,index){
  const out=new Map()
  for(const line of text.split(/[\n。；;]/u)){
    const marks=[...line.matchAll(new RegExp(refPattern.source,'gu'))]
    const names=[...line.matchAll(/《([^《》\n]{1,80})》/gu)]
    for(const m of marks){
      const no=normalize(m[0]), title=index.get(no)
      if(!title)continue
      // 只核验与文号紧邻的书名。两列标题不可跨行推断。
      const before=names.filter(x=>x.index+x[0].length<=m.index).at(-1)
      const after=names.find(x=>x.index>m.index)
      const adjacent=s=>/^[\s*（）()【】、，,:：|`-]{0,13}$/u.test(s)
      const tag=before&&adjacent(line.slice(before.index+before[0].length,m.index))?before:
        after&&adjacent(line.slice(m.index+m[0].length,after.index))?after:null
      if(tag&&normalize(tag[1])!==normalize(title))out.set(no,title)
    }
  }
  return [...out].map(([n,t])=>'《'+t+'》'+n)
}
const evidence=text=>({id:randomUUID(),role:'user',source:{kind:'yunfan-citation'},content:[{type:'text',text}]})
const state=()=>({ok:false,index:new Map(),pending:new Set(),seen:new Set(),reply:'',correcting:false,wrote:false})
const approval=t=>discountApproval(t?.discountForm,t?.comparison?.折扣,t?.identity)
const quoteIssue=(value,t)=>quoteGapIssue(value,t?.comparison)??approvalIssue(value,t?.comparison,approval(t))
export function install(ctx){
  const bySession=new WeakMap()
  const get=a=>a?.session&&bySession.get(a.session)
  ctx.on('session/event',(session,e)=>{
    if(e.type==='turn/start'||(e.type==='user/message'&&e.data?.source?.kind==='user'))bySession.set(session,state())
    if(e.type==='turn/end')bySession.delete(session)
    if(e.type==='assistant/message'){
      const t=bySession.get(session)
      if(t)t.reply=(e.data.message?.content??[]).filter(x=>x.type==='text').map(x=>x.text).join('\n')
    }
  })
  const denial=exec=>{
    const t=get(exec.agent)
    if(t?.correcting)return '仅校正答复，不能调用工具。'
    if(exec.name==='ask_user_question')return quoteIssue(JSON.stringify(exec.arguments),t)
    if(personal.has(exec.name)&&!t?.ok)return '本轮尚未成功核实本人。先单独调用 whoami，成功后再查询本人单据。'
  }
  ctx.tools.guard?.(denial)
  ctx.on('tools/result',(exec,res)=>{
    const t=get(exec.agent)
    if(!t)return
    if(exec.name==='yunfan_check'&&(exec.arguments?.quote_comparison||exec.arguments?.quote)){
      let data=unpack(res)
      if(typeof data==='string'){
        try{data=JSON.parse(data)}catch{data=undefined}
      }
      t.comparison=data?.报价对比
    }
    if(exec.name===oa+'whoami'){
      if(!t.pending.delete(exec.callId))return
      const person=unpack(res)
      t.ok=identified(person)&&t.pending.size===0
      t.identity=t.ok?person:undefined
    }
    if(exec.name===oa+'get_form_schema'&&exec.arguments?.form_code==='DISCOUNT'){
      t.discountForm=unpack(res)
      t.checkedDiscount=true
    }
    if(!res?.isError&&(exec.name==='weknora_search'||exec.name==='weknora_read_document'))addSources(t.index,unpack(res))
  })
  ctx.on('agent/pre-step',async ({agent},next)=>{
    const decision=await next()
    const t=get(agent)
    if(decision?.kind!=='enter'||!t||t.correcting)return decision
    const lines=[]
    for(const [no,title] of t.index){
      if(t.seen.has(no))continue
      t.seen.add(no)
      lines.push(title?'《'+title+'》'+no:no+' 标题存在冲突，不能据此引用')
    }
    const extra=[]
    if(lines.length)extra.push(evidence('本轮知识库文号与原题名，引用时按原文配对，只用与结论相关的条款。\n'+lines.join('\n')))
    if(t.comparison){
      const note=approval(t)?.note??(t.checkedDiscount?
        '本轮未核实完整的折扣分档。只比较金额并澄清计价单位，审批层级待核实。':
        '试算结果只有金额。请先用 get_form_schema 查 DISCOUNT 表单，再说明折扣审批依据，不能按总价推断。')
      if(note!==t.lastApprovalNote){
        t.lastApprovalNote=note
        extra.push(evidence(note+' 单价和整单两种方案的金额都已试算。待本人选择的是计价单位，选定后还需单独核对最终报价。'))
      }
    }
    return extra.length?{...decision,messages:[...decision.messages,...extra]}:decision
  })
  ctx.on('agent/turn-stopping',({agent,signal})=>{
    const t=get(agent)
    if(!t||t.wrote||t.correcting||signal?.aborted)return
    const fixes=conflicts(t.reply,t.index)
    const issue=t.comparison&&quoteIssue(t.reply,t)
    if(fixes.length||issue){
      t.correcting=true
      const guidance=fixes.length?'前一答复的书名和本轮检索文号不一致。请按原题名更正。\n'+fixes.join('\n'):''
      agent.inject(evidence([guidance,issue,'给出一份简短更正版，保留已核实的事实和待用户选择的问题，不调用工具，不办理业务。'].filter(Boolean).join('\n')))
    }
  })
  return exec=>{
    const denied=denial(exec)
    if(denied)return {kind:'deny',reason:denied}
    const t=get(exec.agent)
    if(t&&exec.name===oa+'whoami'){
      t.ok=false
      t.identity=undefined
      t.pending.add(exec.callId)
    }
    if(t&&/(?:^|__)(submit|withdraw)_application$/.test(exec.name))t.wrote=true
  }
}
