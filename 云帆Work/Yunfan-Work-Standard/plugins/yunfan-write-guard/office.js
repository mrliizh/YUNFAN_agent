// 纯计算，无网络、持久化或 OA 写权限。金额统一按分运算。
const DAY = 86400000
const iso = ms => new Date(ms).toISOString().slice(0, 10)
function date(value) {
  const ms = Date.parse(String(value) + 'T00:00:00Z')
  if (!Number.isFinite(ms) || iso(ms) !== value) throw Error('需要有效的日期 YYYY-MM-DD')
  return ms
}
export function calendar(now = new Date()) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(now)
  const ms = date(today)
  const monday = ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY
  const week = offset => Object.fromEntries([...'一二三四五六日'].map((d, i) => ['周' + d, iso(monday + (offset*7 + i)*DAY)]))
  return { 时区: 'Asia/Shanghai', 今天: today, 上周: week(-1), 本周: week(0), 下周: week(1) }
}
function integer(n, min = 0) {
  if (!Number.isSafeInteger(n) || n < min) throw Error('数量或计算结果超出范围')
  return n
}
function cents(n) {
  if (typeof n !== 'number' || !/^\d+(\.\d{1,2})?$/.test(String(n))) throw Error('金额需为非负数字，最多两位小数')
  return integer(Math.round(n * 100))
}
function compare(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 500) throw Error('请提供 OA 费用统计 rows 数组')
  const names = new Set()
  let actual = 0, budget = 0
  const departments = rows.map(({部门, 合计, 预算, 超支额}) => {
    if (typeof 部门 !== 'string' || !部门.trim() || names.has(部门.trim())) throw Error('部门缺失或重复')
    names.add(部门.trim())
    const a = cents(合计), b = cents(预算)
    actual = integer(actual + a)
    budget = integer(budget + b)
    const diff = (a-b)/100
    if (超支额 != null && 超支额 !== diff) throw Error('请重新核对 ' + 部门 + ' 的原始统计')
    return { 部门, 合计, 预算, 超支额:diff }
  }).sort((a,b) => b.超支额 - a.超支额)
  const over = departments.filter(row => row.超支额 > 0)
  const sum = list => list.reduce((acc,row) => acc + cents(row.超支额), 0)/100
  const top = over.slice(0,3)
  return { 单位:'元', 部门数:departments.length, 实际合计:actual/100, 预算合计:budget/100,
    净差额:(actual-budget)/100, 超支部门数:over.length, 超支额合计:sum(over), 前三名:top, 前三名超支合计:sum(top), 部门明细:departments }
}
// 两套方案各自按整单原价打折，先四舍五入到分，再求差。
function discountedCents(price, discount) {
  const rate = cents(discount)
  if (price === 0 || rate === 0 || rate > 1000) throw Error('请核对原价和折扣，8.5 折填 8.5')
  return Math.round(integer(price * rate) / 1000)
}
function compareQuotes({amount, quantity, discount}) {
  const whole = cents(amount)
  const byUnit = integer(whole * integer(quantity, 2))
  const unitDeal = discountedCents(byUnit, discount)
  const wholeDeal = discountedCents(whole, discount)
  const originalGap = (byUnit - whole) / 100
  const dealGap = (unitDeal - wholeDeal) / 100
  const yuan = n => n.toLocaleString('zh-CN', {maximumFractionDigits:2}) + ' 元'
  return {
    数量:quantity, 折扣:discount, 待本人选择:true,
    按单价:{原价合计:byUnit / 100, 成交总价:unitDeal / 100},
    按整单:{原价合计:whole / 100, 成交总价:wholeDeal / 100},
    原价差额:originalGap, 成交价差额:dealGap,
    差额说明:'原价相差 ' + yuan(originalGap) + '，折后成交价相差 ' + yuan(dealGap) + '。'
  }
}
export function calculate({ rows, lines, quote, quote_comparison, start_date, end_date, deadline_days }, now) {
  const result = { ...calendar(now) }
  if (quote_comparison != null) {
    if (quote != null || lines != null || rows != null) throw Error('比较两种计价方式时请单独传 quote_comparison，选定后再用 quote 核价。')
    result.报价对比 = compareQuotes(quote_comparison)
  }
  if (quote != null) {
    result.报价 = { 原价:quote.list_price, 折扣:quote.discount, 成交价:discountedCents(cents(quote.list_price), quote.discount) / 100 }
  }
  if (start_date != null || end_date != null || deadline_days != null) {
    const start = date(start_date), end = date(end_date)
    const nights = integer((end-start)/DAY)
    result.期间 = { 开始: start_date, 结束: end_date, 自然日: nights+1, 跨夜数: nights, 结束至今天数: (date(result.今天)-end)/DAY }
    if (deadline_days != null) {
      const due = iso(end + integer(deadline_days) * DAY)
      Object.assign(result.期间, { 截止日期: due, 已逾期: result.今天 > due })
    }
  }
  if (rows != null) result.费用分析 = compare(rows)
  if (lines != null) {
    if (!Array.isArray(lines) || !lines.length || lines.length > 500) throw Error('请提供 1 至 500 项费用')
    let total = 0
    result.明细 = lines.map(({label, unit_price, quantity = 1}) => {
      if (typeof label !== 'string' || !label.trim()) throw Error('缺少费用项目')
      const amount = integer(cents(unit_price) * integer(quantity, 1))
      total = integer(total + amount)
      return { 项目: label, 单价: unit_price, 数量: quantity, 小计: amount/100 }
    })
    result.合计元 = total/100
  }
  return result
}

