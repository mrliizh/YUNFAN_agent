import {checks} from './check.js'
import {I,CHIPS,SUGGESTIONS} from './brand.js'
import {calculate} from './office.js'
const $=s=>document.querySelector(s)
const el=(tag,cls,...children)=>{const n=document.createElement(tag);n.className=cls;n.append(...children);return n}
const div=(cls,...children)=>el('div',cls,...children)
const btn=(text,fn,cls='outline')=>{const b=el('button',cls,text);b.onclick=fn;return b}
const icon=(name,size=17)=>{
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg')
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:size,height:size,stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round',fill:'none','aria-hidden':'true'}))svg.setAttribute(k,v)
 for(const d of I[name]||[]){const p=document.createElementNS(ns,'path');p.setAttribute('d',d);svg.append(p)}
 return svg
}
Object.assign(I,{user:['M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0'],panel:['M3 4h18v16H3zM14 4v16'],up:['M12 21V3m-7 7 7-7 7 7'],x:['m5 5 14 14M5 19 19 5'],settings:['M12 21a9 9 0 1 0 0-18 9 9 0 1 0 0 18M12 11v5m0-9v.1']})
for(const n of document.querySelectorAll('[data-i]')){n.prepend(icon(n.dataset.i,n.closest('#rail')?21:16));if(n.title)n.setAttribute('aria-label',n.title)}
for(let i=0;i<30;i++){
 const p=document.createElementNS('http://www.w3.org/2000/svg','path')
 for(const [k,v] of Object.entries({d:'M-10 '+(65+i*1.3)+' C65 '+(10+i*3.8)+' 100 '+(145-i*3.5)+' 180 '+(48+i*1.25)+' Q220 '+(-2+i*1.3)+' 255 '+(19+i*2.6),fill:'none',stroke:i<14?'#85B9FF':'#9B9CFF',opacity:.68-i*.016,'stroke-width':.86}))p.setAttribute(k,v)
 $('#waves').append(p)
}
const dialog=$('#modal'),area=$('#inside'),input=$('#input'),chat=$('#chat')
let oaKey=null,services={},me=null,apps=null,question=0,threads=[],current=null,busy=false,timer,working=false,version=0
const close=()=>{if(!working)dialog.close()}
$('#close').onclick=close
dialog.oncancel=e=>{if(working)e.preventDefault()}
dialog.addEventListener('close',()=>{if(!dialog.open)area.replaceChildren()})
function modal(title,...nodes){$('#modalTitle').textContent=title;area.replaceChildren(...nodes);if(!dialog.open)dialog.showModal();dialog.scrollTop=0}
function notify(s){const n=$('#toast');n.hidden=false;n.textContent=s;clearTimeout(timer);timer=setTimeout(()=>n.hidden=true,3200)}
const text=x=>typeof x==='string'?x:JSON.stringify(x,null,2)
const box=s=>div('pre box',text(s))
const list=(title,desc,fn)=>{const b=btn('',fn,'list');b.append(el('span','',title,el('small','',desc)),icon('right'));return b}
const pretty=s=>s.replace(/[\u202a-\u202e\u2066-\u2069]/g,'')
const hideDrawer=()=>{document.body.classList.remove('drawer');$('#shade').hidden=true}
$('#shade').onclick=hideDrawer
function compose(s){hideDrawer();close();input.value=s;input.focus()}
function refresh(){
 const p=apps?.filter(a=>a.status==='审批中')
 $('#pending').replaceChildren(el('b','',String(p?.length??'—')),'张单据审批中')
 $('#approver').textContent=!me?'连接 OA 查看进度':!apps?'查看我的单据':p.length?(p[0].current_approver?'当前由'+p[0].current_approver+'审批':'点击查看详情'):'暂无审批中的单据'
 $('#identity').replaceChildren(el('b','',me?.姓名?.slice(-1)||'帆'),el('span','',me?.姓名||'访客',el('small','',me?[me.部门,me.职级].filter(Boolean).join(' · '):'使用自己的账号')),icon('ext',15))
 $('#accountState').textContent=services.ai?'课堂模型':'模型未开通'
 $('#model').disabled=!services.ai
 $('#scope').textContent=me?['OA',services.kb?'知识库':''].filter(Boolean).join(' · '):''
 $('#suggestion').textContent=SUGGESTIONS[question]
 $('#home').hidden=!!current;chat.hidden=!current
 $('#recent').replaceChildren(...threads.map(t=>btn(t.name,()=>view(t),t===current?'selected':'')))
}
function bottom(){$('#scroll').scrollTop=$('#scroll').scrollHeight}
function view(t){if(busy)return notify('请等本次任务结束。');hideDrawer();close();current=t;chat.replaceChildren(...(t?.rows||[]));refresh();bottom()}
function append(n){current.rows.push(n);chat.append(n);bottom();return n}
const login=$('#login'),workspace=$('#workspace'),secret=$('#oaKey'),consent=$('#consent'),enter=$('#enter'),feedback=$('#feedback')
const mask=visible=>{
 secret.type=visible?'text':'password'
 $('#reveal').setAttribute('aria-pressed',String(visible))
 $('#reveal').setAttribute('aria-label',visible?'隐藏密钥':'显示密钥')
}
$('#reveal').onclick=()=>mask(secret.type==='password')
function reset(){
 version++;oaKey=null;services={};me=null;apps=null;threads=[];current=null
 workspace.hidden=workspace.inert=true
 login.hidden=false;mask(false);secret.value='';consent.checked=false;feedback.textContent=''
 input.value='';dialog.close();area.replaceChildren();chat.replaceChildren()
 $('#toast').hidden=true;hideDrawer();refresh()
}
function disconnect(){
 if(working)return notify('正在等待 OA 办理结果，请稍后退出。')
 reset()
 location.reload()
}
window.addEventListener('pagehide',reset)
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
$('#signIn').onsubmit=async event=>{
 event.preventDefault()
 if(enter.disabled||!consent.checked||me)return
 const oa=secret.value.trim()
 if(!/^yf_[A-Za-z0-9_-]{8,509}$/.test(oa)){
  feedback.textContent='请填写课堂开户时领取的 OA Key。';secret.focus();return
 }
 const turn=++version
 feedback.textContent='';mask(false);secret.value=''
 enter.textContent='正在验证…';enter.disabled=secret.disabled=consent.disabled=true
 try{
  const {person:profile,services:available}=await api('login',{},oa)
  if(turn!==version)return
  if(!profile?.工号)throw Error('未能核实账号，请重新登录。')
  oaKey=oa;services=available;me=profile;apps=null
  consent.checked=false;login.hidden=true;workspace.inert=workspace.hidden=false
  refresh()
  $('#title').focus()
  api('list').then(items=>{if(oaKey===oa){apps=items;refresh()}}).catch(()=>{})
 }catch(e){if(turn===version)feedback.textContent=e.message}
 finally{enter.disabled=secret.disabled=consent.disabled=false;enter.textContent='登录'}
}
const service=op=>op==='chat'?'ai':['libraries','documents','read','search'].includes(op)?'kb':'oa'
async function api(op,args={},key=oaKey){
 if(!key)throw Error('请先登录。')
 const s=service(op)
 const headers={'Content-Type':'application/json','Authorization':'Bearer '+key,'X-Yunfan-Service':s,'X-Classroom-HTTP':'accepted'}
 if(op==='commit')headers['X-Yunfan-Confirm']='once'
 let r,d
 try{r=await fetch('/api/work',{method:'POST',headers,body:JSON.stringify({op,args}),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(s==='ai'?93000:68000)});d=await r.json()}
 catch{throw Error(op==='commit'?'结果待核实，先查单，不要重复操作。':'连接超时或服务不可用，请稍后重试。')}
 if(r.status===401&&key===oaKey&&!working)disconnect()
 if(!r.ok)throw Error(d.error||'请求失败，请稍后再试。')
 return d.data
}
function account(){
 if(!me)return
 const profile=[me.姓名,me.工号,me.部门,me.职级].filter(Boolean).join(' · ')
 const status=enabled=>enabled?'站点已配置':'暂未开通，请联系管理员'
 modal('我的账号',div('report',profile),div('note','课堂 OA · 已登录'),
  div('note','AIHubMix 模型 · '+status(services.ai)),div('note','只读知识库 · '+status(services.kb)),
  div('note','仅需本人的 OA Key。模型使用站点额度，请只处理虚构课堂业务。退出将清空本页对话及草稿。'),
  div('inline',btn('使用说明',about),btn('退出登录',disconnect,'primary')))
}
async function page(title,fn){
 modal(title,div('note','正在读取…'));const node=area.firstChild
 try{const rows=await fn();if(node.isConnected&&dialog.open)modal(title,...rows)}
 catch(e){if(node.isConnected)modal(title,div('error',e.message),div('inline',btn('查看账号',account)))}
}
function bills(){
 if(!oaKey)return
 page('我的单据',async()=>{
  const data=await api('list');apps=data;refresh()
  return [div('inline',btn('刷新',bills),btn('新建申请',forms)),...(data.length?data.map(x=>list(x.title||x.form||x.application_no,[x.status,x.application_no,x.current_approver].filter(Boolean).join(' · '),()=>detail(x.application_no))):[div('note','暂无单据')])]
 })
}
function detail(no){page('单据详情',async()=>{
 const d=await api('detail',{application_no:no})
 const buttons=[btn('返回列表',bills)]
 if(d.status==='审批中')buttons.push(btn('准备撤回',()=>compose('请帮我撤回 '+no+'，先核实申请并向我确认撤回原因。')))
 if(d.status==='已通过'&&d.form_code==='TRIP'&&!d.reimbursed)buttons.push(btn('准备报销',()=>compose('帮我核对 '+no+' 的报销条件和已有记录。')))
 return [el('h3','',d.title||no),div('note',no+' · '+d.status+' '+(d.current_approver||'')),box(d.data||d),box(d.approval_flow||d.approval_chain||d.status),div('inline',...buttons)]
})}
function forms(){page('新建申请',async()=>(await api('forms')).map(x=>list(x.name,x.form_code,()=>compose('我要办理'+x.name+'，请先查询我的资料、制度和实时表单，列出缺少的内容。'))))}
function library(){
 if(!services.kb)return notify('站点知识库暂未开通，请联系管理员。')
 page('资料库',async()=>{
 const libs=await api('libraries')
 return libs.length?libs.map(k=>list(k.name,'查看文件',()=>page(k.name,async()=>[btn('全部资料库',library),...(await api('documents',{id:k.id})).map(d=>list(d.title,d.status||'',()=>page(d.title,async()=>[btn('全部资料库',library),div('pre',await api('read',{knowledge_id:d.id}))])))]))):[div('note','当前账号暂无可访问的知识库。')]
 })
}
function skills(){
 const items=[['制度查询',0],['差旅办理',2],['表单办理',6],['费用分析',4],['文件模板',5],['业务风险核对',1]]
 modal('办公技能',div('note','选择技能后会填入示例，按需改写后发送。'),...items.map(([name,i])=>list(name,CHIPS[i][2],()=>compose(CHIPS[i][2]))))
}
function history(){
 const search=el('input',''),rows=div('');search.placeholder='搜索本页最近任务'
 const run=()=>{const matches=threads.filter(t=>t.name.includes(search.value));rows.replaceChildren(...matches.map(t=>list(t.name,'打开任务',()=>view(t))));if(!matches.length)rows.append(div('note','暂无匹配的任务。'))}
 search.oninput=run;modal('搜索任务',search,rows);run()
}
function about(){modal('云帆 Work · __VERSION__',div('pre','在线课堂工作台\\n\\n使用本人的课堂 OA Key 登录。站点提供模型和只读知识库。对话和所需的工具结果会发送至 AIHubMix，模型使用站点额度。课堂 OA 和知识库使用明文 HTTP，请仅使用课堂虚构资料。\\n\\n对话、连接和草稿只在当前页面保留。刷新或退出后会清空，已办理的 OA 单据仍以课堂系统为准。文件需自行下载。\\n\\n本网页不读写 Mac 办公区，不运行后台定时任务。'.replaceAll('\\n','\n')),div('inline',btn('我的账号',account)))}
const actions={logout:disconnect,account,bills,skills,about,search:history,kb:library,home:()=>view(null),new:()=>{view(null);if(!busy)compose('')},toggle:()=>{if(innerWidth<=850){document.body.classList.toggle('drawer');$('#shade').hidden=!document.body.classList.contains('drawer')}else document.body.classList.toggle('folded')},suggest:()=>compose(SUGGESTIONS[question]),shuffle:()=>{question=(question+1)%SUGGESTIONS.length;refresh()}}
for(const n of document.querySelectorAll('[data-action]'))n.onclick=()=>{if(n.dataset.action!=='toggle')hideDrawer();actions[n.dataset.action]()}
for(const i of [2,3,6,0,1,4,5]){
 const [name,ic,s]=CHIPS[i],pill=[0,1,4,5].includes(i),b=btn('',()=>compose(s),'')
 b.append(el('span','yf-symbol yf-'+ic,icon(ic,16)),name);if(!pill)b.append(icon('right',14));$(pill?'.yf-shortcuts':'.yf-forms').append(b)
}
refresh()
function download(kind,params,name){
 const b=btn(name,async()=>{
  b.disabled=true
  try{
   const r=await fetch('/api/export',{method:'POST',headers:{'Content-Type':'application/json','X-Classroom-HTTP':'accepted','Authorization':'Bearer '+oaKey},credentials:'omit',redirect:'error',cache:'no-store',body:JSON.stringify({kind,...params})})
   if(r.status===401)return disconnect()
   if(!r.ok)throw Error()
   const blob=await r.blob(),a=el('a','')
   a.href=URL.createObjectURL(blob);a.download='云帆_'+name+'.'+kind;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }catch{notify('导出未完成，请检查表单或统计数据。')}finally{b.disabled=false}
 })
 return b
}
const traceNames={whoami:'核对本人资料',list_forms:'查看表单',get_form_schema:'核对表单字段',list_my_applications:'查本人单据',get_application:'查看单据详情',query_expense_stats:'核算季度支出',weknora_list_knowledge_bases:'查看资料库',weknora_search:'查询制度',weknora_read_document:'核对正文',yunfan_check:'核对日期与金额',prepare_application:'准备申请草稿',prepare_withdrawal:'准备撤回清单'}
const ops={whoami:'me',list_forms:'forms',get_form_schema:'schema',list_my_applications:'list',get_application:'detail',query_expense_stats:'stats',weknora_list_knowledge_bases:'libraries',weknora_search:'search',weknora_read_document:'read'}
function reviewCard(draft){
 const thread=current,submit=draft.action==='submit'
 const notice=div('note','未执行 · 五分钟内有效')
 const b=btn(submit?'核对并提交':'核对撤回',()=>{
  if(busy||working||b.disabled)return
  const no=btn('拒绝',()=>{b.disabled=true;notice.textContent='已拒绝，未写入。';thread.draft=null;close()})
  const yes=btn('允许一次',async e=>{
   if(!e.isTrusted||working||b.disabled||thread.draft!==b)return
   working=true;b.disabled=no.disabled=yes.disabled=true;$('#close').disabled=true;yes.textContent='处理中…'
   let status
   try{
    const r=await api('commit',draft)
    status=r.ok?'OA 回执 · '+r.application_no+' · '+r.status:'未通过校验 · '+text(r.violations)
    if(r.ok)notice.after(btn('查看单据',()=>detail(r.application_no)))
   }catch(e){status=e.message}
   notice.textContent=status;thread.messages.push({role:'assistant',content:'网页办理结果：'+status})
   working=false;$('#close').disabled=false;thread.draft=null;close();bottom()
   try{apps=await api('list');refresh()}catch{}
  },'primary')
  modal('最后确认 · '+(submit?'提交':'撤回'),div('note','课堂 OA · '+draft.person),div('pre',pretty(draft.summary)),el('details','',el('summary','','完整参数'),box(draft.input)),div('inline',no,yes))
 },'primary')
 if(thread.draft)thread.draft.disabled=true
 thread.draft=b
 const buttons=div('inline',b)
 if(draft.input.form_code==='TRIP')buttons.append(download('xlsx',{travel:draft.input.data},'出差预算'),download('docx',{travel:draft.input.data},'出差行程'))
 append(div('results',div('report',submit?'申请核对':'撤回核对'),div('pre',pretty(draft.summary)),notice,buttons))
}
function renderStats(s){
 const r=s.核算
 const nums='实际 '+r.实际合计.toLocaleString()+' 元  ·  预算 '+r.预算合计.toLocaleString()+' 元'
 append(div('results',div('report',s.quarter+'  差旅费用'),div('note',nums),div('pre',r.部门明细.map(x=>x.部门+'　'+(x.超支额>0?'超支':x.超支额<0?'结余':'持平')+' '+Math.abs(x.超支额).toLocaleString()+' 元').join('\n')),
 div('inline',download('xlsx',{stats:s},'季度明细'),download('pptx',{stats:s},'一页汇报'))))
}
function reply(s){
 const d=div('msg')
 for(const [i,x] of pretty(s).split('**').entries())d.append(i%2?el('strong','',x):x)
 append(d)
}
async function send(){
 if(busy||working||!me)return
 const value=input.value.trim()
 if(!value)return input.focus()
 if(!services.ai)return notify('站点模型暂未开通，请联系管理员。')
 if(value.includes(oaKey)||/(?:yf_|sk-|wk-)[\w-]{10,}/i.test(value))return notify('请勿在对话中发送密钥。')
 busy=true;$('#send').disabled=true;$('#send').textContent='处理中'
 try{
 if(!current){current={name:value.slice(0,60),rows:[],messages:[]};threads.unshift(current)}
 if(current.draft){current.draft.disabled=true;current.draft=null}
 if(current.quotePending&&/^(?:好|可以|同意|没问题|确认|是的|无误|核对无误)(?:这版|以上|这份|提交|申请|审批|[，。！!\s])*$/u.test(value)){
  return notify('请明确选择按单价或按整单计算，再核对一份报价。')
 }
 input.value='';refresh()
 append(div('msg user',value))
 const logo=el('img','');logo.src='/sail.svg';logo.alt=''
 const state=el('span','note','正在思考…')
 append(div('botHead',logo,'云帆 Work',state))
 const trail=el('details','note',el('summary','','调用记录'))
 trail.hidden=true;append(trail)
 const messages=[...current.messages.slice(-12),{role:'user',content:value}]
 current.messages.push({role:'user',content:value})
 const docs=new Set(),stats=new Set(),check=checks(me)
 for(let i=0;i<9;i++){
  state.textContent='正在思考…'
  const r=await api('chat',{messages,model:$('#model').value})
  const m=r.message
  if(!m.tool_calls?.length){
   if(check.pending())current.quotePending=true
   const answer=check.pending()||check.verify(m.content||'未得到完整回答，请核对连接。')
   reply(answer);current.messages.push({role:'assistant',content:answer.slice(0,10000)});return
  }
  messages.push(m)
  if(m.tool_calls.length>10)throw Error('本轮查询过多，请拆分任务。')
  for(const t of m.tool_calls){
   const name=t.function.name
   if(!Object.hasOwn(traceNames,name))throw Error('该操作不属于已开放的课堂功能。')
   const args=JSON.parse(t.function.arguments||'{}')
   state.textContent=traceNames[name]+'…';trail.hidden=false
   const line=div('note',traceNames[name]+' · 进行中');trail.append(line)
   let result
   try{
    if(name==='yunfan_check')result=calculate(args)
    else if(name==='prepare_application'||name==='prepare_withdrawal'){
     if(name==='prepare_application'&&args.form_code==='DISCOUNT'&&check.pending()){
      current.quotePending=true
      const question=check.pending()
      line.textContent='等待本人选择计价方式'
      reply(question);current.messages.push({role:'assistant',content:question});return
     }
     if(args.form_code==='DISCOUNT'&&current.quotePending&&!/单价|整单|总价|每席|每份|每套|合计|方案[一二12AB]/u.test(value)){
      reply('请明确这份标准价是单价还是整单总价。');return
     }
     const draft=await api('prepare',{action:name==='prepare_application'?'submit':'withdraw',input:args})
     line.textContent=traceNames[name]+' · 未执行'
     if(m.content&&args.form_code!=='DISCOUNT')reply(check.verify(m.content))
     if(args.form_code==='DISCOUNT')current.quotePending=false
     reviewCard(draft)
     current.messages.push({role:'assistant',content:'待用户核对的草稿，未执行：'+draft.summary});return
    }else result=await api(ops[name],args)
    check.record(name,args,result)
    if(name==='query_expense_stats'&&!stats.has(result.quarter)){renderStats(result);stats.add(result.quarter)}
    if(name==='weknora_search')for(const item of result)if(item.document)docs.add(item.document)
    line.textContent=traceNames[name]+' · 完成'
    if(docs.size&&name==='weknora_search')line.append(div('note',[...docs].join(' · ')))
   }catch(e){line.textContent=traceNames[name]+' · '+e.message;trail.open=true;result={error:e.message}}
   messages.push({role:'tool',tool_call_id:t.id,content:text(result).slice(0,20000)})
  }
 }
 throw Error('已到本轮查询上限，请缩小问题范围后继续。')
 }catch(e){if(current)reply(e.message.includes('JSON')?'返回内容不完整，请重新描述需求。':e.message)}
 finally{busy=false;$('#send').disabled=false;$('#send').replaceChildren(icon('up'),'发送');chat.querySelectorAll('.botHead .note').forEach(n=>n.textContent='');bottom()}
}
$('#send').onclick=send
input.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();send()}}
