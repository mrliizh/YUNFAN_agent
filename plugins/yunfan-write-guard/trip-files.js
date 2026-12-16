import {produce} from './office.js'
import {basename,join} from 'node:path'
import {lstatSync,mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {createHash,randomUUID} from 'node:crypto'
const hash=b=>createHash('sha256').update(b).digest('hex')
const forms=['xlsx','docx']
function manifest(id,r,no){
  return join(process.env.DSH_HOME,'trip-output',hash(JSON.stringify([id,r.me.工号,r.data,r.basis,no]))+'.json')
}
function load(file){
  try{return JSON.parse(readFileSync(file,'utf8'))}catch{return {}}
}
function verified(kind,entry){
  if(!forms.includes(kind)||!entry?.file||basename(entry.file)!==entry.file||!entry.file.endsWith('.'+kind))return
  try{
    const dir=join(process.env.YF_WORK,'云帆Work产出'),path=join(dir,entry.file)
    if(lstatSync(dir).isSymbolicLink()||!lstatSync(path).isFile())return
    const bytes=readFileSync(path)
    if(hash(bytes)===entry.digest)return bytes
  }catch{}
}
export function tripFiles(id,r,no){
  if(!process.env.DSH_HOME||!r.source.files)return {}
  const files=load(manifest(id,r,no))
  return Object.fromEntries(forms.filter(k=>verified(k,files[k])).map(k=>[k,files[k].file]))
}
export async function generateTrip(id,r,no,signal,force=false){
  if(!r.source.files||r.kind!=='trip'||(no&&!/^TR-\d+-\d+$/.test(no)))return
  mkdirSync(join(process.env.DSH_HOME,'trip-output'),{recursive:true,mode:0o700})
  const path=manifest(id,r,no)
  const files=load(path),{data,me,source,basis,fare,local,tier}=r
  const mode=data.transport_mode==='飞机'?'飞机经济舱':'高铁二等座'
  const title=basis.split('》')[0]+'》'
  const route={origin:source.origin,label:source.origin+' ⇄ '+source.city+'（'+tier+'）',mode,fare,local,
    clauses:['第五、六条及附表','第四、六条','第五、六条'].map(q=>title+q)}
  for(const kind of forms){
    if(!force&&verified(kind,files[kind]))continue
    const output=await produce({kind,name:me.姓名,dept:me.部门,level:me.职级,trip:data,route,no:no||'申请草稿 · 尚未提交',basis},signal)
    files[kind]={file:output.file,digest:hash(readFileSync(output.path))}
    const tmp=path+'.'+randomUUID()
    writeFileSync(tmp,JSON.stringify(files),{mode:0o600})
    renameSync(tmp,path)
  }
  return tripFiles(id,r,no)
}
export function registerFiles(ctx,evidence,gateway,read){
  const dispose=ctx.connection.fetch.register({path:'/api/yunfan/trip-file',methods:['GET'],requestBody:'buffered',fetch:async req=>{
    const args=new URL(req.url,'http://localhost').searchParams
    const id=args.get('session'),kind=args.get('kind')
    const absent=()=>new Response('请回到原会话核对文件。',{status:404})
    if(!ctx.sessions.get(id)||!forms.includes(kind))return absent()
    try{
      const r=await evidence(ctx,id)
      if(r?.kind!=='trip'||!r.source.files||(await read('whoami')).工号!==r.me.工号)return absent()
      const receipt=await gateway.inspect(r)
      if(receipt&&receipt.kind!=='receipt')return absent()
      const entry=load(manifest(id,r,receipt?.no))[kind]
      const bytes=verified(kind,entry)
      if(!bytes||entry.file!==args.get('file'))return absent()
      const type=kind==='docx'?'wordprocessingml.document':'spreadsheetml.sheet'
      return new Response(bytes,{headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.'+type,'Cache-Control':'no-store','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(entry.file)}})
    }catch{return absent()}
  }})
  ctx.on('dispose',()=>dispose?.())
}
