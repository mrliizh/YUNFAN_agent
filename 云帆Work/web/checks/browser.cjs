const {chromium}=require('playwright')
const {randomUUID}=require('node:crypto')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const dist=path.resolve(process.argv[2])
const site='https://yunfan.example'
const creds=['yf_'+randomUUID(),'yf_'+randomUUID()]
const users=['测试甲','测试乙']
const failures=[]
const csp=Object.fromEntries(JSON.parse(fs.readFileSync(path.join(dist,'vercel.json'))).headers[0].headers.map(h=>[h.key,h.value]))
async function start(){
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']})
 try{
  const ctx=await browser.newContext({serviceWorkers:'block'})
  await ctx.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url())
   if(u.origin!==site){failures.push(u.origin);return route.abort()}
   if(u.pathname==='/api/work'){
    const {op}=request.postDataJSON(),h=request.headers()
    const i=creds.indexOf(h.authorization?.slice(7))
    if(i<0||h['x-classroom-http']!=='accepted')return route.fulfill({status:401,json:{error:'模拟登录失败'}})
    if(creds.some(key=>request.postData().includes(key)))failures.push('credential in body')
    if(op==='libraries')return route.fulfill({json:{data:[{id:'mock',name:'测试制度库'}]}})
    if(op==='chat')return route.fulfill({json:{data:{message:{role:'assistant',content:'回答给'+users[i]}}}})
    const data=op==='login'?{person:{姓名:users[i],工号:'用户'+i,部门:'课堂'},services:{ai:true,kb:true}}:op==='list'?[{title:'测试单据'+i,status:'审批中'}]:undefined
    if(!data)failures.push(op)
    return route.fulfill({json:{data}})
   }
   const p=u.pathname==='/'?'/index.html':u.pathname
   if(!/^\/[a-z]+\.(css|js|svg|html)$/.test(p))return route.abort()
   return route.fulfill({path:dist+'/public'+p,headers:csp})
  })
  const tabs=[]
  for(const [i,viewport] of [{width:1360,height:820},{width:390,height:844}].entries()){
   const p=await ctx.newPage();tabs.push(p);p.setDefaultTimeout(4500)
   p.on('pageerror',e=>failures.push(e.message))
   await p.setViewportSize(viewport);await p.goto(site)
   assert(!await p.locator('#workspace').isVisible())
   if(process.env.SCREENSHOTS)await p.screenshot({path:'login-'+i+'.png'})
   await p.fill('#oaKey','yf_invalid_test')
   await p.click('#enter')
   assert.equal(await p.inputValue('#oaKey'),'yf_invalid_test')
   await p.check('#consent')
   await p.click('#enter')
   await p.getByText('模拟登录失败').waitFor()
   assert.equal(await p.inputValue('#oaKey'),'')
   await p.fill('#oaKey',creds[i]);await p.click('#enter')
   await p.locator('#logout').waitFor()
   await p.waitForFunction(()=>document.querySelector('#pending b').innerText==='1')
   if(process.env.SCREENSHOTS)await p.screenshot({path:'work-'+i+'.png'})
   assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0)
   assert.equal((await p.context().cookies()).length,0)
   assert(!await p.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth))
   await p.click('.yf-progress')
   await p.locator('#inside .list').filter({hasText:'测试单据'+i}).waitFor()
   assert(!(await p.locator('body').innerText()).includes('测试单据'+(1-i)))
   await p.click('#close')
   await p.click('#connection')
   assert.equal(await p.locator('input[type=password]').count(),1)
   assert.equal(await p.locator('#inside input').count(),0)
   assert.match(await p.locator('#inside').innerText(),/站点已配置/)
   await p.click('#close')
   await p.fill('#input','测试对话')
   await p.click('#send')
   await p.getByText('回答给'+users[i],{exact:true}).waitFor()
   if(i===1)await p.click('#menu')
   await p.click('#navItems [data-action=kb]')
   await p.locator('#inside .list').filter({hasText:'测试制度库'}).waitFor()
   await p.click('#close')
   assert.match(await p.locator('#scope').textContent(),/知识库/)
  }
  await tabs[0].click('#logout');await tabs[0].waitForLoadState()
  await tabs[0].locator('#enter').waitFor()
  assert.equal(await tabs[0].inputValue('#oaKey'),'')
  assert(!(await tabs[0].content()).includes(users[0]))
  assert((await tabs[1].locator('#identity').textContent()).includes(users[1]))
  await tabs[1].reload();await tabs[1].locator('#enter').waitFor()
  assert(!(await tabs[1].content()).includes(users[1]))
  assert.deepEqual(failures,[])
  console.log('PASS Chrome: desktop and mobile, consent, failed login, two simultaneous users, own bills, single password, automatic chat & knowledge, logout, reload, storage')
 }finally{await browser.close()}
}
start().catch(e=>{console.error(e.message,failures);process.exitCode=1})
