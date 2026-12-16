import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {analysis,officeDefinition,payload,summary} from '../plugins/yunfan-write-guard/office.js'
import {enforce,isReport} from '../plugins/yunfan-write-guard/index.js'
const fx=name=>JSON.parse(readFileSync('课程资料/原始附件/Yunfan-Work-1.0/fixtures/'+name+'.json'))
const {request,receipt}=fx('shenzhen'), stats=fx('expense-stats')
const q='2026Q3'
test('单独汇报限定部门汇总，区分全部超支部门、前三和公司净额',()=>{
  assert.ok(isReport('把 2026 年第三季度差旅费做成给财务总监的一页 PPT，突出超支前三。'))
  assert.ok(!isReport('帮我报上海那趟出差。'))
  const data=analysis(q,{quarter:q,source:'测试',unit:'元',rows:[5,8,1,2,-10].map((n,i)=>({部门:'组'+i,合计:10+n,预算:10}))})
  assert.match(summary(data),/净超支 6 元。共 4 个部门超支。.*3 个部门合计超支 15 元/)
})
const state={me:fx('shanghai').identity,details:new Map([[receipt.application_no,{...receipt,form_code:'TRIP',data:request.data}]]),stats:new Map([[q,stats]]),skills:new Set(['yunfan-travel','yunfan-templates']),docs:[{}]}
const args={application_no:receipt.application_no,basis:'课堂样例 · 《差旅费用标准与出差申请规定》第四条'}
test('交付仅消费同会话的原单和指定季度数据',()=>{
  assert.throws(()=>payload(state,{...args,application_no:'foreign',kind:'docx'}))
  assert.throws(()=>analysis('2026Q2',stats))
  assert.throws(()=>analysis(q,{...stats,rows:[]}))
  assert.deepEqual(analysis(q,stats).top.map(t=>t.over),[52000,28000,15000])
  assert.deepEqual(analysis(q,{...stats,rows:stats.rows.slice(2,3)}).top,[])
})
test('角色和外部工具隔离',()=>{
  for(const role of ['lead','approval','policy'])for(const name of ['bash','run_code','web_fetch','mcp__yunfan_oa__submit_application','mcp__yunfan_oa__withdraw_application'])assert.ok(enforce(role,{name}))
  assert.ok(enforce('lead',{name:'weknora_search'}))
  assert.ok(enforce('policy',{name:'mcp__yunfan_oa__whoami'}))
  assert.ok(enforce('approval',{name:'subagent'}))
  assert.ok(enforce('lead',{name:'subagent',arguments:{agent_preset:'unknown'}}))
  assert.ok(enforce('approval',{name:'mcp__yunfan_oa__query_expense_stats',arguments:{}}))
})
process.env.YF_WORK=resolve('验收/临时/离线样例')
process.env.YF_PYTHON=resolve('.runtime/DeepSeek Harness.app/Contents/Resources/runtime/primary-runtime/dependencies/python/bin/python3')
mkdirSync(process.env.YF_WORK,{recursive:true})
for(const kind of ['xlsx','docx','pptx'])test('离线生成并回读 '+kind,async()=>{
  const output=await officeDefinition(()=>state).execute({kind,...args,quarter:q},{signal:AbortSignal.timeout(18000)})
  assert.ok(existsSync(output.match(/\]\((.*)\)/)[1]))
})
