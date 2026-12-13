export const columns='sku orders bought returned orderValue gross refunds revenue cogs ads contribution stock capital shipped lost fee delivery reverse storage packing other shows clicks paid attributed cancelled views impressions price cost warehouse'.split(' ')
const sums=columns.slice(1,28).filter(k=>!['stock','capital'].includes(k))
export const ratio=(n,d)=>!d?null:n/d
export const shift=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10)
export const span=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000)+1
export const range=(days,a,b)=>days.filter(d=>d.day>=a&&d.day<=b)
export function normalize(raw){
 return raw.map(day=>({...day,rows:day.rows.map(values=>Object.fromEntries(columns.map((key,i)=>[key,i===0?values[i]:values[i]==null?null:Number(values[i])]))) }))
}
const cash=k=>!['orders','bought','returned','shipped','lost','shows','clicks','paid','cancelled','views','impressions'].includes(k)
const money=n=>Math.round(n*100)/100
export function aggregate(days,sku=''){
 if(!days.length)return null
 const v=Object.fromEntries(sums.map(k=>[k,0]))
 v.overhead=0;v.stock=0;v.capital=0
 for(const d of days){
  if(!sku)v.overhead+=Number(d.overhead)
  for(const row of d.rows){
   if(sku&&row.sku!==sku)continue
   for(const k of sums)v[k]+=cash(k)?Math.round((row[k]||0)*100):row[k]||0
   if(d===days.at(-1)){v.stock+=row.stock;v.capital+=Math.round(row.capital*100)}
  }
 }
 for(const k of sums)if(cash(k))v[k]/=100
 v.capital/=100
 v.profit=sku?null:money(days.reduce((n,d)=>n+Number(d.profit),0))
 v.margin=ratio(v.contribution,v.revenue);v.adShare=ratio(v.ads,v.revenue);v.avg=ratio(v.orderValue,v.orders)
 v.ctr=ratio(v.clicks,v.shows);v.cpc=ratio(v.ads,v.clicks);v.cpa=ratio(v.ads,v.paid);v.roas=ratio(v.attributed,v.ads)
 v.logistics=money(v.delivery+v.reverse);v.misc=money(v.packing+v.other)
 return v
}
export function summary(data,a,b,sku=''){
 const focus=range(data.days,a,b),n=span(a,b),before=range(data.days,shift(a,-n),shift(a,-1))
 const current=aggregate(focus,sku),prev=before.length===n?aggregate(before,sku):null
 const products=new Map(data.catalog.map(p=>[p.sku,[]]))
 const series=focus.map(d=>{
  for(const r of d.rows)products.get(r.sku)?.push({...d,rows:[r]})
  return {day:d.day,...aggregate([d],sku)}
 })
 const items=data.catalog.map(p=>{
  const rows=products.get(p.sku),last=rows.findLast(d=>d.rows[0].price!=null)?.rows[0]
  return {...p,...aggregate(rows,p.sku),price:last?.price??p.price,cost:last?.cost??p.cost}
 })
 return {current,prev,series,items}
}
export function csv(rows,cols){
 const safe=value=>{let s=String(value??'');if(typeof value==='string'&&/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
 return '\uFEFF'+[cols.map(c=>c[1]),...rows.map(r=>cols.map(([k])=>typeof r[k]==='number'?String(money(['adShare','margin'].includes(k)?r[k]*100:r[k])).replace('.',','):r[k]))].map(row=>row.map(safe).join(';')).join('\r\n')
}
