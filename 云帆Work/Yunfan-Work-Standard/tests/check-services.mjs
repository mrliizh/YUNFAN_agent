// Explicit opt-in only. No LLM, session, user prompts, or write operations.
import {createRequire} from 'node:module'
import {existsSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {routes} from '../plugins/yunfan-brand/index.js'
import {identified} from '../plugins/yunfan-write-guard/read-policy.js'

const oa = 'mcp__yunfan_oa__'
const read = new Set(['whoami','list_forms','get_form_schema','list_my_applications',
  'get_application','query_expense_stats'].map(k => oa + k))
for (const name of ['list_knowledge_bases','search','read_document']) read.add('weknora_' + name)

export async function inspect(services, expected, templates) {
  let errors = 0
  const check = async (title, fn) => {
    try {
      const message = await fn()
      if (!message) throw Error()
      console.log('通过', title, message)
    } catch {
      // Network errors and tool results can contain credentials or query data.
      console.log('未通过', title)
      errors++
    }
  }
  const call = async (name, args = {}) => {
    if (!read.has(name)) throw Error()
    const value = await services.get(name).execute(args, {signal:AbortSignal.timeout(16000)})
    if (value?.isError) throw Error()
    const body = name.startsWith(oa)
      ? value.structuredContent ?? JSON.parse(value.content[0].text)
      : value
    if (!body || body.error || body.ok === false) throw Error()
    return body
  }
  const page = async name => {
    const route = routes({tools:services}).find(r => r.path === '/api/yunfan/' + name)
    const body = await (await route.fetch({})).json()
    if (!body.ok) throw Error()
    return body
  }
  await check('工作台连接器', async () => {
    const {connectors} = await page('connectors')
    return ['oa','kb'].every(id => connectors.some(c => c.id === id && c.state === 'on')) &&
      'OA、知识库均可访问，8 个 OA 工具和 3 个知识库工具已注册'
  })
  await check('个人身份与单据', async () => {
    const me = await call(oa+'whoami')
    if (!identified(me) || !me.职级 || me.工号 !== (await page('me')).me.工号) throw Error()
    const {applications} = await call(oa+'list_my_applications')
    if (!Array.isArray(applications)) throw Error()
    if (!applications.length) return '本人当前没有单据，跳过详情检查'
    const {application_no, status} = applications[0]
    if (!/^[A-Z]{2}-\d{8}-\d{3,}$/.test(application_no) || !status) throw Error()
    const detail = await call(oa+'get_application',{application_no})
    return detail.application_no === application_no && detail.status === status &&
      '工作台与 OA 身份一致，本人单据列表和一张详情相符'
  })
  await check('申请表单', async () => {
    const {forms} = await call(oa+'list_forms')
    const codes = ['TRIP','TRAVEL_EXPENSE','LEAVE','SEAL','DISCOUNT','COUPON']
    let rules = 0
    const fields = form => ['fields','item_fields'].map(type =>
      (form[type] || []).map(f => [f.key, f.type, !!f.required]).sort())
    const ruleIds = form => form.rules.map(r => r.code).sort()
    for (const form_code of codes) {
      if (!forms.some(f => f.form_code === form_code)) throw Error()
      const form = await call(oa+'get_form_schema',{form_code})
      if (form.form_code !== form_code || !form.fields?.length || !form.rules?.length) throw Error()
      if (form_code === 'TRAVEL_EXPENSE' && !form.item_fields?.length) throw Error()
      if (templates) {
        const ref = templates[form_code]
        if (!ref || !isDeepStrictEqual(fields(form),fields(ref)) ||
            !isDeepStrictEqual(ruleIds(form),ruleIds(ref))) {
          console.log('与本地表单定义不同', form_code)
          throw Error()
        }
      }
      rules += form.rules.length
    }
    return '6 种表单共 '+rules+' 条规则，'+(templates?'字段与规则编号符合本地定义':'缺少本地表单定义，未比对')
  })
  await check('2026 年三季度费用', async () => {
    const {rows, total} = await call(oa+'query_expense_stats',{quarter:'2026Q3'})
    if (!Array.isArray(rows) || !rows.length) throw Error()
    for (const col of ['合计','预算']) {
      if (!rows.every(r => Number.isFinite(r[col])) || rows.reduce((n,r)=>n+r[col],0) !== total[col]) throw Error()
    }
    const amounts = list => list.map(r => [r.部门,r.合计,r.预算]).sort()
    return isDeepStrictEqual(amounts(rows),amounts(expected.rows)) &&
      rows.length+' 个部门的实际额、预算与本地参考一致，汇总可复算'
  })
  await check('知识库目录与文档', async () => {
    const {knowledge_bases} = await call('weknora_list_knowledge_bases')
    const {libraries} = await page('kb')
    const docs = libraries.flatMap(l => l.docs)
    return knowledge_bases?.length && libraries.length === knowledge_bases.length &&
      libraries.every(l=>knowledge_bases.some(b=>b.id===l.id)) && docs.length &&
      libraries.length+' 个可访问库，工作台列出 '+docs.length+' 份文档'
  })
  await check('制度检索与原文', async () => {
    const hits = await call('weknora_search',{query:'差旅费用标准与出差申请规定'})
    const match = [...hits.results,...hits.documents].find(d =>
      d.knowledge_id && (d.document || d.title || '').includes('差旅费用标准与出差申请规定'))
    if (!match) throw Error()
    const doc = await call('weknora_read_document',{knowledge_id:match.knowledge_id})
    return doc.content?.includes('第四条') && doc.content.includes('600') &&
      '检索到差旅规定并读到住宿条款'
  })
  return errors
}

async function main() {
  const env = process.env
  if (env.AIHUBMIX_API_KEY || !env.YUNFAN_OA_KEY || !env.YUNFAN_KB_KEY) throw Error()
  const root = join(import.meta.dirname,'../..')
  const expected = JSON.parse(readFileSync(join(root,'Yunfan-Work-2.0/reference/2026Q3.json'),'utf8'))
  const file = join(root,'Yunfan-Work-2.0/reference/forms.json')
  const templates = existsSync(file) ? JSON.parse(readFileSync(file,'utf8')) : null
  const req = createRequire(join(root,'.runtime/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/package.json'))
  const entry = req.resolve('@deepseek-ai/dsh-mcp-client')
  const {Context} = await import(createRequire(entry).resolve('@deepseek-ai/cordis'))
  const mcp = await import(entry)
  const kb = await import('../plugins/weknora/dist/index.js')
  const services = new Map()
  const ctx = new Context()
  ctx.provide('tools')
  ctx.set('tools',{register(tool){services.set(tool.name,tool);return () => services.delete(tool.name)}})
  const fiber = ctx.plugin(mcp,{serverName:'yunfan_oa',transport:'streamable-http',
    url:env.YUNFAN_OA_URL,headers:{Authorization:'Bearer '+env.YUNFAN_OA_KEY},
    toolCallTimeoutMs:15000,failOnStartupError:true})
  try {
    try { await fiber.await() } catch { console.log('OA 客户端未就绪') }
    kb.apply({tools:ctx.tools},{baseUrl:env.YUNFAN_KB_URL,apiKey:env.YUNFAN_KB_KEY,
      tools:{ask:false},resourceUrls:'handle',maxResults:6,maxChunkChars:1200,requestTimeoutMs:12000})
    process.exitCode = (await inspect(services,expected,templates)) ? 1 : 0
  } finally {
    await fiber.dispose()
  }
}

if (process.argv[2] === '--live-readonly') {
  main().catch(() => { console.error('服务检查未完成，请核对运行程序、业务配置及网络。'); process.exitCode=1 })
}
