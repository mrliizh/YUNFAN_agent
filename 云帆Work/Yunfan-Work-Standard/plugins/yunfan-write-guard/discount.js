import {calculate} from './office.js'

const clarify = '尚未选定唯一报价。先请本人明确选哪种计价方式，不能把“确认这版”当成选择。选定后只列一版，等本人确认再提交。'
const review = '当前申请没有对应的唯一已确认报价。请核对客户、产品、原价合计、折扣和成交总价，展示单一清单后等本人确认提交。'
const normalize = value => String(value || '').normalize('NFKC').replace(/(?<=\d),(?=\d{3}(?!\d))/gu, '').replace(/[\s*|]/gu, '')
const text = message => (message?.content ?? []).filter(p => p.type === 'text').map(p => p.text).join('\n')

// Only project the discount-only schedule actually returned by OA. The two
// totals are deliberately absent from the inputs. Unknown schedules get no prediction.
export function discountApproval(form, discount, identity) {
  if (form?.form_code !== 'DISCOUNT' || form.ok === false || form.error ||
      !Array.isArray(form.rules) || !Number.isFinite(discount) || discount <= 0 || discount > 10) return
  const rules = form.rules.filter(r => r?.code !== 'R-GEN-01')
  if (rules.length !== 2) return
  const content = (code,kind) => normalize(rules.find(r => r?.code === code && r.kind === kind)?.content)
  const min = content('R-DSC-01','拒绝').match(/^折扣低于(\d+(?:\.\d+)?)折一律不批。?$/u)
  const ladder = content('R-DSC-02','加签').replace(/[–—~至]/gu,'-').match(
    /^(?:≥|>=)([\d.]+)折:直属主管;([\d.]+)-([\d.]+)折:加销售总监;([\d.]+)-([\d.]+)折:再加分管副总裁。?$/u)
  if (!min || !ladder) return
  const [top,middle,end,low,mid] = ladder.slice(1).map(Number)
  if (!(low === Number(min[1]) && middle === mid && top === end && 0 < low && low < middle && middle < top && top <= 10)) return
  if (discount < low) return {roles:[],note:'两种报价均为'+discount+'折，均低于 '+low+' 折下限，按 R-DSC-01 不予批准。'}
  const roles = ['直属主管']
  if (discount < top) roles.push('销售总监')
  if (discount < middle) roles.push('分管副总裁')
  const chain = roles.map(role => {
    const name = identity?.[role]
    return typeof name === 'string' && /^[\p{Script=Han}·]{2,16}$/u.test(name) ? role+name : role
  })
  return {roles,note:'按 R-DSC-02，折扣审批按折数分档。两种报价均为 '+discount+' 折，审批层级相同，预计由'+chain.join(' → ')+'审批。'}
}

export function approvalIssue(value, comparison, approval) {
  if (!comparison) return
  const s = normalize(value)
  // 只拦明确把两种计价方式说成不同审批档的表述。金额本身当然可以不同。
  const differs = /审批(?:层级|档位|链|流程|路径|人|权限|级别|等级)(?:和金额|与金额)?(?:也|会|将|就|都|可能|完全|有)*(?:不同|不一样|差别|差异|区别|更高)|(?:走|适用|需要|对应|分属)(?:两种|两个)?不同的?审批(?:档|层级|人|流程|链)|按(?:成交)?(?:金额|总价|总额)(?:分档审批|确定审批|决定审批)/gu
  for (const claim of s.matchAll(differs)) {
    if (/(?:并非|不是|不表示|不代表|不意味着|不会|无需|不必|不能|不)$/u.test(s.slice(0,claim.index))) continue
    return approval?.note ?? '金额试算不能证明审批层级不同。先读取 DISCOUNT 表单核对加签依据，缺少规则时只问计价单位。'
  }
}

const priceLabel = /(?:原价|折前|折后(?:成交)?|成交)(?:总价|总额|金额|价)?/.source
const gapWord = /的?(?:相差|差额|差价|差)/.source
const gapPhrase = '(?:分别|依次)?' + gapWord + '(?:分别|依次)?(?:约为|大约|约|为|是|了)?:?'
const money = /¥?(\d+(?:\.\d+)?)(万元?|元)?/.source
const separator = /(?:以及|和|与|及|、|,|\/)/.source
const pairedGaps = new RegExp(
  '(' + priceLabel + ')(?:' + gapWord + ')?' + separator + '(' + priceLabel + ')' + gapPhrase +
  money + separator + money + /(?![\d万元折席%]|\.\d)/.source, 'gu')
