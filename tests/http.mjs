import assert from 'node:assert/strict'
const endpoint='https://wrdvynxqeixkksalhfnm.supabase.co/functions/v1/mira-api'
async function post(body,token,expected=200) {
 const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',
 ...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(60000)})
 assert.equal(response.status,expected,body.op+' HTTP '+response.status)
 const data=await response.json()
 if(body.op!=='create')assert.ok(!/access_digest|business_events|scenario|world_id|service_role|control_id|access_id/i.test(JSON.stringify(data)))
 return data
}
const base=await post({op:'main'})
assert.equal(base.catalog.length,150)
assert.equal(base.days.length,90)
const total=rows=>Math.round(rows.reduce((a,r)=>a+Number(r.revenue),0)*100)
if(base.anchor==='2026-12-13')assert.equal(total(base.days.slice(-30)),2197918608)
console.log('Main',base.anchor,base.days.length,base.catalog.length,total(base.days.slice(-30))/100)
await post({op:'data'},null,401)
await post({op:'data'},crypto.randomUUID(),410)
await post({op:'simulate',world:'main'},null,400)
await post({op:'step',day:31},null,400)
let a,b
try {
 a=(await post({op:'create',choice:'random'})).token
 b=(await post({op:'create',choice:'normal'})).token
 assert.ok(a && b && a!==b)
 await post({op:'data',world:crypto.randomUUID()},b,400)
 await post({op:'step',day:2},a,409)
 for(const op of ['step','step','control'])await post({op,day:1},a)
 const one=await post({op:'data'},a),two=await post({op:'data'},b)
 assert.equal(one.days.length,1)
 assert.equal(one.days[0].rows.length,150)
 assert.equal(one.control.length,1)
 assert.equal(two.days.length,0)
 // Exercise report generation on fresh worlds before autovacuum has seen them.
 for(let day=2;day<=7;day++)for(const op of ['step','control'])await post({op,day},a)
 const week=await post({op:'data'},a)
 assert.equal(week.days.length,7)
 assert.deepEqual(week.days.map(d=>d.day),week.control.map(d=>d.day))
 assert.equal(new Set(week.days.map(d=>d.day)).size,7)
 assert.ok(week.days.every(d=>d.rows.length===150))
 assert.equal((await post({op:'data'},b)).days.length,0)
 await post({op:'reset'},a)
 await post({op:'data'},a,410)
 a=null
 assert.equal((await post({op:'data'},b)).days.length,0)
 console.log('HTTP isolation, comparison, retry and reset passed')
}finally{
 for(const token of [a,b])if(token)await post({op:'reset'},token)
}
assert.equal(total((await post({op:'main'})).days),total(base.days))
console.log('Main history preserved')
