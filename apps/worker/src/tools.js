import {aggregate,range,shift,span,ratio} from '../../web/src/model.js'
export const tools={
get_business_summary:'Показатели компании',get_daily_metrics:'Динамика по дням',compare_periods:'Сравнение с предыдущим равным периодом',detect_anomalies:'Изменения от 15% при ненулевой базе',
get_profit_and_loss:'Отчёт о прибылях и убытках',get_expense_breakdown:'Состав расходов',get_profitability:'Операционная и маржинальная рентабельность',analyze_profit_decline:'Вклад факторов в изменение прибыли, товары и категории',
get_product_analytics:'Показатели товаров',get_top_products:'Лидеры маржинальной прибыли',get_loss_making_products:'Товары с отрицательной маржинальной прибылью. Бери итог по всем позициям из totals, не суммируй строки',get_category_analytics:'Итоги категорий',
get_advertising_metrics:'Расходы и отдача рекламы',get_campaign_analytics:'Итоги рекламных кампаний',get_inefficient_campaigns:'Кампании с ROAS ниже 1 при ненулевых расходах',
get_inventory:'Запасы и капитал',get_stockout_risks:'Дефицит или нехватка до поставки',get_overstock_products:'Запас больше 45 дней',forecast_inventory:'Прогноз по отгрузкам за 14 дней',get_supplies:'Поставки, заказанные за период или в пути',
get_sales:'Заказы и реализация',get_conversion_metrics:'Заказы к просмотрам',get_returns:'Фактические возвраты по дате события',get_sales_forecast:'Базовый прогноз заказов на 7 дней без тренда',
create_recommendation:'Предложить решение по фактам из текущего анализа. Ничего не применять',get_recommendations:'Решения по текущему контексту',get_recommendation_results:'Итоги проверок решений'
}
const str={type:'STRING'},choice=(...values)=>({type:'STRING',enum:values})
const idea={title:str,problem:str,category:str,priority:choice('Критический','Высокий','Средний','Низкий'),hypothesis:str,proposal:str,assumptions:str,risks:str,evidence:{type:'INTEGER',description:'Номер успешного вызова с данными, начиная с 1'},kind:choice('price','budget','pause','supply','review'),target:{...str,description:'Точный SKU либо название кампании, для review — предмет проверки'},value:{type:'INTEGER',description:'Изменение цены в % от -30 до 30, бюджета от -80 до 100, поставка 1–5000 шт., для pause и review 0'}}
const params={from:str,to:str,sku:str,campaign:str,category:str,limit:{type:'INTEGER',description:'1–15, по умолчанию 5'}}
export const declarations=Object.entries(tools).map(([name,description])=>({name,description,parameters:{type:'OBJECT',properties:name==='create_recommendation'?idea:params,...(name==='create_recommendation'?{required:Object.keys(idea)}:{})}}))
const pick=(o,keys)=>Object.fromEntries(keys.split(' ').map(k=>[k,o[k]]))
const expense='cogs fee delivery reverse storage packing ads other overhead'
const pnl='gross refunds revenue '+expense+' contribution profit margin'
const main='orders bought returned orderValue revenue contribution profit ads adShare margin stock capital'
const ad='ads shows clicks paid attributed adShare ctr cpc cpa roas'
const cents=n=>Math.round(n*100)/100
function check(ok){if(!ok)throw Error('Недопустимый параметр или недостаточно данных')}
export function execute(name,args,ctx){
 const {data,period,calls,ideas,decisions}=ctx
 const spec=declarations.find(d=>d.name===name)?.parameters
 check(spec&&args&&typeof args==='object'&&!Array.isArray(args))
 for(const [k,v] of Object.entries(args)){
  check(Object.hasOwn(spec.properties,k))
  const f=spec.properties[k]
  check((f.type==='INTEGER'?Number.isSafeInteger(v):typeof v==='string'&&v.trim()&&v.length<=420)&&(!f.enum||f.enum.includes(v)))
 }
 const cat=data.catalog
 if(name==='create_recommendation'){
  check(spec.required.every(k=>Object.hasOwn(args,k))&&ideas.length<3)
  const {kind,target,value,evidence,...info}=args,source=calls[evidence-1]
  check(source?.result?.data&&source.name!=='create_recommendation'&&JSON.stringify(source.result.data).match(/\d/))
  const sku=cat.find(p=>p.sku===target),campaign=cat.filter(p=>p.campaign===target)
  check(({review:value===0,price:sku&&value!==0&&Math.abs(value)<=30,supply:sku&&value>0&&value<=5000,pause:campaign.length&&value===0,budget:campaign.length&&value!==0&&value>=-80&&value<=100})[kind])
  if(kind!=='review')check(JSON.stringify(source.result.data).includes(JSON.stringify(target)))
  ideas.push({...info,action:{kind,target,value},sku:sku?[sku.sku]:campaign.map(i=>i.sku),campaign:sku?.campaign??campaign[0]?.campaign??null,effect:null,evidence:source})
  return {pending:true}
 }
 const {from=period.from,to=period.to,sku,campaign,category,limit=5}=args
 const days=range(data.days,from,to),n=span(from,to)
 check(limit>=1&&limit<=15&&n>0&&n<=120&&days.length===n&&days[0].day===from&&days.at(-1).day===to)
 const items=cat.filter(i=>(!sku||i.sku===sku)&&(!campaign||i.campaign===campaign)&&(!category||i.category===category))
 check(items.length)
 const filtered=!!(sku||campaign||category)
 function totals(ds,list=items,partial=filtered){
  const set=new Set(list.map(i=>i.sku))
  const v=aggregate(partial?ds.map(d=>({...d,rows:d.rows.filter(r=>set.has(r.sku))})):ds)
  if(partial)v.profit=v.overhead=null
  return v
 }
 const a=totals(days),prior=range(data.days,shift(from,-n),shift(from,-1)),b=prior.length===n?totals(prior):null
 const products=()=>items.map(i=>({...pick(i,'sku name category campaign risk left eta lead incoming'),...pick(aggregate(days,i.sku),'orders bought returned revenue contribution margin ads adShare stock capital lost')}))
 function groups(k){
  return Object.entries(Object.groupBy(items,i=>i[k])).map(([key,list])=>({[k]:key,...pick(totals(days,list,true),'orders revenue contribution margin '+ad)}))
 }
 const out=data=>({from,to,data})
 switch(name){
 case 'get_business_summary':return out(pick(a,main))
 case 'get_daily_metrics':return out(days.slice(-limit).map(d=>({day:d.day,...pick(totals([d]),main)})))
 case 'get_profit_and_loss':return out(pick(a,pnl))
 case 'get_expense_breakdown':return out(pick(a,expense))
 case 'get_profitability':return out({contribution:a.contribution,margin:a.margin,profit:a.profit,operatingMargin:a.profit==null?null:ratio(a.profit,a.revenue)})
 case 'compare_periods':{
  const metrics=v=>({...pick(v,main+' lost clicks cpc'),avgOrderPrice:v.avg,
   cogsPerNetUnit:v.bought>v.returned?ratio(v.cogs,v.bought-v.returned):null,
   deliveryPerShipped:ratio(v.delivery,v.shipped)})
  return out({current:metrics(a),previous:b?metrics(b):null})
 }
 case 'detect_anomalies':check(b);return out(main.split(' ').filter(k=>b[k]&&Math.abs((a[k]-b[k])/b[k])>=.15).map(k=>({metric:k,current:a[k],previous:b[k]})))
 case 'analyze_profit_decline':{
  check(b&&!filtered)
  const drivers=Object.fromEntries(('gross refunds '+expense).split(' ').map(k=>[k,cents((a[k]-b[k])*(k==='gross'?1:-1))]))
  const changes=products().map(i=>{const before=aggregate(prior,i.sku);return {sku:i.sku,category:i.category,delta:cents(i.contribution-before.contribution),share:ratio(i.revenue,a.revenue),priorShare:ratio(before.revenue,b.revenue)}}).sort((a,b)=>a.delta-b.delta)
  const categories=Object.entries(Object.groupBy(changes,i=>i.category)).map(([category,g])=>({category,delta:cents(g.reduce((v,i)=>v+i.delta,0))}))
  return out({profitDelta:cents(a.profit-b.profit),drivers,categories,worst:changes.slice(0,limit)})
 }
 case 'get_category_analytics':return out(groups('category').slice(0,limit))
 case 'get_advertising_metrics':return out(pick(a,ad))
 case 'get_campaign_analytics':case 'get_inefficient_campaigns':return out(groups('campaign').filter(x=>name==='get_campaign_analytics'||x.ads>0&&x.roas<1).sort((a,b)=>b.ads-a.ads).slice(0,limit))
 case 'get_supplies':return out(data.supplies.filter(p=>items.some(i=>i.sku===p.sku)&&p.ordered<=to&&(p.ordered>=from||!p.received||p.received>to)).slice(0,limit).map(i=>({...pick(i,'sku qty amount ordered eta'),received:i.received<=to?i.received:null})))
 case 'get_sales':return out(pick(a,'orders orderValue bought gross revenue avg'))
 case 'get_conversion_metrics':return out({orders:a.orders,views:a.views,conversion:ratio(a.orders,a.views)})
 case 'get_returns':return out({...pick(a,'returned refunds reverse bought'),cohortRate:null})
 case 'get_sales_forecast':check(n>=7);return out({estimateOrders7:Math.round(a.orders*7/n),assumption:'Среднесуточные заказы неизменны, сезонность не учтена'})
 case 'get_recommendations':case 'get_recommendation_results':return out(decisions.slice(0,limit).map(r=>({title:r.details.title,status:r.status,trials:r.trials?.slice(0,2)})))
 default:{
  const inventory=['get_inventory','get_stockout_risks','get_overstock_products','forecast_inventory'].includes(name)
  if(inventory)check(to===data.days.at(-1).day)
  let rows=products()
  if(name==='get_stockout_risks')rows=rows.filter(i=>!i.stock||i.risk==='risk'||i.left!=null&&i.left<i.lead)
  if(name==='get_overstock_products')rows=rows.filter(i=>i.left>45)
  if(name==='get_loss_making_products')rows=rows.filter(i=>i.contribution<0)
  rows.sort((a,b)=>inventory?b.capital-a.capital:name==='get_loss_making_products'?a.contribution-b.contribution:b.contribution-a.contribution)
  const totals={
   matchedProducts:rows.length,
   shownProducts:Math.min(limit,rows.length),
   ...(inventory?{zeroStock:rows.filter(i=>i.stock===0).length}:{
    contributionRub:rows.reduce((sum,i)=>sum+Math.round(i.contribution*100),0)/100
   })
  }
  return {...out(rows.slice(0,limit).map(i=>inventory?i:pick(i,'sku name campaign category orders bought returned revenue contribution margin ads adShare stock'))),totals}
 }}
}
