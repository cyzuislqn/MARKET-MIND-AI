import {analyze,fail} from './agent.js'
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
 'Access-Control-Allow-Headers':'content-type, authorization, x-experiment','Access-Control-Allow-Methods':'POST, OPTIONS',
 'X-Content-Type-Options':'nosniff'}
 const send=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers})
 if(origin&&!allowed.has(origin))return send(403,{error:'origin'})
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='POST'||new URL(req.url).search)return send(405,{error:'method'})
 try{
  if(!req.headers.get('content-type')?.startsWith('application/json')||Number(req.headers.get('content-length'))>12000)return send(400,{error:'request'})
  const reader=req.body?.getReader()
  if(!reader)throw fail(400)
  const bytes=new Uint8Array(12000)
  let length=0
  while(true){const {done,value}=await reader.read();if(done)break
   length+=value.length;if(length>bytes.length){await reader.cancel();throw fail(400)}
   bytes.set(value,length-value.length)}
  const body=JSON.parse(new TextDecoder().decode(bytes.subarray(0,length)))
  const op=body?.op
  if(typeof op!=='string')throw fail(400)
  const anon=Deno.env.get('SUPABASE_ANON_KEY')!
  const auth=async(path:string,bearer:string,payload?:object)=>{
   const response=await fetch(url+'/auth/v1/'+path,{method:payload?'POST':'GET',headers:{apikey:anon,Authorization:'Bearer '+bearer,'Content-Type':'application/json'},body:payload?JSON.stringify(payload):undefined,signal:AbortSignal.timeout(9000)})
   if(!response.ok){await response.body?.cancel();throw fail(response.status===429?429:401)}
   return response.status===204?{}:response.json()
  }
  let jwt=req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9._-]+)$/)?.[1],session
  if(op==='login'||op==='refresh'){
   if(op==='login'&&(typeof body.email!=='string'||typeof body.password!=='string'||body.password.length>256||body.email.length>254))throw fail(400)
   if(op==='refresh'&&typeof body.refresh!=='string')throw fail(400)
   session=await auth('token?grant_type='+(op==='login'?'password':'refresh_token'),anon,op==='login'?{email:body.email,password:body.password}:{refresh_token:body.refresh})
   jwt=session.access_token
  }
  if(!jwt||jwt.split('.').length!==3)throw fail(401)
  const user=await auth('user',jwt)
  const encoded=jwt.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')
  const s=JSON.parse(atob(encoded)).session_id,u=user.id
  if(!u||!s||user.is_anonymous||!user.email_confirmed_at)throw fail(403)
  const db=async(fn:string,params:object)=>{
   const r=await fetch(url+'/rest/v1/rpc/'+fn,{method:'POST',headers:{'Content-Type':'application/json',apikey:key,Authorization:'Bearer '+key},body:JSON.stringify(params),signal:AbortSignal.timeout(18000)})
   if(!r.ok){await r.body?.cancel();throw fail([400,403,409,410,429].includes(r.status)?r.status:503)}
   return r
  }
  if(await (await db('mira_owner',{u,s})).json()!==true)throw fail(403)
  if(session)return send(200,{access:jwt,refresh:session.refresh_token,expires:session.expires_at})
  if(op==='password'){
   if(typeof body.password!=='string'||body.password.length<12||body.password.length>128||Object.keys(body).length!==2)throw fail(400)
   const change=await fetch(url+'/auth/v1/user',{method:'PUT',headers:{apikey:anon,Authorization:'Bearer '+jwt,'Content-Type':'application/json'},body:JSON.stringify({password:body.password}),signal:AbortSignal.timeout(12000)})
   await change.body?.cancel()
   if(!change.ok)throw fail(change.status===422?400:change.status===429?429:401)
   await auth('logout?scope=global',jwt,{}).catch(()=>{})
   return send(200,{ok:true})
  }
  if(op==='logout'){await auth('logout?scope=local',jwt,{});return send(200,{ok:true})}
  const schema:Record<string,string[]>={main:[],create:['choice'],trial:['rec','confirm','horizon'],step:['day'],control:['day'],data:[],reset:[],list:[],thread:['cid'],edit:['cid','title','pin'],delete:['cid'],decisions:[],status:['rec','status','comment'],ask:['question','period','cid']}
  if(!Object.hasOwn(schema,op)||Object.keys(body).some(k=>k!=='op'&&!schema[op].includes(k)))throw fail(400)
  const id=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
  const create=op==='create'||op==='trial'
  const token=create?crypto.randomUUID():req.headers.get('x-experiment')
  if((token&&!id.test(token))||(!token&&['step','control','data','reset'].includes(op)))throw fail(400)
  if(op==='create'&&!scenarios.has(body.choice)||['step','control'].includes(op)&&(!Number.isInteger(body.day)||body.day<1||body.day>30))throw fail(400)
  if((['thread','edit','delete'].includes(op)||body.cid!=null)&&!id.test(body.cid))throw fail(400)
  if(['trial','status'].includes(op)&&!id.test(body.rec))throw fail(400)
  if(op==='trial'&&(body.confirm!==true||![7,14,30].includes(body.horizon)))throw fail(400)
  if(op==='status'&&(typeof body.comment!=='string'||body.comment.length>1000))throw fail(400)
  if(op==='edit'&&(body.pin!=null&&typeof body.pin!=='boolean'||body.title!=null&&typeof body.title!=='string'))throw fail(400)
  const x=token?uuid(await sign('shop:'+u+':'+token)):null,y=token?uuid(await sign('control:'+u+':'+token)):null
  const raw=(op:string,p:object={})=>db('mira_private',{u,s,op,p,x,y})
  const rpc=async(op:string,p:object={})=>(await raw(op,p)).json()
  const gemini=Deno.env.get('GEMINI_API_KEY')?.trim()
  const configured=Deno.env.get('GEMINI_MODEL')?.trim()||'gemini-3.1-flash-lite'
  const model=configured.replace(/^models[/]/,'')
  const ready=!!gemini&&/^gemini-[a-z0-9.-]+$/.test(model)
  if(op==='list'&&!ready)console.warn(!gemini?'mira_config_key_missing':'mira_config_model_invalid')
  if(op==='list')return send(200,{...await rpc('list'),ready,model:ready?model:null})
  if(op==='ask'){
   if(!ready)throw fail(503)
   if(typeof body.question!=='string'||!body.question.trim()||body.question.length>2000||!/^\d{4}-\d\d-\d\d$/.test(body.period?.from)||!/^\d{4}-\d\d-\d\d$/.test(body.period?.to)||Object.keys(body.period).length!==2)throw fail(400)
   const stream=new ReadableStream({async start(controller){
    const emit=(event:object)=>controller.enqueue(encoder.encode(JSON.stringify(event)+'\n'))
    try{await analyze({rpc,emit,input:body,model,key:gemini,experiment:!!token})}
    catch(e){emit({error:(e as {status:number}).status||503})}finally{controller.close()}
   }})
   return new Response(stream,{headers:{...headers,'Content-Type':'application/x-ndjson'}})
  }
  const {op:_,...p}=body
  if(create)return send(200,{...await rpc(op,p),token})
  return new Response((await raw(op,p)).body,{headers})
 }catch(e){
  const code=(e as {status?:number}).status|| (e instanceof SyntaxError?400:503)
  return send(code,{error:'request_failed'})
 }
})