const singleGap = new RegExp('(' + priceLabel + ')' + gapPhrase + money, 'gu')

// 只有两个名称和两个差额齐全时才展开并列句，避免把第二个名称与第一个数字误配。
// “原价与成交价分别相差 X 和 Y 万元”共用末尾单位，显式写出的单位优先。
function expandGapPair(_, first, second, x, unitX, y, unitY) {
  return first + '差' + x + (unitX ?? unitY ?? '') + '；' + second + '差' + y + (unitY ?? '')
}

export function quoteGapIssue(value, comparison) {
  const content = normalize(value)
  if (!comparison && !/每席|单价|整单|两种口径|两口径/u.test(content)) return
  const expanded = content.replace(pairedGaps, expandGapPair)
  for (const [,label,amount,unit] of expanded.matchAll(singleGap)) {
    if (!comparison) return '计价单位待选时请先核算两种报价，问题卡只问用户选择哪种计价方式。'
    const expected = /^(?:原价|折前)/u.test(label) ? comparison.原价差额 : comparison.成交价差额
    if (Number(amount + (unit?.startsWith('万') ? 'e4' : '')) !== expected)
      return '报价差额与核算结果不符。' + comparison.差额说明
  }
}

// Command-line continuation can start a new process. Read only the last proposal
// and the real user's reply from this session, never tool output or injected text.
function exchange(events) {
  const proposal = []
  let reply
  for (let i = events.length - 1; i >= 0; i--) {
    const {type, data} = events[i]
    if (type === 'user/message' && data?.source?.kind === 'user') {
      if (reply !== undefined) break
      reply = text(data)
    } else if (reply !== undefined && type === 'assistant/message') {
      for (const part of data.message?.content ?? []) {
        if (part.type === 'text') proposal.push(part.text)
        if (part.type === 'tool-call' && part.name === 'ask_user_question') {
          proposal.push(typeof part.arguments === 'string' ? part.arguments : JSON.stringify(part.arguments))
        }
      }
    }
  }
  return {reply: normalize(reply), offer: normalize(proposal.reverse().join('\n'))}
}

// Use whole values, including 万元, so a unit price cannot match the prefix of a total.
function amounts(offer, pattern) {
  return new Set([...offer.matchAll(pattern)].map(([,value,wan]) => Number(value + (wan ? 'e4' : ''))))
}

export function discountDenial(session, data) {
  if (!data?.customer_name || !data.product || typeof session?.snapshotEvents !== 'function') return review
  const {reply,offer} = exchange(session.snapshotEvents())
  const prices = amounts(offer, /(?:标准报价|标准总价|原价|折前)(?:合计|总额|总价|金额|价)?(?:\(元\))?[:为¥￥]*([0-9]+(?:\.[0-9]+)?)(万)?/gu)
  const deals = amounts(offer, /(?:成交|折后)(?:总价|总额|金额|合计|价)?(?:\(元\))?[:为¥￥]*([0-9]+(?:\.[0-9]+)?)(万)?/gu)
  const rates = amounts(offer, /([0-9]+(?:\.[0-9]+)?)折/gu)
  // Two options may be shown only on a question card, even alongside one preferred draft.
  const pending = /二选一|请(?:您)?选(?:择)?(?:一项|一种|一个|哪|计价|口径|方案)|(?:每席|单价|整单|总价|总额).{0,24}(?:还是|或是|抑或).{0,18}(?:每席|单价|整单|总价|总额)|(?:方案|选项)[一二12AB].{0,200}(?:方案|选项)[一二12AB]/u
  if (pending.test(offer) || prices.size > 1 || deals.size > 1) return clarify
  if (!/^(?:好的?[,。]?|可以[,。]?)?(?:我)?(?:确认|同意|核对无误|没问题|无误|可以)(?:这[一份个]?[版单]|本版|该版本|以上(?:内容|报价|清单)?)?[,。!]*(?:请)?(?:按(?:这版|本版|原样))?(?:提交(?:申请|审批)?)?[。!]*$/u.test(reply)) return review
  let quote
  try { quote = calculate({quote:data}).报价 } catch { return review }
  if (!offer.includes(normalize(data.customer_name)) || !offer.includes(normalize(data.product)) ||
      !prices.has(quote.原价) || !rates.has(quote.折扣) || !deals.has(quote.成交价)) return review
}
