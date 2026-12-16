// 本地核对仅供准备草稿，不能替代 OA 回执、用户核对或 dsh 的授权事件。
const present = x => typeof x==='string' && x.trim()!==''
function day(s) {
  if(typeof s!=='string'||!/^\d{4}-\d\d-\d\d$/.test(s))return NaN
  const d=Date.parse(s)
  return Number.isFinite(d)&&new Date(d).toISOString().slice(0,10)===s ? d/86400000 : NaN
}
function cents(n) {
  if(!Number.isFinite(n)||n<=0||!/^\d+(\.\d{1,2})?$/.test(String(n)))return NaN
  const c=Math.round(n*100)
  return Number.isSafeInteger(c)?c:NaN
}
export function checkExpense({schema, mine, trip, data, today, lodgingLimit, level, used=[]}) {
  const errors=[]
  const add=(code,field)=>errors.push({code,field})
  const fail=()=>({ok:false,errors})
  const fields=schema?.item_fields, types=fields?.find(f=>f.key==='type')?.options
  if(schema?.form_code!=='TRAVEL_EXPENSE'||!Array.isArray(types)||!Array.isArray(schema.fields)||
    !['type','amount','date','invoice_title','invoice_no'].every(k=>fields.some(f=>f.key===k&&f.required))){
    add('R-GEN-01','schema');return fail()
  }
  const ref=data?.trip_no
  const link=Array.isArray(mine)&&mine.find(v=>v.form_code==='TRIP'&&v.application_no===ref)
  if(!present(ref)||!link||link.status!=='已通过'||trip?.application_no!==ref||trip.form_code!=='TRIP'||trip.status!=='已通过'){
    add('R-TRV-01','trip_no');return fail()
  }
  if(link.reimbursed!==false||trip.reimbursed===true||mine.some(v=>v.form_code==='TRAVEL_EXPENSE'&&v.trip_no===ref&&['审批中','已通过'].includes(v.status)))add('R-TRV-06','trip_no')
  const start=day(trip.data?.start_date),end=day(trip.data?.end_date),now=day(today)
  if(!(start<=end&&end<=now&&now-end<=30))add('R-TRV-04','date')
  if(!/^P[1-9]\d*$/.test(level))add('R-GEN-01','level')
  if(!Array.isArray(data.items)||!data.items.length){add('R-GEN-01','items');return fail()}
  for(const f of schema.fields)if(f.required&&f.key!=='items'&&!present(data[f.key]))add('R-GEN-01',f.key)
  const ids=new Set(used.map(s=>s.trim().toUpperCase())), daily=new Map(), sums=new Map()
  let total=0,nights=0
  for(const [i,x] of data.items.entries()){
    const row='items['+i+']'
    if(!x||typeof x!=='object'){add('R-GEN-01',row);continue}
    for(const f of fields)if(f.required&&f.key!=='amount'&&!present(x[f.key]))add('R-GEN-01',row+'.'+f.key)
    if(!types.includes(x.type))add('R-GEN-01',row+'.type')
    if(!Number.isFinite(day(x.date)))add('R-GEN-01',row+'.date')
    if(x.invoice_title!=='云帆科技有限公司')add('R-TRV-05',row+'.invoice_title')
    if(present(x.invoice_no)){
      const id=x.invoice_no.trim().toUpperCase()
      if(ids.has(id))add('重复票号',row+'.invoice_no')
      ids.add(id)
    }
    const money=cents(x.amount)
    if(!Number.isFinite(money)){add('R-GEN-01',row+'.amount');continue}
    total+=money
    sums.set(x.type,(sums.get(x.type)||0)+money)
    if(x.type==='住宿'){
      if(!Number.isSafeInteger(x.nights)||x.nights<1){add('R-GEN-01',row+'.nights');continue}
      nights+=x.nights
      const ceiling=cents(lodgingLimit)
      const exception=present(trip.data?.over_standard_reason)&&data.over_standard_approval_no===ref&&money<=cents(trip.data.lodging_per_night)*x.nights
      if(!Number.isFinite(ceiling)||money>ceiling*x.nights&&!exception)add('R-TRV-02',row+'.amount')
    }
    if(x.type==='市内交通'){
      const sum=(daily.get(x.date)||0)+money
      daily.set(x.date,sum)
      if(Number(level.slice(1))<10&&sum>15000)add('R-TRV-03',row+'.amount')
    }
  }
  if(nights>(trip.data?.nights??(end-start)))add('需核对住宿晚数','items')
  if(total>5000000)add('R-GEN-02','items')
  if(errors.length)return fail()
  return {ok:true,count:data.items.length,total:total/100,byType:Object.fromEntries([...sums].map(([k,s])=>[k,s/100]))}
}
