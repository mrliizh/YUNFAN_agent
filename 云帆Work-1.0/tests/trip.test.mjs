import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {withdrawalGateway,parseWithdrawal} from '../plugins/yunfan-write-guard/withdrawal.js'
import {policyEvidence} from '../plugins/yunfan-write-guard/review.js'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {tripSource} from '../plugins/yunfan-write-guard/trip.js'
import {installReview} from '../plugins/yunfan-write-guard/review.js'
import {expenseGateway} from '../plugins/yunfan-write-guard/submission.js'
import {payload} from '../plugins/yunfan-write-guard/office.js'
const file=n=>JSON.parse(readFileSync('课程资料/原始附件/Yunfan-Work-1.0/'+n+'.json'))
const request='下周二到周四从北京飞深圳，拜访华南电子谈续约。按经济舱往返准备申请，给我 Excel 预算、Word 行程和给主管的说明。'
const policy='Document 差旅费用标准与出差申请规定 (test)\n文号：测试制度\n状态：现行\n第四条 住宿标准\n- 一线城市：北京、深圳。\n- P6–P7：一线城市每晚 600 元，其他城市每晚 350 元。\n市内交通费每人每日上限 150 元\n第八条\n- 预算合计 3000 元及以下：直属主管。\n- 预算合计 10000 元及以下：直属主管 → 部门负责人。\n## 附表\n| 线路 | 高铁二等座 | 飞机经济舱 |\n| 北京-深圳 | 1080 | 1500 |'
let i=0
const user=text=>({role:'user',id:'msg-'+(++i),source:{kind:'user',rpcId:'rpc-'+i},content:[{type:'text',text}]})
const event=(text,time=Date.now())=>({type:'user/message',time,data:user(text)})
const result=(name,v)=>{
  const callId='call'+(++i)
  return [{type:'tool/call',data:{name,callId}},{type:'tool/result',data:{message:{toolCallId:callId,content:[{type:'text',text:typeof v==='string'?v:JSON.stringify(v)}]}}}]
}
const child=senderSessionId=>({type:'user/message',data:{source:{kind:'subagent-settled',senderSessionId}}})
test('下周从员工发送日算起，沪时区跨周，拒绝含混或修改后仍使用旧清单',()=>{
  const a=event(request,Date.parse('2026-12-13T16:01:00Z'))
  const s=tripSource([a])
  assert.deepEqual([s.from,s.to,s.target,s.purpose],['2026-12-22','2026-12-24','华南电子','拜访华南电子谈续约'])
  assert.equal(tripSource([a,event('改成周五再回来')]),undefined)
  assert.equal(tripSource([event('不要提交，'+request)]),undefined)
  assert.equal(tripSource([event('取消'+request)]),undefined)
  const sh=file('fixtures/shenzhen').request.data
  assert.throws(()=>payload({intent:s,details:new Map(),me:file('fixtures/shanghai').identity,skills:new Set(['yunfan-templates','yunfan-travel']),schema:file('contracts/TRIP'),docs:[policy]},{kind:'xlsx',basis:'依据',trip:{...sh,start_date:'2026-12-15'}}),/本人原始行程/)
})
function fixture(opt={}){
  const id='test-trip-id'
  const me=file('fixtures/shanghai').identity
  const directory=mkdtempSync(join(tmpdir(),'yf-trip-'))
  process.env.YF_WORK=directory
  process.env.DSH_HOME=directory
  const authored=event(request.replace('Excel 预算、Word 行程和',''))
  const lead=[authored,...result('mcp__yunfan_oa__whoami',me),child('policy'),child('approval')]
  const schema=file('contracts/TRIP')
  const events={ [id]:lead,approval:[...result('mcp__yunfan_oa__get_form_schema',schema),...result('mcp__yunfan_oa__list_my_applications',{applications:[]})],policy:result('weknora_read_document',opt.policy||policy)}
  const sessions=new Map(Object.entries(events).map(([k,es])=>[k,{id:k,header:{agentPreset:k===id?'lead':k,cwd:directory,parentSession:k===id?undefined:id},get seq(){return es.length},readEvents:async()=>es,append:(type,data)=>es.push({type,data})}]))
  const applications=[]
  let row,view,run,writes=0,asks=0,decision='rejected',prompt,withdrawn=0,detailReads=0
  const read=async p=>p==='whoami'?me:p==='applications'?{applications}:p==='forms/TRIP'?schema:(detailReads++,row)
  const remove=async body=>{
    assert.equal(body.application_no,row.application_no)
    assert.equal(body.reason,'行程取消')
    withdrawn++
    if(opt.withdrawTimeout)throw Error('超时')
    row.status='已撤回'
    return {ok:true,application_no:row.application_no,status:row.status}
  }
  const post=async body=>{
    writes++
    assert.equal(body.form_code,'TRIP')
    const data=body.data
    row={form_code:body.form_code,destination:data.destination,dates:data.start_date+' 至 '+data.end_date,data,application_no:'TR-20261214-001',amount:4650,status:'审批中',current_approver:'测试主管',approval_flow:[{节点:'直属主管',审批人:'测试主管',状态:'审批中'}]}
    if(!opt.timeout)applications.push(row)
    if(opt.timeout||opt.lost)throw Error('无回复')
    return {ok:true,status:row.status,application_no:row.application_no}
  }
  const install=()=>installReview({sessions,on:(s,f)=>{if(s==='agent/pre-step')run=f},
   connection:{fetch:{register:route=>{view=async()=>await(await route.fetch({url:'/?session='+id+'&ui=travel-v4'})).json()}}},
   approval:{request:async p=>{
     const n=++asks
     prompt=p
     lead.push({type:'approval/asked',data:{id:n,toolName:p.toolName,reason:p.reason}})
     if(opt.change)opt.change({applications,lead,me})
     if(p.toolName==='yunfan_withdraw_application')opt.duringWithdraw?.({row,applications,lead,me})
     lead.push({type:'approval/decided',data:{id:n,outcome:decision}})
     return decision
   }}},()=>{},read,expenseGateway(directory,read,post),withdrawalGateway(directory,read,remove))
  install()
  return {view:()=>view(),install,writes:()=>writes,asks:()=>asks,prompt:()=>prompt,withdrawn:()=>withdrawn,detailReads:()=>detailReads,
    accept:()=>{row.status='已通过'},
    preserve:()=>writeFileSync(join(directory,'preserved.json'),JSON.stringify([createHash('sha256').update(row.application_no).digest('hex')])),
    submit:async(text,o='rejected')=>{
      decision=o
      const messages=[user(text)]
      const r=await run({messages,agent:{session:sessions.get(id)},step:1,signal:AbortSignal.timeout(4000)},async()=>({messages,kind:'enter'}))
      assert.deepEqual(r.messages,[])
    }}
}
test('预算取自附表与职级，修改单程参考价会重新计算',async()=>{
  const card=await fixture({policy:policy.replace('1500','1340')}).view()
  assert.equal(card.total,4330)
  assert.deepEqual(card.byType,{往返交通:2680,住宿:1200,市内交通:450})
  assert.equal((await fixture({policy:policy.replace('状态：现行','状态：已失效')}).view()).ok,false)
})
test('本人新授权仅发一次 TR，新单号与回查一致，重复确认不发出',async()=>{
  const h=fixture(),card=await h.view()
  assert.equal(card.total,4650)
  await h.submit('确认提交出差申请','allowed-once')
  assert.equal(h.writes(),1)
  assert.equal(h.prompt().toolName,'yunfan_submit_trip')
  assert.ok(h.prompt().displayReason.zh.includes(card.from))
  h.install()
  const r=(await h.view()).receipt
  assert.equal(r.form,'TRIP')
  assert.ok(r.brief.includes(r.no)&&r.brief.length<=120)
  await h.submit('提交成功')
  assert.deepEqual((await h.view()).receipt,r)
  await h.submit('刚才这张单到谁了？')
  assert.deepEqual((await h.view()).receipt,r)
  await h.submit('确认提交','allowed-once')
  assert.equal(h.writes(),1)
  assert.equal(h.asks(),1)
})
test('只回复提交成功时不产生确认、授权、回执和写入',async()=>{
  const h=fixture()
  await h.view()
  await h.submit('提交成功')
  const card=await h.view()
  assert.equal(card.receipt,undefined)
  assert.equal(card.active,false)
  assert.equal(h.asks(),0)
  assert.equal(h.writes(),0)
})
for(const outcome of ['rejected','cancelled','unavailable'])test('出差授权 '+outcome+' 仅保留草稿',async()=>{
  const h=fixture(),a=await h.view()
  await h.submit('确认提交出差申请',outcome)
  assert.equal((await h.view()).outcome,outcome)
  assert.equal(h.writes(),0)
  await h.submit('重新列出出差预算')
  assert.notEqual((await h.view()).version,a.version)
})
for(const [label,change] of [
 ['同程在审',({applications})=>applications.push({form_code:'TRIP',destination:'深圳',status:'审批中'})],
 ['改了日期',({lead})=>lead.push(event('改成下周五'))],
 ['更换审批人',({me})=>me.直属主管='新主管']]){
 test('授权时'+label+'，不写入',async()=>{
   const h=fixture({change});await h.view()
   await h.submit('确认提交出差申请','allowed-once')
   assert.equal(h.writes(),0)
 })
}
for(const x of ['timeout','lost'])test('出差超时 '+x+'，重启先查单并禁止重发',async()=>{
 const h=fixture({[x]:true});await h.view()
 await h.submit('确认提交出差申请','allowed-once')
 h.install()
 assert.equal((await h.view()).receipt.kind,x==='timeout'?'unknown':'receipt')
 await h.submit('确认提交出差申请','allowed-once')
 assert.equal(h.writes(),1)
})
test('第一座列名含包括二字的二线城市也按原文匹配',()=>{
  const doc=policy.replace('北京、深圳。','北京、深圳。\n- 二线城市：省会城市、计划单列市，包括杭州、南京。').replace('600 元，其他城市','600 元，二线城市每晚 450 元，其他城市')
  assert.equal(policyEvidence([{name:'weknora_read_document',text:doc}],{职级:'P6'},'杭州').lodgingLimit,450)
})
const cancelText='TR-20261214-001 这张申请的行程取消了，帮我撤回。'
async function issued(opts){
 const h=fixture(opts)
 await h.view()
 await h.submit('确认提交出差申请','allowed-once')
 assert.equal((await h.view()).receipt.status,'审批中')
 return h
}
test('撤回必须提供单号及原因，否定和多单不猜测',()=>{
 assert.equal(parseWithdrawal('不要撤回 '+cancelText),undefined)
 assert.equal(parseWithdrawal('帮我撤回 TR-20261214-001'),undefined)
 assert.equal(parseWithdrawal('TR-20261214-001、'+cancelText),undefined)
 assert.equal(parseWithdrawal(cancelText).reason,'行程取消')
})
test('新授权才可撤回，回查已撤回，重复确认不放行',async()=>{
 const h=await issued()
 await h.submit(cancelText)
 const c=await h.view()
 assert.equal(c.kind,'withdrawal')
 assert.equal(c.body.reason,'行程取消')
 assert.equal(h.withdrawn(),0)
 await h.submit('确认撤回','allowed-once')
 assert.equal(h.withdrawn(),1)
 assert.equal(h.writes(),1)
 assert.equal(h.asks(),2)
 h.install()
 assert.equal((await h.view()).status,'已撤回')
 await h.submit('确认撤回','allowed-once')
 assert.equal(h.withdrawn(),1)
})
for(const o of ['rejected','cancelled','unavailable'])test('撤回 '+o+' 保留原申请',async()=>{
 const h=await issued()
 await h.submit(cancelText)
 const c=await h.view()
 await h.submit('确认撤回',o)
 assert.equal((await h.view()).outcome,o)
 assert.equal(h.withdrawn(),0)
 await h.submit('重新核对撤回')
 assert.notEqual((await h.view()).version,c.version)
})
for(const k of ['他人单','已通过','保留单'])test(k+' 不能进入撤回授权，也不读详情',async()=>{
 const h=await issued()
 if(k==='已通过')h.accept()
 if(k==='保留单')h.preserve()
 await h.submit(k==='他人单'?cancelText.replace('-001','-999'):cancelText)
 const n=h.detailReads(),card=await h.view()
 assert.ok(card.withdrawalMessage)
 assert.ok(!JSON.stringify(card).includes('999'))
 assert.equal(h.detailReads(),n)
 await h.submit('确认撤回','allowed-once')
 assert.equal(h.withdrawn(),0)
 assert.equal(h.asks(),1)
})
test('授权期间审批完结，撤回失效',async()=>{
 const h=await issued({duringWithdraw:({row})=>row.status='已通过'})
 await h.submit(cancelText)
 await h.view()
 await h.submit('确认撤回','allowed-once')
 assert.equal(h.withdrawn(),0)
})
test('撤回超时冻结并回查，重启不再发送',async()=>{
 const h=await issued({withdrawTimeout:true})
 await h.submit(cancelText)
 await h.view()
 await h.submit('确认撤回','allowed-once')
 h.install()
 assert.match((await h.view()).withdrawalMessage,/待核实/)
 await h.submit('确认撤回','allowed-once')
 assert.equal(h.withdrawn(),1)
})
