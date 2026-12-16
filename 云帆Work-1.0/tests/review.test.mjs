import test from 'node:test'
import assert from 'node:assert/strict'
import {readBills,draftSource,canAsk,nativePrompt,calculate} from '../plugins/yunfan-write-guard/review.js'
import {readFileSync} from 'node:fs'
const get=p=>JSON.parse(readFileSync('课程资料/原始附件/Yunfan-Work-1.0/'+p+'.json'))
const msg=(text,id='a',kind='user')=>({type:'user/message',data:{id,role:'user',content:[{type:'text',text}],source:{kind,rpcId:'ui'}}})
const source='补充两张模拟票据。抬头均为「云帆科技有限公司」。\n1. 2026-12-08 酒店两晚共 1,180 元，票号 H9。\n2. 2026-12-09 打车 99 元，票号 T8。'
test('仅本人填写的票据可核对，缺少一行或多金额均停下',()=>{
  assert.equal(readBills(source).length,2)
  assert.equal(readBills(source.split('\n').slice(0,2).join('\n')),undefined)
  assert.equal(readBills(source.replace('99 元','99 元及 2 元')),undefined)
  assert.equal(draftSource([msg(source,'b','subagent-settled')]),undefined)
})
test('改动后保留其余票据，确认后不能重复申请，陌生内容使旧版作废',()=>{
  const a=[msg(source),msg('第二天打车改成 120 元','b')]
  const v=draftSource(a)
  assert.deepEqual(v.items.map(i=>i.amount),[1180,120])
  assert.equal(v.id,'b')
  a.push(msg('确认提交','c'))
  assert.equal(draftSource(a).active,false)
  a.push(msg('请重新列出刚才的明细给我核对。','d'))
  assert.equal(draftSource(a).id,'d')
  assert.equal(draftSource([...a,msg('先不要办')]),undefined)
})
test('本人输入、版本、时效、完整性均须符合，模型或历史同意不生效',()=>{
  const req=[msg('确认提交').data],ticket={expires:2,version:'A'},r={active:true,ok:true,approvers:'已核对',version:'A'}
  assert.ok(canAsk(req,ticket,r,1))
  assert.ok(!canAsk(req,ticket,r,3))
  assert.ok(!canAsk(req,ticket,{...r,version:'B'},1))
  assert.ok(!canAsk(req,ticket,{...r,active:false},1))
  for(const item of [msg('不确认提交'),msg('确认提交','z','skill-invocation'),msg('直接交吧'),msg('确认提交，再改车费')])assert.ok(!canAsk([item.data],ticket,r,1))
  const controller=new AbortController()
  const p=nativePrompt({...r,city:'杭州',count:2,total:1279},{},controller.signal)
  controller.abort()
  assert.ok(p.signal.aborted)
  assert.match(p.displayReason.zh,/拒绝/)
})
test('只读复核从 OA 取本人原单，按分计算，跨账号不返回资料',async()=>{
  const sh=get('fixtures/shanghai'), me=sh.identity
  const trip={form_code:'TRIP',application_no:sh.validRequest.data.trip_no,reimbursed:false,status:'已通过',data:sh.original}
  const v={me,trip,source:{id:'a',items:sh.validRequest.data.items,active:true},policy:{lodgingLimit:600,threshold:5000}}
  const read=async p=>p==='whoami'?me:p==='applications'?{applications:[trip]}:p.startsWith('forms')?get('contracts/TRAVEL_EXPENSE'):trip
  const run=async()=>calculate('sessionA',v,read,'2026-12-14')
  const a=await run()
  assert.equal(a.total,2730)
  assert.equal(await calculate('sessionA',v,async()=>({...me,工号:'other'})),undefined)
  v.source.items[4].amount=114
  const b=await run()
  assert.equal(b.total,2720)
  assert.notEqual(a.version,b.version)
  assert.notEqual(b.version,(await calculate('sessionB',v,read,'2026-12-14')).version)
})
