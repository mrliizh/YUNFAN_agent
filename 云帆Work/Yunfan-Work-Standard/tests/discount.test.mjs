import assert from 'node:assert/strict'
import test from 'node:test'
import {apply} from '../plugins/yunfan-write-guard/index.js'
import {calculate,officeTool} from '../plugins/yunfan-write-guard/office.js'
import {approvalIssue,discountApproval,quoteGapIssue} from '../plugins/yunfan-write-guard/discount.js'

const schema={form_code:'DISCOUNT',rules:[
  {code:'R-DSC-01',kind:'拒绝',content:'折扣低于 7.0 折一律不批。'},
  {code:'R-DSC-02',kind:'加签',content:'≥9.0 折：直属主管；8.0–9.0 折：加销售总监；7.0–8.0 折：再加分管副总裁。'}
]}
test('折扣审批只按当前表单的折数分档，临界点向高档匹配',()=>{
  const roles=['直属主管','销售总监','分管副总裁']
  for(const [rate,n] of [[6.9,0],[7,3],[7.99,3],[8,2],[8.5,2],[8.99,2],[9,1],[10,1]]){
    assert.deepEqual(discountApproval(schema,rate).roles,roles.slice(0,n))
  }
  const updated=structuredClone(schema)
  updated.rules[1].content=updated.rules[1].content.replaceAll('9.0','8.5')
  assert.deepEqual(discountApproval(updated,8.5).roles,['直属主管'])
  updated.rules.push({code:'R-DSC-03',kind:'加签',content:'附加条件'})
  for(const missing of [undefined,{ok:false,...schema},{...schema,form_code:'TRIP'},{...schema,rules:[]},updated]){
    assert.equal(discountApproval(missing,8.5),undefined)
  }
  assert.doesNotMatch(discountApproval(schema,8.5,{部门负责人:'林雪'}).note,/林雪/)
})

test('两种计价方式的金额不同不改变审批档，检查提问卡与最终说明',async()=>{
  const hooks={},inbox=[]
  let guard
  apply({tools:{register(){},guard(fn){guard=fn}},on:(k,fn)=>{hooks[k]=fn}})
  const agent={session:{},inject:m=>inbox.push(m)}
  const start=()=>hooks['session/event'](agent.session,{type:'turn/start'})
  const context=async()=> (await hooks['agent/pre-step']({agent},async()=>({kind:'enter',messages:[]}))).messages.map(m=>m.content[0].text).join(' ')
  const run=(name,args,data)=>hooks['tools/result']({agent,name,arguments:args},{value:data})
  const compare=()=>run('yunfan_check',{quote_comparison:sample},JSON.stringify(calculate({quote_comparison:sample})))
  const form=data=>run('mcp__yunfan_oa__get_form_schema',{form_code:'DISCOUNT'},data)
  const wrong='两种口径的审批层级和金额差别很大'
  const ask=text=>({agent,name:'ask_user_question',arguments:{query:'每席还是整单？',notes:[text]}})
  start()
  compare()
  assert.match(await context(),/先用 get_form_schema/)
  assert.match(guard(ask(wrong)),/先读取 DISCOUNT/)
  const who={agent,callId:'w',name:'mcp__yunfan_oa__whoami'}
  await hooks['tools/pre-execute'](who,()=>true)
  hooks['tools/result'](who,{value:{工号:'TEST',直属主管:'宋涵',销售总监:'叶宁'}})
  form({content:[{type:'text',text:JSON.stringify(schema)}]})
  assert.match(await context(),/审批层级相同.*直属主管宋涵 → 销售总监叶宁/)
  assert.equal(await context(),'')
  assert.match(guard(ask(wrong)),/审批层级相同/)
  for(const ok of ['金额不同，但审批层级相同','金额相差很大不代表审批层级不同','审批按折扣分档，不按金额决定审批层级']){
    assert.equal(guard(ask(ok)),undefined)
  }
  hooks['session/event'](agent.session,assistant(wrong))
  hooks['agent/turn-stopping']({agent})
  assert.match(inbox[0].content[0].text,/R-DSC-02.*审批层级相同/)
  start()
  form(schema)
  compare()
  assert.match(await context(),/直属主管 → 销售总监/)
  form({ok:false})
  assert.match(await context(),/待核实/)
  assert.equal(approvalIssue(wrong,undefined),undefined)
})

