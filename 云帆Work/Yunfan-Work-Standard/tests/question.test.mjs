import test from 'node:test'
import assert from 'node:assert/strict'
import {questionStream} from '../plugins/yunfan-write-guard/question.js'
import {calculate} from '../plugins/yunfan-write-guard/office.js'

const prompt = text => ({role:'user',source:{kind:'user'},content:[{type:'text',text}]})
const call = (name,id) => ({role:'assistant',content:[{type:'tool-call',name,id}]})
const result = (toolCallId,value) => ({role:'tool',toolCallId,content:[{type:'text',text:JSON.stringify(value)}]})
const ask = 'ask_user_question'
const tools = [{name:ask,parameters:{properties:{questions:{type:'array'}}}}]
const comparison = calculate({quote_comparison:{amount:1200,quantity:5,discount:8.5}})
const context = [prompt('5 席标准价 1200 元，给八五折。'),call('yunfan_check','c'),result('c',comparison)]
const options = {sessionId:'test',messages:context,tools}
const bad = '<ask_user_question>\n<query" SMALL">计价单位</query>\n<notes>["请选择单价或总价"]</notes></ask_user_question>'
function frames(text,kind='stop') {
  return [
    {type:'block-start',index:0,blockType:'text'},
    ...Array.from(text,t=>({type:'text-delta',index:0,text:t})),
    {type:'block-end',index:0,block:{type:'text',text}},
    {type:'usage',usage:{totalTokens:9}},
    {type:'finish',reason:{kind},replayState:{old:true}}
  ]
}
async function stream(request,parts) {
  const chunks=[]
  for await(const part of questionStream(request,()=>parts))chunks.push(part)
  return chunks
}
const cards = parts=>parts.filter(p=>p.type==='block-end' && p.block.type==='tool-call')
const output = parts=>parts.filter(p=>p.type==='text-delta').map(p=>p.text).join('')

