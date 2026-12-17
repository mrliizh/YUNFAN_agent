import {randomUUID} from 'node:crypto'

const ask = 'ask_user_question'
const textOf = m => m.content.filter(p => p.type === 'text').map(p => p.text).join('\n')
const isUser = m => m.role === 'user' && m.source?.kind === 'user'
const questionTag = /<\/?ask_user_question\b/iu
const tagBlock = /<ask_user_question\b[^>]*(?:>|$)[\s\S]*?(?:<\/ask_user_question\s*>|$)/giu
const tags = /<\/?(?:ask_user_question|query|notes|questions?)\b[^<>]*(?:>|$)/giu

function priceQuestion(call) {
  if (call.name !== ask) return
  try {
    const questions=JSON.parse(call.arguments).questions
    if (questions.length !== 1) return
    const q=questions[0]
    const labels=[q.header,q.question,...(q.options??[]).map(o=>o.label)].join(' ')
    if (/计价(?:单位|口径|方式)|(?:单价|每席).*?(?:整单|总价)|(?:整单|总价).*?(?:单价|每席)/u.test(labels)) return q.id
  } catch { /* Leave malformed calls to the native tool validator. */ }
}

// An ambiguous confirmation does not start a new quote or reopen a skipped
// question. Reconstruct the decision from matching tool results, per session.
function comparisonState(messages) {
  const current=messages.findLastIndex(isUser)
  if (current<0) return {}
  let start=current
  const followup=/^(?:好的?[,，]?)?(?:确认|同意|就按|按|可以|就这样|提交|请|直接)(?:这版|本版|以上)?[,，]?(?:请)?(?:直接)?(?:提交|办理)?(?:吧|了)?[。！!]?$/u
  while (start>=0 && followup.test(textOf(messages[start]).replace(/\s/g,''))) {
    do { start-- } while (start>=0 && !isUser(messages[start]))
  }
  let quote, callId, question, skipped=false, asked=false, fresh=false
  for (let i=start+1; i<messages.length; i++) {
    const m=messages[i]
    if (m.role==='assistant') {
      for (const c of m.content) {
        if (c.type!=='tool-call') continue
        if (c.name===ask) {
          if (i>current) asked=true
          const id=priceQuestion(c)
          if (quote && id) question={id,callId:c.id}
        }
        if (/(?:^|__)(submit|withdraw)_application$/.test(c.name)) return {}
        if (c.name==='yunfan_check') callId=c.id
      }
    }
    if (m.role!=='tool') continue
    if (question && m.toolCallId===question.callId) {
      if (m.isError) return {}
      try {
        const answer=JSON.parse(textOf(m)).answers.find(a=>a.id===question.id)
        if (!Array.isArray(answer?.selected) || answer.selected.length || answer.custom) return {}
        skipped=true
        question=undefined
      } catch { return {} }
    }
    if (!callId || m.toolCallId!==callId) continue
    callId=undefined
    let v
    if (!m.isError) {
      try { v=JSON.parse(textOf(m)).报价对比 } catch { /* Unverified result. */ }
    }
    if (v?.待本人选择!==true || ![v.按单价?.成交总价,v.按整单?.成交总价].every(Number.isFinite)) v=undefined
    if (!v || (quote && (v.数量!==quote.数量 || v.折扣!==quote.折扣 || v.按整单.原价合计!==quote.按整单.原价合计))) {
      skipped=false
      asked=false
      question=undefined
    }
    quote=v
    fresh=i>current
  }
  if (callId || question || !quote) return {}
  return {quote,skipped,offer:fresh && !asked && !skipped}
}

function priceCard(v) {
  const option = (label,quote) => ({
    label, description:'成交总价 '+quote.成交总价.toLocaleString('zh-CN',{maximumFractionDigits:2})+' 元'
  })
  return {questions:[{
    id:'price_basis', header:'计价单位', question:'标准价是单价还是整单总价？',
    options:[option('按单价',v.按单价),option('按整单',v.按整单)], multi_select:false
  }]}
}

