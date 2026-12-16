import { join } from 'node:path'
import { installReview,oaRead,evidence } from '../yunfan-write-guard/review.js'
import { registerFiles } from '../yunfan-write-guard/trip-files.js'
import { expenseGateway } from '../yunfan-write-guard/submission.js'
import { withdrawalGateway } from '../yunfan-write-guard/withdrawal.js'
import { trace } from '../yunfan-write-guard/index.js'
export const name='yunfan-brand'
export const inject=['connection','tools','agentPresets','agents','workspaceRegistry','sessions','sessionPersistence','approval']
function response(body){
  return new Response(JSON.stringify(body),{headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}})
}
async function me(){
  if(!process.env.YUNFAN_OA_KEY)return response({ok:false})
  const r=await fetch('http://118.24.193.151:8001/api/v1/whoami',{headers:{Authorization:'Bearer '+process.env.YUNFAN_OA_KEY},signal:AbortSignal.timeout(10000),redirect:'error'})
  if(!r.ok)return response({ok:false,status:r.status})
  const {姓名,部门,职级,工号}=await r.json()
  return response(工号?{ok:true,me:{姓名,部门,职级}}:{ok:false})
}
export async function roster(ctx){
  const view={}
  for(const item of await ctx.agentPresets.list()){
    if(item.broken){view[item.id]={error:item.broken.slice(0,400)};continue}
    const lease=await ctx.agentPresets.acquireScope(item.id)
    try{view[item.id]=ctx.tools.getAll(lease.key).map(d=>d.name).sort()}
    finally{await lease[Symbol.asyncDispose]()}
  }
  return view
}
export async function apply(ctx){
  if(!process.env.YF_WORK || process.env.YF_WORK!==process.cwd())throw Error('请从云帆项目专用办公区启动服务。')
  await ctx.workspaceRegistry.create(process.env.YF_WORK)
  const gateway=process.env.YF_PROBE?undefined:expenseGateway(join(process.env.DSH_HOME,'expense-attempts'),oaRead)
  const withdrawals=gateway&&withdrawalGateway(join(process.env.DSH_HOME,'withdrawal-attempts'),oaRead)
  installReview(ctx,trace,oaRead,gateway,withdrawals)
  if(gateway)registerFiles(ctx,evidence,gateway,oaRead)
  const dispose=ctx.connection.fetch.register({path:'/api/yunfan/me',methods:['GET'],requestBody:'buffered',fetch:async()=>{try{return await me()}catch{return response({ok:false})}}})
  ctx.on('dispose',()=>dispose?.())
  const timer=setTimeout(async()=>{
    try{
      const inventory=await roster(ctx)
      for(const value of Object.values(inventory)) if(value.error) {
        console.warn('云帆预设未激活',value.error.replace(/(Bearer |yf_|sk-)[^\s'"]+/g,'[已隐藏]'))
        value.error='未激活'
      }
      trace({event:'roster',inventory})
      if(process.env.YF_PROBE) {
        const {probe}=await import('../../tests/probe.mjs')
        await probe(ctx, process.env.YF_PROBE).catch(err=>console.warn('只读自检失败',String(err.message).slice(0,180)))
      }
    }catch{trace({event:'roster',error:'无法读取角色配置'})}
  },3000)
  ctx.on('dispose',()=>clearTimeout(timer))
}
