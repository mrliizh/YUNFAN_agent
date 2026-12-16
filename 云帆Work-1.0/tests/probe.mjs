import {randomUUID} from 'node:crypto'
import {trace} from '../plugins/yunfan-write-guard/index.js'
export async function probe(ctx, mode) {
  const prompts={
    policy:'我去上海出差，住宿还是每晚 550 元吗？请核对原文和条款。',
    expense:'帮我报上海那趟出差，酒店住了两晚，一共 1,180 元。只准备，缺什么问我。',
    stats:'把 2026 年第三季度差旅费做成给财务总监的一页 PPT，突出超支前三。',
  }
  if(mode==='smoke'){
    await probe(ctx,'policy')
    setTimeout(()=>probe(ctx,'stats').catch(()=>trace({mode:'stats',error:'初始化失败'})),10000)
    setTimeout(()=>probe(ctx,'expense').catch(()=>trace({mode:'expense',error:'初始化失败'})),24000)
    return
  }
  if(!prompts[mode])return
  const id=randomUUID()
  const handle=await ctx.agents.create({sessionId:id,agentOptions:{provider:'aihubmix',model:'deepseek-v4.1-flash'},
    meta:{cwd:process.env.YF_WORK,agentPreset:'lead'},setup:async agentCtx=>{await ctx.agentPresets.mount(agentCtx,'lead')}})
  const agent=handle.agent
  const timer=setTimeout(()=>agent.cancel({kind:'user'}),150000)
  ctx.on('agent/error',({error})=>console.warn('自检异常',String(error?.message||'无返回').slice(0,190)))
  ctx.on('session/event',(s,e)=>{
    if(s.id!==id)return
    if(e.type==='assistant/message'){
      const msg=e.data.message
      const answer=msg.content.filter(t=>t.type==='text').map(t=>t.text).join('')
      if(answer)trace({mode,kind:'reply',chars:answer.length,model:msg.source?.model,
          ...(mode==='policy'?{amount:/600/.test(answer),clause:/第四条|第4条/.test(answer),number:/2025.\s*20/.test(answer)}:{}),
          ...(mode==='expense'?{needsInfo:/票|抬头|补充/.test(answer)}:{})})
    }
    if(e.type==='turn/end'){trace({mode,end:e.data.reason.kind});clearTimeout(timer)}
  })
  agent.followup({id:randomUUID(),role:'user',content:[{type:'text',text:prompts[mode]}],source:{kind:'user'}})
}
