import {test} from 'node:test'
import assert from 'node:assert/strict'
import {analyze} from '../apps/worker/src/agent.js'
import {execute,declarations} from '../apps/worker/src/tools.js'
import {normalize,shift} from '../apps/web/src/model.js'
const item={sku:'TEST',name:'test',campaign:'campaign',category:'test',left:4,lead:8,risk:'risk'}
const days=Array.from({length:14},(_,i)=>({day:shift('2026-01-01',i),profit:i<7?50:30,overhead:10,rows:[['TEST',2,1,0,200,100,0,100,20,i<7?20:40,i<7?60:40,2,40,1,0,0,0,0,0,0,0,20,2,1,100,0,10,50,100,20,1]]}))
const raw={catalog:[item],days,supplies:[]}
const period={from:days[7].day,to:days[13].day}
const ctx={data:{...raw,days:normalize(days)},period,calls:[],ideas:[],decisions:[]}
test('26 read tools and one recommendation with evidence',()=>{
 assert.equal(declarations.length,27)
 for(const d of declarations)if(d.name!=='create_recommendation')assert.ok(execute(d.name,{},ctx).data)
 const source={name:'get_product_analytics',result:execute('get_product_analytics',{},ctx)}
 const action={title:'t',category:'c',problem:'p',priority:'Высокий',hypothesis:'h',proposal:'p',risks:'r',assumptions:'a',kind:'price',target:'TEST',value:10,evidence:1}
 assert.throws(()=>execute('create_recommendation',action,ctx))
 const c={...ctx,calls:[source],ideas:[]}
 execute('create_recommendation',action,c)
 assert.equal(c.ideas.length,1)
 assert.throws(()=>execute('create_recommendation',{...action,value:1000},c))
})
test('profit bridge reconciles to cents',()=>{
 const r=execute('analyze_profit_decline',{},ctx).data
 assert.equal(r.profitDelta,-140)
 assert.equal(Object.values(r.drivers).reduce((a,b)=>a+b),r.profitDelta)
})
test('rejects unknown tools and cross-world parameters',()=>{
 for(const a of [{sql:'bad'},{world:1},{from:'bad'},{limit:16},{sku:'unknown'}])assert.throws(()=>execute('get_inventory',a,ctx))
 assert.throws(()=>execute('toString',{},ctx))
})
test('agent protocol with local stub only, no provider call',async()=>{
 const events=[],ops=[]
 let step=0
 const send=async(url,opts)=>{
 const payload=JSON.parse(opts.body)
 assert.ok(!opts.body.includes('business_events'))
 if(step)assert.ok(payload.contents.at(-1).parts[0].functionResponse)
 const parts=step++?[{thought:true,text:'hidden'},{text:'test'}]:[{functionCall:{name:'get_business_summary',args:{},id:'a'}}]
 return Response.json({candidates:[{content:{role:'model',parts}}],usageMetadata:{totalTokenCount:20}})
 }
 await analyze({input:{question:'test',period},key:'test',model:'test',send,emit:e=>events.push(e),rpc:async(op,p)=>{ops.push(op);if(op==='finish')assert.equal(p.answer,'test');return {main:raw,begin:'id',decisions:[]}[op]}})
 assert.equal(events.at(-1).done,true);assert.equal(ops.filter(x=>x==='meter').length,2)
})
test('no key, no provider calls',async()=>assert.rejects(analyze({input:{}}),{status:503}))

test('totals cover all matching products before sorting and limiting, in cents',()=>{
 const catalog=['A','B','C'].map(sku=>({...item,sku}))
 const rows=catalog.map(({sku},i)=>({...ctx.data.days[0].rows[0],sku,stock:i,contribution:[-0.1,-0.2,1][i]}))
 const data={catalog,days:[{day:period.to,rows}],supplies:[]}
 const run=(name,args)=>execute(name,{limit:1,...args},{...ctx,data,period:{from:period.to,to:period.to}})
 const loss=run('get_loss_making_products')
 assert.equal(loss.data[0].sku,'B')
 assert.deepEqual(loss.totals,{matchedProducts:2,shownProducts:1,contributionRub:-0.3})
 assert.deepEqual(run('get_loss_making_products',{sku:'C'}).totals,{matchedProducts:0,shownProducts:0,contributionRub:0})
 assert.deepEqual(run('get_stockout_risks').totals,{matchedProducts:3,shownProducts:1,zeroStock:1})
})

test('compare_periods distinguishes unit prices and demand, with no division by zero',()=>{
 const {current,previous}=execute('compare_periods',{},ctx).data
 assert.equal(current.avgOrderPrice,100)
 assert.equal(previous.cogsPerNetUnit,20)
 assert.equal(current.cpc,20)
 assert.equal(previous.cpc,10)
 const empty={...ctx,data:{...ctx.data,days:ctx.data.days.map(d=>({...d,rows:[]}))}}
 const m=execute('compare_periods',{},empty).data.current
 for(const k of ['avgOrderPrice','cogsPerNetUnit','deliveryPerShipped','cpc'])assert.equal(m[k],null)
})