// Only correct a denial about the comparison itself. Other costs and the
// final quote can still be unchecked even after both estimates succeeded.
function comparisonStatus(text) {
  return text.replace(/(?:尚未|还未|还没(?:有)?|没有|暂未|未)(?:进行)?(?:核算|试算|计算)(?=[，,。！：:；;\s*]|$)/gu,
    (match,offset) => {
      const clause=text.slice(0,offset).split(/[。！？；;\n]/u).at(-1).replace(/[\s*]/gu,'')
      const subject=clause.replace(/[，,]$/u,'').split(/[，,]/u).at(-1)
        .replace(/(?:差别|差异|相差)(?:很|较|非常)?大$/u,'')
      if (!/^(?:金额|报价|(?:金额|报价)?两(?:套|种|个)(?:计价)?(?:口径|方案|报价|金额)(?:的?金额|的?报价)?)$/u.test(subject)) return match
      return '已分别试算，计价单位待本人选择'
    })
}

function clean(text, price) {
  if (!questionTag.test(text)) return text
  if (price) return text.replace(tagBlock,'').replace(tags,'')
  // Outside a verified comparison, preserve the question as readable text.
  // Never execute commands or present untrusted markup as a platform dialog.
  return text.replace(/<notes>\s*(\[[^<>]*?\])\s*(?:<\/notes>)?/giu, (_,raw) => {
    try {
      const notes = JSON.parse(raw)
      if (notes.every(v => typeof v === 'string')) return '\n'+notes.join('\n')+'\n'
    } catch { /* Keep incomplete text readable. */ }
    return raw
  }).replace(tags,'')
}

export async function* questionStream(options, next) {
  if (options.purpose || !options.sessionId) return yield* next()
  const native = options.tools?.some(t=>t.name===ask && t.parameters?.properties?.questions)
  const {quote,skipped,offer} = comparisonState(options.messages)
  const pendingCard = native && offer
  const holdFrom = quote ? /[<尚还没暂未]/u : /</u
  const held = new Set()
  // Check the complete arguments before showing a model-initiated repeat.
  const buffered = new Map()
  let changed=false, called=false, replaced=false, usage, index=0
  for await (const part of next()) {
    if (part.type === 'block-start') {
      index=Math.max(index,part.index+1)
      if (part.blockType === 'tool-call' && skipped) buffered.set(part.index,[])
      else if (part.blockType === 'tool-call') called=true
    }
    if (buffered.has(part.index)) {
      const frames=buffered.get(part.index)
      if (part.type !== 'block-end') { frames.push(part); continue }
      buffered.delete(part.index)
      if (priceQuestion(part.block)) {
        const text='请直接回复“按单价”或“按整单”，选定前不提交。'
        yield {type:'block-start',index:part.index,blockType:'text'}
        yield {type:'text-delta',index:part.index,text}
        yield {type:'block-end',index:part.index,block:{type:'text',text}}
        replaced=true
        changed=true
        continue
      }
      called=true
      yield* frames
    }
    if (part.type === 'text-delta') {
      if (held.has(part.index)) continue
      // Hold only a possible tag or negative status until the block ends.
      const pos = part.text.search(holdFrom)
      if (pos >= 0) {
        held.add(part.index)
        if (pos) yield {...part,text:part.text.slice(0,pos)}
        continue
      }
    }
    if (part.type === 'block-end' && part.block.type === 'text' && held.delete(part.index)) {
      const raw=part.block.text, pos=raw.search(holdFrom)
      const visible=clean(raw,pendingCard)
      const rest=(quote ? comparisonStatus(visible) : visible).slice(pos)
      if (rest) yield {type:'text-delta',index:part.index,text:rest}
      if (rest !== raw.slice(pos)) changed=true
      yield {...part,block:{...part.block,text:raw.slice(0,pos)+rest}}
      continue
    }
    if (part.type === 'usage') { usage=part; continue }
    if (part.type === 'finish') {
      const add = pendingCard && !called && part.reason.kind === 'stop' && !options.signal?.aborted
      if (add) {
        const id='call_'+randomUUID(), args=JSON.stringify(priceCard(quote))
        yield {type:'block-start',index,blockType:'tool-call'}
        yield {type:'tool-call-delta',index,id,name:ask,argumentsDelta:args}
        yield {type:'block-end',index,block:{type:'tool-call',id,name:ask,arguments:args}}
      }
      if (usage) yield usage
      if (replaced && !called && part.reason.kind==='tool-calls') yield {type:'finish',reason:{kind:'stop'}}
      else if (add) yield {type:'finish',reason:{kind:'tool-calls'}}
      else if (changed) {
        // The workbench rejects undefined properties in stream events.
        const {replayState,...finish}=part
        yield finish
      } else yield part
      return
    }
    yield part
  }
}