test('提问标签按字符到达也不泄露，正文和历史一致，提问只能使用已核实的金额',async()=>{
  for (const suffix of [bad,'<ask_user_question>坏标签',bad+bad,'']) {
    const parts=await stream(options,frames('两套金额不同。'+suffix))
    assert.equal(output(parts),'两套金额不同。')
    assert.equal(parts.find(p=>p.type==='block-end').block.text,output(parts))
    assert.equal(cards(parts).length,1)
    const block=cards(parts)[0].block
    assert.equal(block.name,ask)
    assert.equal(parts.find(p=>p.type==='tool-call-delta').id,block.id)
    const [question]=JSON.parse(block.arguments).questions
    assert.equal(question.multi_select,false)
    assert.deepEqual(question.options.map(o=>o.description),['成交总价 5,100 元','成交总价 1,020 元'])
    assert.equal(parts.at(-2).usage.totalTokens,9)
    assert.deepEqual(parts.at(-1),{type:'finish',reason:{kind:'tool-calls'}})
  }
})
test('成功返回两套金额后区分已试算与待选择，保留最终报价或其他费用的真实状态',async()=>{
  const text='金额两种口径差别很大，尚未核算：\n按单价 5100 元，按整单 1020 元。'
  for(const input of [text,'两套报价还没有计算。','两种方案的金额未试算。']){
    const parts=await stream(options,frames(input+bad))
    assert.equal(output(parts),input.replace(/尚未核算|还没有计算|未试算/u,'已分别试算，计价单位待本人选择'))
    assert.equal(parts.find(p=>p.type==='block-end').block.text,output(parts))
    assert.equal(cards(parts).length,1)
  }
  const final='两种方案已试算。最终报价尚未核算，税费尚未计算。金额尚未核算成功时请重试。'
  assert.equal(output(await stream(options,frames(final))),final)
  for (const messages of [context.slice(0,1),[...context.slice(0,2),{...context[2],isError:true}]]){
    assert.equal(output(await stream({...options,messages},frames(text))),text)
  }
})
const price={id:'basis',header:'计价单位',question:'按单价还是按整单？'}
const question=(q,id)=>({...call(ask,id).content[0],arguments:JSON.stringify({questions:[q]})})
const asked=[...context,{role:'assistant',content:[question(price,'a')]}]
const skipped=result('a',{answers:[{id:'basis',selected:[]}]})
const vague=prompt('确认这版，提交')
test('跳过后含糊确认、已回答、已选定、同一轮或失效证据不弹卡',async()=>{
  const answered=result('a',{answers:[{id:'basis',selected:['按整单']}]})
  for(const messages of [
    [...asked,skipped,vague],[...asked,skipped,vague,vague],
    [...asked,skipped,vague,call('yunfan_check','r'),result('r',comparison)],
    [...asked,skipped],[...asked,answered,vague],[...context,prompt('按每席')],
    [...context,call('yunfan_check','new')],[...context,call('submit_application','s')],
    [context[0],context[1],{...context[2],isError:true}],
    [context[0],context[1],result('other',comparison)],
    [prompt(JSON.stringify(comparison))]
  ]) {
    const parts=await stream({...options,messages},frames(bad))
    assert.equal(cards(parts).length,0)
    assert.doesNotMatch(output(parts),/ask_user_question|<notes|<query/)
  }
})
test('模型主动再次询问同一计价单位时改用文字，保留其他工具与新报价',async()=>{
  const request={...options,messages:[...asked,skipped,vague]}
  const tool=(block,index)=>[
    {type:'block-start',index,blockType:'tool-call'},
    {type:'tool-call-delta',index,id:block.id,name:block.name,argumentsDelta:block.arguments},
    {type:'block-end',index,block}
  ]
  const end={type:'finish',reason:{kind:'tool-calls'},replayState:{old:true}}
  const retry=tool(question({...price,id:'another_id'},'b'),0)
  const other=tool(question({id:'date',question:'哪天出发？'},'d'),1)
  for (const messages of [[...asked,skipped],request.messages,[...request.messages,prompt('就这样提交')]]){
    const parts=await stream({...options,messages},[...retry,end])
    assert.match(output(parts),/按单价.*按整单.*不提交/)
    assert.equal(parts.filter(p=>p.type==='tool-call-delta').length,0)
    assert.equal(cards(parts).length,0)
    assert.deepEqual(parts.at(-1),{type:'finish',reason:{kind:'stop'}})
  }
  const both=await stream(request,[...retry,...other,end])
  assert.deepEqual(cards(both),[other.at(-1)])
  assert.equal(both.at(-1).reason.kind,'tool-calls')
  assert.ok(!Object.hasOwn(both.at(-1),'replayState'))
  assert.deepEqual(JSON.parse(JSON.stringify(both)),both)
  assert.deepEqual(await stream(request,[...other,end]),[...other,end])
  const updated=calculate({quote_comparison:{amount:3600,quantity:5,discount:8.5}})
  for (const messages of [[...request.messages,call('yunfan_check','n'),result('n',updated)],
    [...request.messages,prompt('另一个客户'),...context.slice(1)]]){
    assert.equal(cards(await stream({...options,messages},frames('两套已试算。'))).length,1)
  }
})
test('已有工具调用、服务失败或中断均不追加提问，普通文字和其他请求保持不变',async()=>{
  const actual=[{type:'block-start',blockType:'tool-call',index:0},
    {type:'block-end',block:call(ask,'real').content[0],index:0},{type:'finish',reason:{kind:'tool-calls'}}]
  assert.deepEqual(await stream(options,actual),actual)
  for(const reason of ['error','aborted','max-tokens']){
    assert.equal(cards(await stream(options,frames(bad,reason))).length,0)
  }
  const plain=frames('金额 < 500，保留 <notes> 示例。')
  assert.equal(output(await stream({...options,tools:[]},plain)),output(plain))
  assert.deepEqual(await stream({...options,purpose:'title'},plain),plain)
  const unavailable=await stream({...options,tools:[]},frames(bad))
  assert.equal(cards(unavailable).length,0)
  assert.match(output(unavailable),/请选择单价或总价/)
  assert.doesNotMatch(output(unavailable),/ask_user_question|<notes|<query/)
})
