import {addSources,conflicts} from './evidence.js'
import {discountApproval,approvalIssue,quoteGapIssue} from './discount.js'

// A turn's evidence is local to this browser tab. Never share across accounts.
export function checks(person){
 const index=new Map(),titles=new Map()
 let comparison,form
 function record(name,args,result){
  if(name==='weknora_search'){
   addSources(index,{results:result})
   for(const hit of result)titles.set(hit.knowledge_id,hit.document)
  }
  if(name==='weknora_read_document')addSources(index,{title:titles.get(args.knowledge_id),content:result})
  if(name==='get_form_schema'&&args.form_code==='DISCOUNT')form=result.form||result.schema||result
  if(name==='yunfan_check'&&result.报价对比)comparison=result.报价对比
 }
 function verify(value){
  const bad=conflicts(value,index)
  if(bad.length)return '回复中的文件名称与文号不符。请以核实的文件为准。'+bad.join('、')
  const approval=discountApproval(form,comparison?.折扣,person)
  return quoteGapIssue(value,comparison)??approvalIssue(value,comparison,approval)??value
 }
 function pending(){
  if(!comparison)return
  const approval=discountApproval(form,comparison.折扣,person)
  const {按单价:a,按整单:b,差额说明}=comparison
  return ['请先选定计价方式，本轮未生成可提交的申请。',
   '按单价计算，原价合计 '+a.原价合计+' 元，成交总价 '+a.成交总价+' 元。',
   '按整单计算，原价合计 '+b.原价合计+' 元，成交总价 '+b.成交总价+' 元。',
   差额说明,approval?.note].filter(Boolean).join('\n')
 }
 return {record,verify,pending}
}