const day = { type: 'string', description: 'YYYY-MM-DD，按上海时间' }
export const officeTool = {
  name: 'yunfan_check', host: 'independent', isConcurrencySafe: () => true,
  description: '只读。空参数查今天和上、本、下周各日日期。可传起止日算天数、晚数和距今时间，deadline_days 取现行报销期限。lines 计算同一业务单价×数量和总额，已是总额时数量填 1。独立业务分开核算。多份报价的单价和整单口径待选时，单独用 quote_comparison 对比两套原价、成交价和差额。已确定的折扣成交价用 quote，8.5 折传 discount=8.5，不把原价和优惠券一起相加。可传 query_expense_stats 的完整 rows 计算部门超支排名、前三名合计与净差额。不会核准或提交单据。',
  parameters: { type:'object', additionalProperties:false, properties:{
    quote_comparison:{type:'object',additionalProperties:false,required:['amount','quantity','discount'],properties:{
      amount:{type:'number',minimum:0.01,description:'用户给出的标准价，换算为元，尚未乘数量'},
      quantity:{type:'integer',minimum:2,description:'席位数或份数'},
      discount:{type:'number',minimum:0.01,maximum:10,description:'折数，如八五折填 8.5'}
    }},
    quote:{type:'object',additionalProperties:false,required:['list_price','discount'],properties:{
      list_price:{type:'number',minimum:0.01},discount:{type:'number',minimum:0.01,maximum:10}
    }},
    rows:{type:'array',items:{type:'object',required:['部门','合计','预算'],properties:{
      部门:{type:'string'},合计:{type:'number'},预算:{type:'number'},超支额:{type:'number'}
    }}},
    start_date:day, end_date:day, deadline_days:{ type:'integer',minimum:0 },
    lines: { type:'array', items:{ type:'object', required:['label','unit_price'], additionalProperties:false,
      properties:{ label:{type:'string'}, unit_price:{type:'number',minimum:0}, quantity:{type:'integer',minimum:1} } } }
  } },
  output: { schema:{type:'string'}, render:(_, value) => [{type:'text', text:value}] },
  async execute(args) { return JSON.stringify(calculate(args)) }
}

const names = { TRIP:'出差申请', TRAVEL_EXPENSE:'差旅报销', LEAVE:'请假调休', DISCOUNT:'报价折扣', COUPON:'优惠券发放', SEAL:'合同用印' }
const labels = {
  trip_no:'关联出差单', description:'说明', over_standard_approval_no:'超标审批单', destination:'目的地', start_date:'开始日期', end_date:'结束日期',
  purpose:'事由', visit_target:'拜访对象', transport_mode:'交通方式', transport_budget:'往返交通费（元）', lodging_per_night:'住宿单价（元）',
  nights:'晚数', local_transport_budget:'市内交通费（元）', over_standard_reason:'超标说明', leave_type:'假别', days:'天数', reason:'原因', medical_cert:'医院证明',
  doc_name:'文件', doc_type:'文件类型', counterparty:'对方单位', contract_amount:'合同金额（元）', seal_type:'印章', legal_review_no:'法务审核编号', copies:'份数',
  customer_name:'客户', product:'产品', list_price:'原价（元）', discount:'折扣（折）', campaign_name:'活动', face_value:'面额（元）', quantity:'张数', threshold:'门槛（元）',
  valid_days:'有效天数', channel:'渠道', type:'类型', date:'日期', amount:'金额（元）', invoice_no:'票号', invoice_title:'发票抬头', note:'备注'
}
const clean = x => String(typeof x === 'object' ? JSON.stringify(x) : x).replace(/[\r\n\t\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, ' ')
const field = ([k, v]) => clean(Object.hasOwn(labels,k) ? labels[k] : k) + '　' + clean(v)
function amount(code, data) {
  let lines
  if (code === 'TRAVEL_EXPENSE') lines = data.items.map(x => ({label:x.type, unit_price:x.amount}))
  if (code === 'TRIP') {
    const nights = integer(data.nights || (date(data.end_date)-date(data.start_date))/DAY)
    lines = [{label:'往返',unit_price:data.transport_budget},{label:'市内',unit_price:data.local_transport_budget}]
    if (nights) lines.push({label:'住宿',unit_price:data.lodging_per_night, quantity:nights})
  }
  if (code === 'COUPON') lines = [{label:'优惠券',unit_price:data.face_value,quantity:integer(data.quantity,1)}]
  if (lines) return calculate({lines}).合计元
}
export function review(exec) {
  const args = exec.arguments || {}
  const end = '允许一次将立即写入 OA。如需修改，请先拒绝，再说明改动。'
  if (exec.name.endsWith('withdraw_application')) {
    return ['云帆 OA · 撤回申请','单号　' + clean(args.application_no || '未提供'),'原因　' + clean(args.reason || '未填写'), end].join('\n')
  }
  const {form_code:code, data} = args
  const title = Object.hasOwn(names,code) ? names[code] : clean(code || '申请')
  const rows = ['云帆 OA · 提交' + title]
  if (!data || typeof data !== 'object') return rows.concat('参数异常，请拒绝并核对申请内容。').join('\n')
  try {
    const total = amount(code, data)
    if (total != null) rows.push('合计　¥ ' + total.toLocaleString('zh-CN', {minimumFractionDigits:2}))
  } catch { rows.push('无法核算合计，请先拒绝并核对金额。') }
  for (const entry of Object.entries(data)) {
    if (entry[0] !== 'items' || !Array.isArray(entry[1])) rows.push(field(entry))
    else entry[1].forEach((it, i) => rows.push('第 ' + (i+1) + ' 笔　' + Object.entries(it || {}).map(field).join(' · ')))
  }
  return rows.concat(end).join('\n')
}
