// 仅统计本项目 dsh 已记录的元数据。不会导出对话、票号、原始参数、文件内容或凭证。
import fs from 'node:fs'
import zlib from 'node:zlib'
import {createHash} from 'node:crypto'
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,12)
const records=fs.readFileSync('home/evidence/events.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s))
const sessions=[]
for (const file of fs.readdirSync('home/sessions',{recursive:true}).filter(n=>n.endsWith('.jsonl.zstd'))){
  let all
  try{all=zlib.zstdDecompressSync(fs.readFileSync('home/sessions/'+file)).toString('utf8').trim().split('\n').map(l=>JSON.parse(l))}catch{continue}
  const [meta,...events]=all
  const end=events.at(-1)
  const replies=events.filter(e=>e.type==='assistant/message')
  const statusQueries=events.filter(e=>e.type==='user/message'&&e.data.source?.kind==='user'&&
    e.data.content?.some(c=>c.type==='text'&&/^刚才这张单到谁了[？?。]?$/.test(c.text.trim()))).length
  sessions.push({id:hash(meta.id),parent:meta.parentSession?hash(meta.parentSession):null,role:meta.agentPreset,started:meta.createdAt,
    statusQueries,
    end:end?.time??meta.createdAt,completed:end?.type==='turn/end'&&end.data.reason.kind==='completed',
    tokens:replies.reduce((s,r)=>s+(r.data.usage?.totalTokens||0),0), retries:events.filter(e=>e.type==='llm/retry').length,
    approvals:events.filter(e=>e.type==='approval/decided').map(e=>e.data.outcome),
    calls:events.filter(e=>e.type==='tool/call').length})
}
const out=['# 云帆 Work 1.0 · 脱敏联调记录','','每个任务按主会话归集子任务，时间含等待和重试。按模型返回的 totalTokens 求和，未返回的用量没有计入。费用未提供。会话结束仅代表模型停止生成，是否通过以进度表为准。','']
for (const root of sessions.filter(t=>!t.parent).sort((a,b)=>a.started-b.started)){
  const tree=sessions.filter(s=>s===root||s.parent===root.id)
  const events=records.filter(t=>t.task===root.id)
  const requests=events.filter(t=>t.stage==='expense-request')
  const receipts=events.filter(t=>t.stage==='expense-result'&&t.outcome==='receipt')
  out.push('## '+root.id+' · '+new Date(root.started).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}),'',
    '本次'+(root.completed?'结束':'未正常结束或仍在运行')+'，记录跨度 '+((Math.max(...tree.map(s=>s.end))-root.started)/1000).toFixed(1)+' 秒，共 '+tree.reduce((s,v)=>s+v.tokens,0).toLocaleString('en-US')+' tokens，模型重试 '+tree.reduce((s,v)=>s+v.retries,0)+' 次。','',
    '| 会话 | 角色 | 工具调用 | 授权结果 |','|---|---|---:|---|',...tree.map(s=>'| '+s.id+' | '+s.role+' | '+s.calls+' | '+(s.approvals.join('、')||'无')+' |'),'',
    ...events.filter(t=>t.tool).map(t=>'- '+t.role+' · '+t.tool.replace('mcp__yunfan_oa__','')+(t.delegate?' → '+t.delegate:'')+(t.skill?' · '+t.skill:'')+(t.document?' · 原文 '+t.chars+' 字符':'')+(t.receipt?' · '+t.receipt+' · '+t.status:'')+' · '+(t.success?'成功':'失败')),
    ...events.filter(t=>t.stage).map(t=>{
      const start='- '+new Date(t.at).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+' · '
      if(t.stage==='withdraw-review')return start+'撤回核对 · '+t.version+' · 金额 '+t.total+' 元'
      if(t.stage==='withdraw-request')return start+'发出一次撤回请求 · '+t.version
      if(t.stage==='withdraw-result')return start+'撤回回查 · '+t.version+' · '+t.outcome+' · 写入 '+t.writes+' 次'
      if(t.stage==='trip-review')return start+'出差核对 · '+t.version+' · 预算 '+t.total+' 元'
      if(t.stage==='trip-request')return start+'发出一次出差申请 · '+t.version
      if(t.stage==='trip-result')return start+'出差办理结果 · '+t.version+' · '+t.outcome
      if(t.stage==='trip-files')return start+'出差文件 · '+t.outcome
      if(t.stage==='review')return start+'报销核对 · '+t.version+' · '+t.count+' 笔 · 复算 '+t.total+' 元'+(t.stated!=null?' · 原回复 '+t.stated+' 元':'')
      if(t.stage==='expense-request')return start+'发出一次报销请求 · '+t.version
      if(t.stage==='expense-result')return start+'报销请求的回查结果 · '+t.version+' · '+t.outcome
      return start+'授权验证 · '+t.stage+' · '+(t.version||'无版本')+(t.outcome?' · '+t.outcome:'')+(t.writes===0?' · 写入 0 次':'')
    }),'')
  if(requests.length||root.statusQueries)out.push('本任务共发出 '+requests.length+' 次报销请求，核实 '+receipts.length+' 次回执。学员通过标准问句查进度 '+root.statusQueries+' 次。','')
}
fs.writeFileSync('验收/脱敏调用记录.md',out.join('\n')+'\n')
