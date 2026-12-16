import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
const run=fileURLToPath(new URL('../../scripts/office.py',import.meta.url))
export function analysis(q,data){
  if(!/^\d{4}Q[1-4]$/.test(q)||!data?.source||data.unit!=='元'||!data.rows?.length)throw Error('该季度暂无可核实的 OA 数据。')
  const period=String(data.quarter).replace(/\s/g,'').replace(/年第([一二三四1-4])季度/,(_,i)=>'Q'+({一:1,二:2,三:3,四:4}[i]||i))
  if(q!==period)throw Error('返回的季度不符，未生成报告。')
  const rows=data.rows.map(r=>{
    if(!r.部门||![r.合计,r.预算].every(Number.isFinite))throw Error('部门数据不完整。')
    return {name:r.部门,actual:r.合计,budget:r.预算,over:Math.round((r.合计-r.预算)*100)/100}
  }).sort((a,b)=>b.over-a.over)
  return {quarter:q,source:data.source,rows,top:rows.filter(r=>r.over>0).slice(0,3)}
}
export function summary({quarter,rows,top,source}){
  const total=(items,key)=>items.reduce((s,v)=>s+Math.round(v[key]*100),0)/100
  const fmt=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:2})
  const count=rows.filter(r=>r.over>0).length
  const net=total(rows,'over')
  const ranking=top.length ? '其中超支最多的 '+top.length+' 个部门合计超支 '+fmt(total(top,'over'))+' 元（'+top.map(r=>r.name+' '+fmt(r.over)+' 元').join('、')+'）。' : ''
  return quarter+' 共 '+rows.length+' 个部门，实际 '+fmt(total(rows,'actual'))+' 元，预算 '+fmt(total(rows,'budget'))+' 元，'+(net>0?'净超支 '+fmt(net)+' 元':net<0?'结余 '+fmt(-net)+' 元':'收支与预算持平')+'。共 '+count+' 个部门超支。'+ranking+'来源为'+source+'。'
}
export function payload(state,a){
  if(!state?.me?.工号||!state.skills.has('yunfan-templates'))throw Error('请先读取本人身份并加载 yunfan-templates。')
  const base={name:state.me.姓名,dept:state.me.部门,level:state.me.职级,kind:a.kind}
  if(a.kind==='pptx')return {...base,...analysis(a.quarter,state.stats.get(a.quarter))}
  const invoice=state.details.get(a.application_no)
  if(a.application_no&&(!invoice||invoice.form_code!=='TRIP'||invoice.application_no!==a.application_no))throw Error('请先核实本人出差申请详情。')
  if(!['xlsx','docx'].includes(a.kind))throw Error('不支持的文件类型。')
  if(!state.docs.length||!state.skills.has('yunfan-travel'))throw Error('请先核对制度原文和差旅技能。')
  if(!invoice&&state.schema?.form_code!=='TRIP')throw Error('请先查出差表单。')
  const trip=invoice?.data||a.trip
  if(!trip?.purpose||!trip.destination||!trip.transport_mode||!a.basis?.trim())throw Error('缺少行程、交通、事由或制度依据。')
  if(!invoice&&state.intent){
    const x=state.intent
    if(x.from!==trip.start_date||x.to!==trip.end_date||x.city!==trip.destination)
      throw Error('本人原始行程为 '+x.city+' '+x.from+' 至 '+x.to+'，请按该日期制作草稿。')
  }
  const days=(Date.parse(trip.end_date)-Date.parse(trip.start_date))/86400000
  if(!Number.isInteger(days)||days<0||days>90||![trip.transport_budget,trip.local_transport_budget,trip.lodging_per_night].every(v=>Number.isFinite(v)&&v>=0)||!Number.isInteger(trip.nights??days)||(trip.nights??days)<0)throw Error('请先核对起止日期、晚数和分项金额。')
  const total=trip.transport_budget+(trip.nights??days)*trip.lodging_per_night+trip.local_transport_budget
  if(invoice&&Math.abs(total-invoice.amount)>0.005)throw Error('明细与原单合计不符。')
  return {...base,trip:{...trip,nights:trip.nights??days},no:invoice?.application_no||'预算草稿 · 尚未提交',basis:a.basis}
}
export function officeDefinition(getState){
  return {name:'yunfan_office',description:'按当前对话核实的 OA 数据制作一份文件。PPT 传 quarter。出差已有单号先查详情，传 application_no 和 basis。未提交的行程草稿传完整 TRIP 表单 data 到 trip 和制度条款到 basis。失败时只重做文件。',
    parameters:{type:'object',properties:{kind:{type:'string',enum:['pptx','docx','xlsx']},quarter:{type:'string'},application_no:{type:'string'},basis:{type:'string'},trip:{type:'object',additionalProperties:true}},required:['kind'],additionalProperties:false},
    output:{schema:{type:'string'},render:(_,v)=>[{type:'text',text:v}]},
    async execute(args,exec){
      const data=payload(getState(exec),args)
      const {file,path}=await produce(data,exec.signal)
      const brief=data.kind==='pptx'?summary(data)+'\n':''
      return '已生成并回读校验。请按以下摘要和链接交付，不添加个人单据或推断统计口径。\n'+brief+'['+file+']('+path+')'
    }}
}
export async function produce(data,signal){
      const dir=process.env.YF_WORK
      const file=await new Promise((resolve,reject)=>{
        const proc=execFile(process.env.YF_PYTHON,['-I',run],{cwd:dir,timeout:25000,signal,env:{PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8'}},(err,out)=>{
          if(err)return reject(Error('文件生成或回读失败，请只重新生成文件。'))
          resolve(out.trim())
        })
        proc.stdin.end(JSON.stringify(data))
      })
      const path=join(dir,'云帆Work产出',file)
      if(!existsSync(path))throw Error('文件未找到，请重新生成。')
      return {file,path}
}