const sample={amount:10000,quantity:100,discount:8.5}
test('单价与整单分别打折，原价差和成交价差不能互换',async()=>{
  const args={quote_comparison:sample}
  assert.deepEqual(officeTool.parameters.properties.quote_comparison.required,['amount','quantity','discount'])
  const result=JSON.parse(await officeTool.execute(args))
  const cmp=result.报价对比
  assert.equal(result.报价,undefined)
  assert.equal(cmp.待本人选择,true)
  assert.deepEqual(cmp.按单价,{原价合计:1000000,成交总价:850000})
  assert.deepEqual(cmp.按整单,{原价合计:10000,成交总价:8500})
  assert.deepEqual([cmp.原价差额,cmp.成交价差额],[990000,841500])
  assert.equal(quoteGapIssue(cmp.差额说明,cmp),undefined)
  assert.equal(quoteGapIssue('原价差 99 万，折后相差 84.15 万元。',cmp),undefined)
  assert.match(quoteGapIssue('两口径的成交价差 99 万',cmp),/841,500/)
  assert.match(quoteGapIssue('原价差 841,500 元。',cmp),/990,000/)
})
test('两种差额并列时按名称出现顺序配对，分别处理元、万元和末尾共用单位',()=>{
  const cmp=calculate({quote_comparison:sample}).报价对比
  for(const text of [
    '两种口径的原价和成交价差 99 万和 84.15 万，我无法替你定哪版。',
    '成交价和原价差 84.15 万和 99 万',
    '原价与折后成交价分别相差 990,000 元、84.15 万元',
    '成交价差和原价差分别为 841,500 元和 99 万元',
    '折前、折后差额分别是 99 和 84.15 万元',
    '原价与成交总价的差额分别为 **99 万**、**841,500 元**',
    '原价和成交价差 99 万和 84.15 万，成交价差 841,500 元。'
  ])assert.equal(quoteGapIssue(text,cmp),undefined,text)
  const small=calculate({quote_comparison:{amount:12.35,quantity:3,discount:7.5}}).报价对比
  assert.equal(quoteGapIssue('折后与折前金额分别相差 18.53 元和 24.70 元',small),undefined)
  assert.match(quoteGapIssue('折后与折前金额分别相差 18.53 元和 24.71 元',small),/核算结果不符/)
})
test('并列差额写反、任一写错、后文矛盾或未核价仍提醒',()=>{
  const cmp=calculate({quote_comparison:sample}).报价对比
  for(const text of [
    '原价和成交价差 84.15 万和 99 万',
    '原价和成交价差 84.15 万和 84.15 万',
    '原价和成交价差 99 万和 84.16 万',
    '成交价与原价差额分别为 84.15 万、99 元',
    '原价差和成交价差分别为 99 万和 99 万',
    '原价和成交价差 99 万和 84.15 万，成交价差 99 万',
    '原价差 99 万，成交价与原价分别相差 84.15 万和 90 万'
  ])assert.match(quoteGapIssue(text,cmp),/841,500/,text)
  assert.match(quoteGapIssue('两种口径的原价和成交价差 99 万和 84.15 万'),/先核算/)
  assert.equal(quoteGapIssue('原价 100 万和成交价 85 万，100 席、8.5 折',cmp),undefined)
})
test('先把各自成交价四舍五入到分再相减，输入错误不返回比较结果',()=>{
  const compare=(args)=>calculate({quote_comparison:args}).报价对比
  const tiny=compare({amount:0.01,quantity:2,discount:5})
  assert.deepEqual([tiny.按单价.成交总价,tiny.按整单.成交总价,tiny.成交价差额],[0.01,0.01,0])
  const other=compare({amount:12.35,quantity:3,discount:7.5})
  assert.deepEqual([other.原价差额,other.成交价差额],[24.7,18.53])
  for(const bad of [{amount:0},{amount:12.555},{amount:'10000'},{discount:85},{discount:0},{quantity:1},{quantity:1.5},{quantity:Number.MAX_SAFE_INTEGER}])
    assert.throws(()=>compare({...sample,...bad}))
  assert.throws(()=>calculate({quote_comparison:sample,quote:{list_price:10000,discount:8.5}}))
})
test('提问卡核对差额，正文写错触发一次更正，下一轮不会沿用旧的核价数据',async()=>{
  const hooks={},inbox=[]
  let guard
  apply({tools:{register(){},guard(fn){guard=fn}},on:(k,fn)=>{hooks[k]=fn}})
  const agent={session:{},inject:m=>inbox.push(m)}
  const start=()=>hooks['session/event'](agent.session,{type:'turn/start'})
  const args={quote_comparison:sample}
  const question=notes=>({agent,name:'ask_user_question',arguments:{query:'每席还是整单？',notes:[notes]}})
  start()
  const error='两口径的成交价差 99 万'
  assert.match(guard(question(error)),/先核算/)
  hooks['tools/result']({agent,name:'yunfan_check',arguments:args},{value:await officeTool.execute(args)})
  assert.equal(guard(question('原价差 99 万，成交价相差 84.15 万。')),undefined)
  assert.equal(guard(question('原价和成交价差 99 万和 84.15 万。')),undefined)
  assert.match(guard(question('原价和成交价差 84.15 万和 99 万。')),/841,500/)
  const decision=await hooks['tools/pre-execute'](question(error),()=>true)
  assert.equal(decision.kind,'deny')
  assert.match(decision.reason,/841,500/)
  hooks['session/event'](agent.session,{type:'assistant/message',data:{message:{content:[{type:'text',text:error}]}}})
  for(let i=0;i<2;i++)hooks['agent/turn-stopping']({agent})
  assert.equal(inbox.length,1)
  assert.match(inbox[0].content[0].text,/841,500/)
  assert.ok(guard({agent,name:'mcp__yunfan_oa__submit_application'}))
  start()
  assert.match(guard(question(error)),/先核算/)
  assert.equal(guard(question('请明确选择每席或整单')),undefined)
})

