// 验证真实浏览器宿主与产品入口。独立临时配置，阻断外部业务请求。
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {resolve,join,dirname} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
const out=resolve(process.argv[2])
const {chromium}=createRequire(resolve(process.argv[3],'entry.mjs'))('playwright')
const cases=JSON.parse(readFileSync(join(out,'local-tests.json')))
assert.deepEqual(Object.keys(cases),['1.0','2.0','2.1'])
const processes=[], ports=[],result={}
let browser
// 只重定向业务服务到本机和捕获测试进程的启动地址，使用包内真实的启动逻辑。
const script = String.raw`import runpy,sys,subprocess
m=runpy.run_path('run.py')
m['URLS'].update(YUNFAN_OA_URL="http://127.0.0.1:1/mcp",YUNFAN_KB_URL="http://127.0.0.1:1")
p=subprocess.Popen
def launch(cmd,*a,**kw):
    if '--no-open' in cmd:
        kw.update(stdout=sys.stdout,stderr=sys.stdout)
    return p(cmd,*a,**kw)
subprocess.Popen=launch
sys.argv=['run.py','--no-open']
m['main']()
`
async function start(v,root){
  const home=dirname(dirname(root))
  assert(home.startsWith(out+'/空白 HOME '))
  assert(readFileSync(join(root,'app/yunfan.env'),'utf8').split('dummy-local-test').length===4)
  const exe=join(root,'app/.runtime/DeepSeek Harness.app/Contents/Resources/runtime/primary-runtime/dependencies/python/bin/python3')
  const child=spawn(exe,['-I','-B','-c',script],{cwd:root,detached:true,env:{HOME:home,USER:'test',LOGNAME:'test',LANG:'en_US.UTF-8',TMPDIR:home,PATH:'/usr/bin:/bin:/usr/sbin:/sbin'},stdio:['ignore','pipe','pipe']})
  processes.push(child)
  let stream=''
  for(const ch of [child.stdout,child.stderr])ch.on('data',b=>{stream+=b})
  let url
  for(let i=0;i<350;i++){
    url=stream.match(/http:\/\/127\.0\.0\.1:\d+[^\s\x1b]*/)?.[0]
    if (url || child.exitCode!=null) break
    await delay(100)
  }
  if(!url)throw new Error(v+' 无法取得本机测试页')
  const base=new URL(url)
  ports.push(base.port)
  return {v,url,base,child}
}
try{
  const jobs=await Promise.all(Object.entries(cases).map(([v,data])=>start(v,data.folder)))
  assert.equal(new Set(ports).size,3)
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']})
  for(const {v,url,base,child} of jobs){
    const context=await browser.newContext({locale:'zh-CN',viewport:{width:1380,height:920}})
    const page=await context.newPage()
    page.setDefaultTimeout(13000)
    await context.route('**/*',route=>{
      const u=new URL(route.request().url())
      if(u.origin!==base.origin)return route.abort()
      if(u.pathname==='/api/yunfan/me')return route.fulfill({json:{ok:true,me:{姓名:'模拟',部门:'测试部',职级:'P6'}}})
      return route.continue()
    })
    await page.goto(url,{waitUntil:'domcontentloaded'})
    await page.locator('.yf-home').first().waitFor()
    const buttons=page.locator('.yf-home button')
    const count=await buttons.count()
    assert(count>=5)
    await delay(1300)
    if(await page.getByText('预览版说明',{exact:true}).isVisible()){
      await page.getByRole('button',{name:'继续',exact:true}).click()
      await delay(700)
    }
    await page.screenshot({path:join(out,v+"-page.png")})
    console.log(v, "首屏",count)
    const shortcut=page.locator('.yf-home button').filter({hasText:'查制度'}).first()
    const aria=page.locator('.yf-home button[aria-label="查制度"]')
    await (await aria.count()?aria:shortcut).click()
    await delay(1100)
    const editor=page.locator('[contenteditable="true"]:visible,textarea:visible').first()
    const text=await editor.evaluate(el=>el.value??el.innerText)
    if(!text.includes('住宿'))throw new Error(v+' 未能填入住宿查询草稿')
    const title=await page.title()
    assert(title.startsWith('云帆 Work'))
    assert(child.exitCode===null)
    result[v]={title,buttons:count,draft:true,sha256:cases[v].sha256}
    console.log(v,'真实首页、查制度草稿通过',count,'个按钮')
    await context.close()
  }
  assert(processes.every(p=>p.exitCode===null))
  writeFileSync(join(out,'ui-tests.json'),JSON.stringify(result))
  console.log('三个隔离工作台同时运行，端口互不冲突')
}catch(e){
  console.error(String(e.message).replace(/http\S+|[A-Za-z0-9_=-]{24,}/g,'…').slice(0,1080))
  process.exitCode=1
}finally{
  await browser?.close()
  for(const p of processes)if(p.exitCode===null){try{process.kill(-p.pid,'SIGINT')}catch{}}
  await delay(1300)
  for(const p of processes)if(p.exitCode===null){try{process.kill(-p.pid,'SIGTERM')}catch{}}
}
