import {identified} from '../public/evidence.js'

export const oa='http://118.24.193.151:8001/api/v1'
export const validKey=key=>/^yf_[A-Za-z0-9_-]{8,509}$/.test(key)
export function requireOA(key,h){
 if(h['x-classroom-http']!=='accepted')throw {safe:'请先确认课堂 HTTP 传输提示。',status:403}
 if(!validKey(key))throw {safe:'请使用本人的课堂 OA Key。',status:401}
}
export async function profile(key,h){
 requireOA(key,h)
 let response
 try{
  response=await fetch(oa+'/whoami',{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Bearer '+key,Accept:'application/json'}})
 }catch{throw {safe:'暂时无法连接课堂 OA，请稍后再试。',status:502}}
 if([401,403].includes(response.status))throw {safe:'登录失败，请检查本人的 OA Key 是否正确或已过期。',status:401}
 if(response.status===429)throw {safe:'请求过于频繁，请稍后再试。',status:429}
 const person=await response.json().catch(()=>null)
 if(!response.ok||!identified(person)||person.success===false||person.工号.length>80)
  throw {safe:'课堂 OA 暂未返回有效的员工身份，请稍后再试。',status:502}
 return person
}