const user = (text,kind='user') => ({type:'user/message',data:{source:{kind},content:[{type:'text',text}]}})
const assistant = (text,question) => {
  const content = [{type:'text',text}]
  if (question) content.push({type:'tool-call',name:'ask_user_question',arguments:JSON.stringify(question)})
  return {type:'assistant/message',data:{message:{content}}}
}
const data = {customer_name:'测试客户',product:'标准版 20 席',list_price:60000,discount:8.5,reason:'续约'}
const first = user('标准版 20 席，标准价 3000，想申请八五折。')
const confirm = user('确认这版，提交')
const draft = '测试客户  标准版 20 席，按每席 3,000 元 × 20 席，原价合计 60,000 元，8.5 折，成交总价 51,000 元。续约。请确认。'
const choice = '你说的是每席 3000 元还是整单总价 3000 元？'
const total = '测试客户 标准版 20 席，原价合计 3000 元，8.5 折，成交价 2550 元，续约。'
async function submit(events,overrides={},code='DISCOUNT') {
  let pre
  apply({tools:{register(){}},on:(k,fn)=>{if(k==='tools/pre-execute')pre=fn}})
  const agent={session:events ? {snapshotEvents:()=>events}:{}}
  return pre({agent,name:'mcp__yunfan_oa__submit_application',arguments:{form_code:code,data:{...data,...overrides}}},
    ()=>assert.fail('不得绕过平台授权'))
}
test('报价仍待选择时，正文、问题卡和并列金额都不能用笼统的确认放行',async()=>{
  for (const previous of [
    assistant(choice), assistant(draft+'请选一项。'+choice),
    assistant(draft,{query:'请选择计价口径',notes:['每席 3000','整单 3000']}),
    assistant(draft+'\n'+total),
    assistant(draft,{query:'计价方式',notes:[draft,total]})
  ]) {
    const result=await submit([first,previous,confirm])
    assert.equal(result.kind,'deny')
    assert.match(result.reason,/选定/)
  }
})
test('明确选择后要展示单一方案，之后的确认只适用于这一版，仍须平台授权',async()=>{
  for(const [selection,offer,list_price] of [['按每席',draft,60000],['用整单总价',total,3000]]){
    const selected=[first,assistant(choice),user(selection)]
    assert.equal((await submit(selected,{list_price})).kind,'deny')
    const approved=[...selected,assistant(offer),confirm]
    const result=await submit(approved,{list_price})
    assert.equal(result.kind,'ask')
    assert.match(result.displayReason.zh,/报价折扣/)
    for(const changed of [{list_price:6000},{discount:8},{customer_name:'另一客户'},{product:'标准版 200 席'}]){
      assert.equal((await submit(approved,{list_price,...changed})).kind,'deny')
    }
  }
})
test('只读上一份面向用户的清单和本人最新回复，找不到证据时暂停',async()=>{
  for(const events of [
    null, [], [first], [first,assistant(draft),user('先别提交')],
    [first,assistant(draft),user('确认，改成七折再提交')],
    [first,assistant(draft),user('确认提交','yunfan-citation')],
    [first,assistant(draft),confirm,assistant(choice),confirm],
    [first,assistant(choice),confirm,assistant(draft)],
    [first,{type:'tool/result',data:{message:{content:[{type:'text',text:draft}]}}},confirm]
  ])assert.equal((await submit(events)).kind,'deny')
  assert.equal((await submit([first,assistant(draft),user('确认提交')])).kind,'ask')
  assert.equal((await submit([first,assistant(draft.replace('60,000','6 万').replace('51,000','5.1 万')),confirm])).kind,'ask')
  assert.equal((await submit([first,assistant(choice),confirm],{},'TRIP')).kind,'ask')
})
