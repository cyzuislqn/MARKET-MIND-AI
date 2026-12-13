// No SDK persistence or request logging. Session tokens never enter URLs.
const allowed = new Set(['https://cyzuislqn.github.io','https://market-mind-ai.pages.dev','http://127.0.0.1:4173','http://localhost:4173'])
const scenarios = new Set('normal ad_crisis surge shortage excess cost freight delay returns conversion war slump campaign random'.split(' '))
const encoder = new TextEncoder()
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const url = Deno.env.get('SUPABASE_URL')!
const secret = await crypto.subtle.importKey('raw',encoder.encode(key),{name:'HMAC', hash:'SHA-256'},false,['sign'])
async function sign(text:string){
 const buf=await crypto.subtle.sign('HMAC',secret,encoder.encode('mira-web-v1:'+text))
 return Array.from(new Uint8Array(buf),n=>n.toString(16).padStart(2,'0')).join('')
}
function uuid(h:string){
 return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20,32)].join('-')
}
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||''
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin',
 'Access-Control-Allow-Origin':allowed.has(origin)?origin:'https://cyzuislqn.github.io',
 'Access-Control-Allow-Headers':'content-type, authorization','Access-Control-Allow-Methods':'POST, OPTIONS',
 'X-Content-Type-Options':'nosniff'}
 const send=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers})
 if(origin&&!allowed.has(origin))return send(403,{error:'origin'})
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='POST'||new URL(req.url).search)return send(405,{error:'method'})
 try{
  if(!req.headers.get('content-type')?.startsWith('application/json')||Number(req.headers.get('content-length'))>512)return send(400,{error:'request'})
  const raw=await req.text()
  if(raw.length>512)return send(400,{error:'size'})
  const body=JSON.parse(raw)
  if(!body||typeof body.op!=='string')return send(400,{error:'request'})
  const {op,choice,day}=body
  const fields=op==='create'?['op','choice']:['step','control'].includes(op)?['op','day']:['op']
  if(!['main','data','step','control','create','reset'].includes(op)||Object.keys(body).some(k=>!fields.includes(k))||
   (op==='create'&&!scenarios.has(choice))||
   (fields.includes('day')&&(!Number.isInteger(day)||day<1||day>30)))return send(400,{error:'parameters'})
  const token=op==='create'?crypto.randomUUID():req.headers.get('authorization')?.match(/^Bearer ([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/)?.[1]
  if(op!=='main'&&!token)return send(401,{error:'session'})
  const ip=req.headers.get('cf-connecting-ip')||req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()||'shared'
  const params={op,client_id:await sign('rate:'+ip),choice,offset_day:day,
   access_id:token?uuid(await sign('shop:'+token)):null,control_id:token?uuid(await sign('control:'+token)):null}
  const result=await fetch(url+'/rest/v1/rpc/mira_web',{method:'POST',
   headers:{'Content-Type':'application/json',apikey:key,Authorization:'Bearer '+key},
   body:JSON.stringify(params),signal:AbortSignal.timeout(48000)})
  if(!result.ok){
   await result.body?.cancel()
   return send([400,403,409,410,429].includes(result.status)?result.status:503,{error:'request_failed'})
  }
  if(op==='create')return send(200,{...await result.json(),token})
  return new Response(result.body,{headers})
 }catch(e){return send(e instanceof SyntaxError?400:503,{error:'unavailable'})}
})
