import test from 'node:test'
import assert from 'node:assert/strict'
import {inspect} from './check-services.mjs'

// All fetches and plugin calls in these tests are local doubles.
async function run(t, failure) {
  for (const field of ['YUNFAN_OA_URL','YUNFAN_KB_URL','YUNFAN_OA_KEY','YUNFAN_KB_KEY']) {
    const prior=process.env[field]
    process.env[field]=field.endsWith('URL')?'https://example.invalid':'PRIVATE'
    t.after(()=>{if(prior==null)delete process.env[field];else process.env[field]=prior})
  }
  const me = {工号:'PRIVATE',职级:'P6'}
  const number = 'TR-20990101-101'
  const forms = ['TRIP','TRAVEL_EXPENSE','LEAVE','SEAL','DISCOUNT','COUPON'].map(form_code=>({form_code}))
  const templates = Object.fromEntries(forms.map(f=>[f.form_code,{
    ...f,fields:[{key:'date',required:true}],item_fields:[{key:'amount'}],rules:[{code:'R1'}]
  }]))
  const original = {rows:[{部门:'示例',合计:8,预算:9}],total:{合计:8,预算:9}}
  const called = []
  const tools = new Map()
  const add = (name,fn) => tools.set(name,{async execute(args){called.push(name);return fn(args)}})
  const oa = (name,fn)=>add('mcp__yunfan_oa__'+name,args=>({structuredContent:fn(args)}))
  oa('whoami',()=>failure==='identity'?{}:me)
  oa('list_forms',()=>({forms}))
  oa('get_form_schema',a=>failure==='schema'?{...templates[a.form_code],rules:[{code:'other'}]}:templates[a.form_code])
  oa('list_my_applications',()=>({applications:failure==='empty'?[]:[{application_no:number,status:'审批中'}]}))
  oa('get_application',()=>({application_no:failure==='detail'?'other':number,status:'审批中'}))
  oa('query_expense_stats',()=>failure==='total'?{...original,total:{合计:7,预算:9}}:original)
  for (const name of ['submit_application','withdraw_application']) oa(name,()=>assert.fail('禁止写入'))
  add('weknora_list_knowledge_bases',()=>({knowledge_bases:[{id:'demo'}]}))
  add('weknora_search',()=>({results:[{document:'差旅费用标准与出差申请规定',knowledge_id:'k'}],documents:[]}))
  add('weknora_read_document',()=>{if(failure==='document')throw Error('PRIVATE');return {content:'第四条 600 元'}})
  t.mock.method(globalThis,'fetch',async url=>Response.json(url.endsWith('whoami')?me:
    {data:[{id:'demo',name:'示例',title:'PRIVATE'}]}))
  const output = t.mock.method(console,'log',()=>{})
  const errors = await inspect(tools,original,templates)
  assert.equal(errors, failure && failure!=='empty'?1:0)
  assert(!called.some(n=>/submit|withdraw/.test(n)))
  assert(!JSON.stringify(output.mock.calls.map(c=>c.arguments)).includes('PRIVATE'))
  if (failure==='identity') assert(!called.some(n=>/list_my_applications|get_application/.test(n)))
  if (failure==='empty') assert(!called.some(n=>/get_application/.test(n)))
}

for (const [label,scenario] of [
  ['正常',null],['身份失效','identity'],['空列表','empty'],['详情错号','detail'],
  ['规则编号变化','schema'],['季度总额不符','total'],['正文读取失败','document']
]) test('只读自检 · '+label,t=>run(t,scenario))
