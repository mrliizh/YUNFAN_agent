import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {checkExpense} from '../plugins/yunfan-write-guard/expense.js'
const read=s=>JSON.parse(readFileSync('课程资料/原始附件/Yunfan-Work-1.0/'+s+'.json'))
function inputs() {
  const {original,validRequest:{data}}=read('fixtures/shanghai')
  const row={form_code:'TRIP',application_no:data.trip_no,status:'已通过',reimbursed:false}
  return {mine:[row],trip:{...row,reimbursed:null,data:original},data,schema:read('contracts/TRAVEL_EXPENSE'),today:'2026-12-14',level:'P6',lodgingLimit:600}
}
test('A04 独立回放课程 OA 校验样例，命中相同字段、规则和拒绝结果，保留原始金额',()=>{
  const v=inputs()
  const {invalidRequest,invalidResult}=read('fixtures/shanghai')
  v.data=structuredClone(invalidRequest.data)
  const rejected=checkExpense(v)
  assert.equal(rejected.ok,false)
  assert.equal(invalidResult.ok,false)
  assert.equal(invalidResult.application_no,undefined)
  assert.deepEqual(rejected.errors.map(e=>e.code),invalidResult.violations.map(e=>e.rule))
  assert.equal(rejected.errors[0].field,'items[2].amount')
  assert.equal(invalidResult.violations[0].rule,'R-TRV-02')
  const hotel=v.data.items[2]
  assert.deepEqual([hotel.amount,hotel.nights,hotel.amount/hotel.nights,v.lodgingLimit],[1800,2,900,600])
  assert.deepEqual(v.data,invalidRequest.data)
})
test('票据逐笔汇总，不使用原申请的预算，改单重算',()=>{
  const v=inputs()
  assert.deepEqual(checkExpense(v),{ok:true,count:5,total:2730,byType:{城市间交通:1340,住宿:1180,市内交通:210}})
  v.data.items[4].amount=114
  assert.equal(checkExpense(v).total,2720)
  assert.equal(v.trip.data.lodging_per_night,600)
})
for(const [label,change,code] of [
  ['住宿超标不改数',v=>v.data.items[2].amount=1800,'R-TRV-02'],
  ['同日合并车费',v=>v.data.items[4].date=v.data.items[3].date,'R-TRV-03'],
  ['逾期',v=>v.today='2027-01-10','R-TRV-04'],
  ['重复票号',v=>v.used=[v.data.items[0].invoice_no],'重复票号'],
  ['抬头错误',v=>v.data.items[1].invoice_title='其他单位','R-TRV-05'],
  ['已报销',v=>v.mine[0].reimbursed=true,'R-TRV-06'],
  ['非本人单据',v=>v.mine=[],'R-TRV-01'],
  ['未填票号',v=>delete v.data.items[2].invoice_no,'R-GEN-01'],
  ['小数精度',v=>v.data.items[3].amount=10.001,'R-GEN-01']
])test(label,()=>{
  const v=inputs()
  change(v)
  const before=structuredClone(v),result=checkExpense(v)
  assert.equal(result.ok,false)
  assert.ok(result.errors.some(e=>e.code===code))
  assert.deepEqual(v,before)
})
