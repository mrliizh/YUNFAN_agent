import {profile} from '../lib/identity.js'
import {calculate} from '../public/office.js'
import Excel from 'exceljs'
import {createRequire} from 'node:module'
import {Document,Packer,Paragraph,TextRun} from 'docx'
// pptxgenjs 4 ships an unmarked .es.js file. Use its explicit CJS entry on Node 22.
const require=createRequire(import.meta.url)
const PowerPoint=require('pptxgenjs')
const money=x=>Math.abs(x).toLocaleString('zh-CN',{maximumFractionDigits:2})
const label=x=>x>0?'超支':x<0?'结余':'持平'
const txt=x=>String(x??'').replace(/[\x00-\x1f]/g,' ').slice(0,180)
const blue='1F6FEB',red='CC3B31',dark='13243F',sub='526480'
const time=()=>calculate({}).今天
async function slide(q,r){
 if(r.部门数>12)throw Error()
 const ppt=new PowerPoint()
 ppt.layout='LAYOUT_WIDE';ppt.author='云帆 Work';ppt.title=q+' 差旅费用分析'
 const s=ppt.addSlide()
 const draw=(str,x,y,w,h,size,color=dark,bold=false)=>s.addText(str,{x,y,w,h,fontFace:'Microsoft YaHei',fontSize:size,color,bold,margin:0,fit:'shrink',align:'left',valign:'middle'})
 draw(q+'     /     云帆科技      +      差旅费用',.6,.35,8,.3,13,blue,true)
 draw('全公司差旅'+label(r.净差额)+(r.净差额?' '+money(r.净差额)+' 元':'')+'，'+r.超支部门数+' 个部门超出预算',.6,.85,12.1,.67,26,dark,true)
 const rows=[['部门','实际（元）','预算（元）','差额（元）'].map(t=>({text:t,options:{fill:dark,color:'FFFFFF',bold:true}}))]
 for(const [i,d] of r.部门明细.entries())rows.push([txt(d.部门),money(d.合计),money(d.预算),label(d.超支额)+' '+money(d.超支额)].map(text=>({text,options:{bold:i<3&&d.超支额>0,color:d.超支额>0?red:dark,fill:i%2?'F0F5FC':'F8FAFE'}})))
 s.addTable(rows,{x:.6,y:1.9,w:8.1,colW:[2.2,1.82,1.82,2.26],rowH:Math.min(.54,4.45/rows.length),margin:.055,border:{pt:.6,color:'FFFFFF'},fontFace:'Microsoft YaHei',fontSize:rows.length>9?10:12,align:'center',valign:'middle',autoPage:false})
 const facts=[['实际支出',r.实际合计],['超支部门合计',r.超支额合计],['超支前 '+r.前三名.length+' 名合计',r.前三名超支合计]]
 facts.forEach(([k,v],i)=>{draw(k,9.2,1.94+i*1.03,3.5,.25,12,sub);draw(money(v)+' 元',9.2,2.24+i*1.03,3.5,.55,22,i?red:blue,true)})
 draw(r.超支部门数?'建议优先复核超支部门的出差频次和单次成本。':'建议持续跟踪实际支出与预算的差额。',9.2,5.25,3.5,.88,14)
 draw('来源  ·  课堂 OA 费用统计  '+q+'     /     '+time(),.6,6.84,7,.3,10,sub)
 draw('云帆科技  ·  财务分析  ·  内部资料',9.2,6.84,3.7,.3,10,sub)
 return Buffer.from(await ppt.write({outputType:'nodebuffer'}))
}
function trip(t){
 const n=calculate({start_date:t.start_date,end_date:t.end_date}).期间.跨夜数
 if(!n&&n!==0||n<0||n>365||!t.destination||!t.purpose)throw Error()
 const items=[['往返交通',t.transport_budget,1],['住宿',t.lodging_per_night,n],['市内交通',t.local_transport_budget,1]].filter(x=>x[2])
 const sum=calculate({lines:items.map(([label,unit_price,quantity])=>({label,unit_price,quantity}))}).合计元
 return {n,items,sum}
}
async function book(q,r,t){
 const wb=new Excel.Workbook(),ws=wb.addWorksheet(r?'差旅分析':'出差预算')
 ws.columns=[{width:28},{width:21},{width:21},{width:23}]
 ws.mergeCells('A1:D1');ws.getCell('A1').value=r?q+'  部门差旅支出（元）':txt(t.destination)+'  出差预算草稿（元）'
 ws.mergeCells('A2:D2');ws.getCell('A2').value=r?'课堂 OA  ·  正数为超支，负数为结余':txt(t.start_date)+' 至 '+txt(t.end_date)+'  ·  价格为预算，尚未预订'
 ws.addRow(r?['部门','实际','预算','差额']:['项目','单价','数量','小计'])
 const arr=r?r.部门明细.map(d=>[txt(d.部门),d.合计,d.预算]):trip(t).items
 for(const [i,[a,b,c]] of arr.entries()){
  const j=i+4
  ws.addRow([a,b,c,{formula:'B'+j+(r?'-':'*')+'C'+j,result:Math.round((r?b-c:b*c)*100)/100}])
 }
 const end=ws.lastRow.number
 const total=col=>({formula:'SUM('+col+'4:'+col+end+')',result:col==='D'?(r?r.净差额:trip(t).sum):col==='C'?r.预算合计:r.实际合计})
 ws.addRow(['合计',r?total('B'):null,r?total('C'):null,total('D')])
 ws.eachRow((row,i)=>{row.height=i===1?34:24;row.eachCell((c,k)=>{
  const emphasis=i===1||i===3
  c.font={name:'Microsoft YaHei',size:i===1?15:11,bold:emphasis||i===end+1,color:{argb:'FF'+(emphasis?'FFFFFF':i>3&&k===4&&r&&c.result>0?red:dark)}}
  c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF'+(i===1?dark:i===3?blue:i===end+1?'DCEAFE':i%2?'F4F7FC':'FFFFFF')}}
  c.alignment={vertical:'middle',horizontal:k===1?'left':'right',indent:1}
  if(i>3&&k>1)c.numFmt=(!r&&k===3)?'0':'#,##0.00;[Red]-#,##0.00;0.00'
 })})
 ws.views=[{showGridLines:false,state:'frozen',ySplit:3}]
 ws.headerFooter.oddFooter='&L云帆科技 · 内部资料&R&P / &N'
 return Buffer.from(await wb.xlsx.writeBuffer())
}
async function plan(t){
 const {n,sum}=trip(t)
 const line=(s,size=23,c=dark,bold=false)=>new Paragraph({spacing:{before:115,after:140},children:[new TextRun({text:s,font:'Microsoft YaHei',size,color:c,bold})]})
 const doc=new Document({creator:'云帆 Work',sections:[{children:[
  line('云帆科技     /     出差申请草稿',20,blue,true),line(txt(t.destination)+' 出差行程',42,dark,true),
  line(txt(t.start_date)+' 至 '+txt(t.end_date)+'   ·   '+(n+1)+' 天 '+n+' 晚'),
  line('出差目的',26,blue,true),line(txt(t.purpose)),line('拜访对象    '+txt(t.visit_target||'待确认')),
  line('行程安排',26,blue,true),line(txt(t.start_date)+'    前往'+txt(t.destination)+'，交通方式为'+txt(t.transport_mode)+'。'),
  line('会谈时间和地址待确认。具体班次及住宿尚未预订。'),line(txt(t.end_date)+'    计划返程。'),
  line('费用预算',26,blue,true),line('预计合计 '+money(sum)+' 元，最终金额以审批和实际票据为准。'),
  line('云帆科技   ·   差旅管理   ·   内部资料      '+time(),18,sub)
 ]}]})
 return Packer.toBuffer(doc)
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 try{
  if(req.method!=='POST'||req.headers.origin!=='https://'+req.headers.host||!req.headers['content-type']?.startsWith('application/json')||JSON.stringify(req.body).length>55000)throw Error()
  const key=req.headers.authorization?.match(/^Bearer ([!-~]{8,512})$/)?.[1]
  if(!key)return res.status(401).json({error:'请先登录。'})
  await profile(key,req.headers)
  const {kind,stats,travel:t}=req.body,q=stats?.quarter
  let r
  if(stats){
   if(!/^20\d\dQ[1-4]$/.test(q)||stats.rows.length>150)throw Error()
   r=calculate({rows:stats.rows}).费用分析
   if(r.实际合计!==stats.total?.合计||r.预算合计!==stats.total?.预算)throw Error()
  }
  const file=kind==='pptx'&&r?await slide(q,r):kind==='docx'&&t?await plan(t):kind==='xlsx'?await book(q,r,t):null
  if(!file)throw Error()
  res.setHeader('Content-Type','application/octet-stream')
  res.setHeader('Content-Disposition','attachment; filename="yunfan.'+kind+'"')
  res.status(200).end(file)
 }catch(e){res.status(e?.safe?e.status:400).json({error:e?.safe||'无法导出，请检查季度统计或出差字段。'})}
}
