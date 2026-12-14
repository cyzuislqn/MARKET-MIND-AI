globalThis.window={addEventListener(k,fn){this[k]=fn},scrollTo(){}}
globalThis.localStorage={mmSession:JSON.stringify({access:'test',expires:9999999999})}
globalThis.sessionStorage={getItem(){}}
const el={innerHTML:''}
globalThis.document={documentElement:{dataset:{}},addEventListener(){},querySelector(){return el}}
globalThis.location={hash:''}
// One synthetic SKU-day returned by mira_web (2026-09-15).
const fixture={"item":{"eta":null,"sku":"MC-DC-001","cost":269,"lead":8,"left":13.548387096774194,"name":"Декор «Ледяные звёзды», на 4 украшения","risk":"ok","price":767,"campaign":"MIRA · группа 29","category":"Наборы для декорирования","incoming":0,"warehouse":"Центр"},"sample":["MC-DC-001",2,0,0,1547.46,0,0,0,0,33.8,-163.22,38,10222,2,0,0,96,0,3.42,22,8,176,5,0,0,0,19,536,773.73,269,1],"day":"2026-09-15"}
globalThis.fetch=async(_,opts)=>JSON.parse(opts.body).op==='decisions'?{ok:true,json:async()=>[]}:JSON.parse(opts.body).op==='list'?{ok:true,json:async()=>({threads:[]})}:({ok:true,json:async()=>({anchor:fixture.day,days:[{day:fixture.day,rows:[fixture.sample],overhead:0,profit:-163.22}],catalog:[fixture.item],supplies:[]})})
await import('../apps/web/src/app.js')
await new Promise(r=>setTimeout(r,250))
for(const key of ['home','alerts','catalog','finance','ads','sales','stock','supplies','returns','competitors','ideas','ai','reports','logs','settings','sim']){
 location.hash='#'+key;window.hashchange();if(!el.innerHTML.includes('<main>')||/undefined|NaN/.test(el.innerHTML))throw Error(key)
}
