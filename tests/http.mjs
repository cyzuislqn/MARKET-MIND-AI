import assert from 'node:assert/strict'
const endpoint='https://wrdvynxqeixkksalhfnm.supabase.co/functions/v1/mira-api'
for(const op of ['main','data','step','control','reset','create','trial','ask','list','thread','status','decisions','delete','edit','password','logout']){
 const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',Origin:op==='main'?'https://market-mind-ai.pages.dev':'https://cyzuislqn.github.io',...(op==='data'?{Authorization:'Bearer '+crypto.randomUUID()}:{})},body:JSON.stringify({op}),signal:AbortSignal.timeout(20000)})
 assert.equal(r.status,401,op+' should require owner')
 assert.deepEqual(await r.json(),{error:'request_failed'})
}
console.log('16 protected operations rejected without owner session')

for(const op of ['main','ask','password']){
 const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer invalid.invalid.invalid'},body:JSON.stringify({op}),signal:AbortSignal.timeout(20000)})
 assert.ok([401,403].includes(r.status))
 assert.deepEqual(await r.json(),{error:'request_failed'})
}
