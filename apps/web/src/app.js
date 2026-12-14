import {enter,logout,request} from './access.js'
import icons from './icons.js'
import {ratio,normalize,aggregate,summary,shift,range,span,csv} from './model.js'
const $=s=>document.querySelector(s)
const root=$('#root'),dialog=$('#detail')
const esc=v=>String(v??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]))
const icon=(id,size=18)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[id]+'</svg>'
const btn=(a,t,cl='',attrs='')=>'<button class="'+cl+'" data-act="'+a+'" '+attrs+'>'+t+'</button>'
const ib=(a,i,t)=>btn(a,icon(i),'square','aria-label="'+t+'" title="'+t+'"')
const date=(v,full=false)=>new Date(v+'T00:00:00Z').toLocaleDateString('ru-RU',{timeZone:'UTC',day:'numeric',month:full?'long':'short',...(full?{year:'numeric'}:{})}).replace(' г.','')
const num=(n,p=0)=>n==null||!Number.isFinite(+n)?'—':Number(n).toLocaleString('ru-RU',{maximumFractionDigits:p}).replace(/^-0$/,'0')
const rub=(v,p=0)=>v==null?'—':num(v,p)+' ₽'
const pct=n=>n==null?'—':num(n*100,2)+'%'
const fmt=(k,n)=>n==null?'—':['margin','adShare','ctr'].includes(k)?pct(n):['orders','bought','returned','cancelled','shipped','stock','clicks','shows','paid','lost'].includes(k)?num(n):k==='left'?num(n,1):k==='roas'?num(n,2)+'×':rub(n)
const opt=(v,l,x)=>'<option value="'+esc(v)+'" '+(String(v)===String(x)?'selected':'')+'>'+esc(l)+'</option>'
const groups=[
 ['Обзор',['home','house','Главная'],['alerts','bell','Центр уведомлений']],
 ['Аналитика',['sales','chart-no-axes-combined','Продажи'],['finance','wallet','Финансы'],['catalog','box','Ассортимент'],['ads','megaphone','Реклама'],['stock','warehouse','Склады и остатки'],['supplies','truck','Поставки'],['returns','undo-2','Возвраты'],['competitors','trophy','Конкуренты']],
 ['Искусственный интеллект',['ai','sparkles','ИИ-аналитик'],['ideas','lightbulb','Рекомендации'],['reports','file-chart-column','Отчёты'],['logs','list-checks','Журнал действий агента']],
 ['Управление',['sim','flask-conical','Симулятор бизнеса'],['settings','settings','Настройки']]]
const pages=groups.flatMap(g=>g.slice(1))
const scenarios={normal:'Без кризиса',random:'Случайный скрытый кризис',ad_crisis:'Рекламный кризис',surge:'Всплеск спроса',shortage:'Дефицит товаров',excess:'Избыточные запасы',cost:'Рост себестоимости',freight:'Дорогая логистика',delay:'Задержка поставок',returns:'Рост возвратов',conversion:'Падение конверсии',war:'Ценовая война',slump:'Сезонный спад',campaign:'Слабая кампания'}
const metrics={
 revenue:['Выручка','Выкупы в рублях минус возвраты в день корректировки.'],
 profit:['Операционная прибыль','Маржинальная прибыль минус накладные расходы, до налога.'],
 margin:['Маржинальность','Маржинальная прибыль / выручка.'],
 orders:['Заказы','Все оформленные заказы, включая отмены.'],
 avg:['Средний чек','Сумма заказов / число заказов.'],
 orderValue:['Сумма заказов','Сумма цен в момент оформления.'],
 bought:['Выкуплено, шт.','Выкупы по дате реализации, включая заказы прошлых дней.'],
 ads:['Расходы на рекламу','Сумма списаний всех рекламных кампаний.'],
 adShare:['ДРР','Расходы на рекламу / выручка.'],
 capital:['Запасы на складе','Стоимость остатков на конец последнего дня периода.'],
 contribution:['Маржинальная прибыль','Выручка за вычетом себестоимости, рекламы и прочих переменных расходов.'],
 refunds:['Возвраты, ₽','Сумма корректировок в дату возврата.'],
 returned:['Возвраты, шт.','Количество единиц, вернувшихся за период.'],
 cancelled:['Отмены','Заказы, отменённые до отгрузки.'],
 shipped:['Отгружено','Фактические отгрузки в штуках.'],
 ctr:['CTR','Клики / рекламные показы.'],cpc:['CPC','Расход / клики.'],cpa:['CPA','Расход / рекламные заказы.'],roas:['ROAS','Атрибутированная выручка / расход.'],clicks:['Клики','Переходы по рекламе.'],stock:['Остаток, шт.','Товар на конец выбранного периода.'],lost:['Упущено заказов','Спрос сверх доступного остатка.']}
const cols=[['sku','Артикул'],['name','Товар'],['category','Категория'],['price','Цена'],['cost','Себестоимость'],['orders','Заказы'],['revenue','Выручка'],['contribution','Марж. прибыль'],['margin','Маржа, %'],['ads','Реклама'],['adShare','ДРР, %'],['stock','Остаток'],['left','Запас, дней']]
let base,data,session,analysis,first,last,a,b,period='30',compare=true,page='home',scenario='normal',step=7,busy=false,progress='',failure='',chartMode=0,financeSKU='',draft=''
let filter='',category='',sort='revenue',direction=-1,index=0,visible=cols.map(c=>c[0]),collapsed=localStorage.mmCollapse==='1'
let theme=localStorage.mmTheme||'light'
document.documentElement.dataset.theme=theme
function notice(msg){$('#notice').textContent=msg;clearTimeout(notice.timer);notice.timer=setTimeout(()=>$('#notice').textContent='',4400)}
function nav(){
 return '<aside><div class="brand"><img src="src/mark.svg" alt=""><b>MARKET<br>MIND AI</b></div>'+groups.map(([group,...g])=>'<section><h4>'+group+'</h4>'+g.map(([key,i,t])=>'<a href="#'+key+'" title="'+t+'" class="'+(page===key?'active':'')+'">'+icon(i)+'<span>'+t+'</span></a>').join('')+'</section>').join('')+'</aside>'
}
function head(){
 return '<header>'+ib('menu','panel-left','Меню')+'<strong>'+icon('briefcase-business')+'MIRA Creative</strong><span class="oz">OZON</span><div class="spacer"></div><a class="demo" href="#sim"><i></i>'+(session?'Эксперимент':'Основной')+'</a><time>'+date(last,true)+'</time>'+ib('theme',theme==='dark'?'sun':'moon','Сменить тему')+ib('alerts','bell','Уведомления')+btn('logout','Выйти','btn')+'</header>'
}
function controls(){
 let p=span(a,b)
 return '<div class="tools"><label class="picker">'+icon('calendar-days',16)+'<select id="period" aria-label="Период">'+[['today','Сегодня'],['yesterday','Вчера'],[7,'7 дней'],[30,'30 дней'],[90,'90 дней'],['custom','Свой период']].map(([v,t])=>opt(v,t,period)).join('')+'</select></label>'+
 '<span>'+date(a)+' — '+date(b)+'</span>'+btn('custom',icon('chevron-down',16),'square','aria-label="Задать даты"')+
 '<label class="compare"><input id="compare" type="checkbox" '+(compare?'checked':'')+'>Сравнение'+(compare?' · '+(shift(a,-p)<first?'нет истории':date(shift(a,-p))+' — '+date(shift(a,-1))):'')+'</label></div>'
}
function setPeriod(p){
 period=p;b=p==='yesterday'?shift(last,-1):last
 a=['today','yesterday'].includes(p)?b:shift(b,1-Number(p));if(a<first)a=first
 index=0
}
function delta(k,x,y){
 if(x==null||y==null||!y)return ''
 const rate=['margin','adShare','ctr'].includes(k)
 const d=rate?(x-y)*100:(x-y)/Math.abs(y)*100
 let cls=d===0||['capital','stock'].includes(k)?'flat':(d>0)!==['ads','adShare','refunds','returned','cancelled','lost','cpc','cpa'].includes(k)?'up':'down'
 return '<em class="'+cls+'">'+(d>0?'+':'')+num(d,1)+(rate?' п.п.':'%')+'</em>'
}
function kpis(keys=Object.keys(metrics).slice(0,10),s=analysis){
 return '<div class="kpis">'+keys.map(k=>{
 const [label,formula]=metrics[k],x=s.current[k],y=s.prev?.[k]
 return '<article class="kpi" tabindex="0" data-tip="'+esc(formula)+'"><label>'+label+'<small>ⓘ</small></label><b>'+fmt(k,x)+'</b>'+(compare?'<div>'+(s.prev?'Было '+fmt(k,y):'Нет истории')+delta(k,x,y)+'</div>':'')+'</article>'
 }).join('')+'</div>'
}
const panel=(title,body,extra='',cls='')=>'<article class="panel '+cls+'"><div class="paneltop"><h2>'+title+'</h2>'+extra+'</div>'+body+'</article>'
const dot=(i)=>'<i style="background:var(--p'+i+')"></i>'
const modes=[['Выручка и прибыль','revenue','profit'],['Заказы и выкупы','orders','bought'],['Реклама','ads'],['Маржинальность','margin']]
let graphs=[]
function graph(series,mode=0,sku=false,interactive=false){
 let [title,...keys]=modes[mode]
 if(sku&&mode===0){keys[1]='contribution';title='Выручка и маржинальная прибыль'}
 const id=graphs.push({series,keys})-1
 const vals=series.flatMap(r=>keys.map(k=>r[k])).filter(Number.isFinite)
 const lo=Math.min(0,...vals),hi=Math.max(0,...vals),step=(hi-lo||1)/4
 const x=i=>series.length===1?371:72+i*598/(series.length-1)
 const y=n=>212-(n-lo)/step*46
 let svg='<svg class="plot" viewBox="0 0 690 250" role="img" aria-label="'+title+'">'
 for(let i=0;i<5;i++){
  const n=lo+i*step
  const label=mode===3?pct(n):Math.abs(n)>=1e6?num(n/1e6,2)+' млн':Math.abs(n)>999?num(n/1000,1)+' тыс.':num(n,1)
  svg+='<text x="62" y="'+(y(n)+4)+'" text-anchor="end">'+label+'</text><path d="M72 '+y(n)+'H670" class="gridline"/>'
 }
 series.forEach((v,i)=>{if(i%Math.ceil(series.length/7)===0)svg+='<text text-anchor="middle" x="'+x(i)+'" y="239">'+date(v.day).replace('.','')+'</text>'})
 keys.forEach((key,j)=>{
 const path=series.map((r,i)=>r[key]==null?'':((!i||series[i-1][key]==null)?'M':'L')+x(i)+' '+y(r[key])).join(' ')
 let g='g'+id+'x'+j
 svg+='<defs><linearGradient id="'+g+'" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--p'+j+')" stop-opacity=".2"/><stop offset="1" stop-color="var(--p'+j+')" stop-opacity=".01"/></linearGradient></defs>'
 if(series.every(v=>v[key]!=null))svg+='<path d="'+path+' L'+x(series.length-1)+' '+y(0)+'H'+x(0)+'Z" fill="url(#'+g+')"/>'
 svg+='<path d="'+path+'" stroke="var(--p'+j+')" fill="none" stroke-width="2.6" stroke-linejoin="round"/>'
 series.forEach((r,i)=>{if(r[key]!=null)svg+='<circle cx="'+x(i)+'" cy="'+y(r[key])+'" r="'+(series.length>40?1:3.4)+'" fill="var(--p'+j+')" stroke="var(--panel)" stroke-width="1"/>'})
 })
 svg+='</svg>'
 return panel(title,'<div class="legend">'+keys.map((k,j)=>'<span>'+dot(j)+metrics[k][0]+'</span>').join('')+'</div><div class="chart" data-graph="'+id+'">'+svg+'<div class="marker"></div><output></output></div>',interactive?'<select id="mode" aria-label="График">'+modes.map(([t],i)=>opt(i,t,mode)).join('')+'</select>':'')
}
function donut(v){
 const entries=[['Себестоимость',v.cogs],['Комиссии',v.fee],['Логистика',v.logistics],['Реклама',v.ads],['Хранение',v.storage],['Прочие',v.misc+v.overhead]]
 const total=entries.reduce((n,r)=>n+Math.max(0,r[1]),0);let cur=0
 const stops=entries.map(([,val],i)=>{const prev=cur;cur+=total?Math.max(0,val)/total*100:0;return 'var(--p'+i+') '+prev+'% '+cur+'%'}).join(',')
 return panel('Структура расходов','<div class="donutwrap"><div class="donut" style="background:conic-gradient('+stops+')"><div><b>'+rub(total)+'</b>Расходы</div></div><div class="breakdown">'+entries.map(([key,n],i)=>'<div title="'+pct(ratio(n,total))+'"><span>'+dot(i)+key+'</span><b>'+rub(n)+'</b></div>').join('')+'</div></div>'+(entries.some(r=>r[1]<0)?'<small>Круг показывает только положительные расходы. Корректировки отражены в отчёте.</small>':''))
}
const empty=t=>'<div class="empty">'+esc(t)+'</div>'
const td=(v,cls='')=>'<td class="'+cls+'">'+v+'</td>'
const table=(heads,rows)=>'<div class="scroll"><table><thead><tr>'+heads.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>'
const cellName=p=>'<button class="product" data-sku="'+esc(p.sku)+'">'+esc(p.name)+'<small>'+esc(p.sku)+'</small></button>'
function ranking(title,list,extra=''){
 return panel(title,list.length?table(['Товар','Выручка','Марж. прибыль','Маржа','Остаток'],list.map(p=>'<tr data-sku="'+p.sku+'">'+td(cellName(p))+td(rub(p.revenue))+td(rub(p.contribution),p.contribution<0?'negative':'positive')+td(pct(p.margin))+td(num(p.stock))+'</tr>')):empty('За выбранный период таких товаров нет'),extra)
}
const pair=(x,y,cls='')=>'<div class="pair '+cls+'">'+x+y+'</div>'
const sortBy=(items,k,dir=-1)=>[...items].sort((a,b)=>a[k]==null?(b[k]==null?0:1):b[k]==null?-1:dir*(typeof a[k]==='string'?a[k].localeCompare(b[k],'ru',{numeric:true}):a[k]-b[k]))
const bars=(map)=>{
 const rows=Object.entries(map).sort((a,b)=>b[1]-a[1]),max=Math.max(...rows.map(r=>Math.abs(r[1])),1)
 return '<div class="bars">'+rows.map(([t,v],i)=>'<div><span>'+esc(t)+'</span><b>'+rub(v)+'</b><i style="width:'+Math.abs(v)/max*100+'%;background:var(--p'+i%6+')"></i></div>').join('')+'</div>'
}
function risks(){
 const stock=data.catalog.filter(p=>['risk','empty'].includes(p.risk)),surplus=data.catalog.filter(p=>p.left!=null&&p.left>45)
 const riskList=(t,list)=>panel(t+' · '+list.length,'<small>На '+date(last,true)+'</small>'+(list.length?'<div class="list">'+list.map(p=>'<div>'+cellName(p)+'<b>'+(p.risk==='empty'?'Нет в наличии':num(p.left,1)+' дн.')+'</b></div>').join('')+'</div>':empty('Не обнаружено')))
 return pair(riskList('Риск дефицита',stock),riskList('Запас более 45 дней',surplus))
}
function signals(){
 const {current:v,prev,items}=analysis,notes=[]
 if(prev)for(const key of ['profit','revenue','adShare','refunds']){
 const change=prev[key]?((v[key]-prev[key])/Math.abs(prev[key])):0
 if(v[key]!=null&&(['profit','revenue'].includes(key)?change<-.1:change>.2))notes.push(metrics[key][0]+' · '+(change>0?'+':'')+pct(change)+' к прошлому периоду')
 }
 const losses=items.filter(p=>p.contribution<0)
 if(losses.length)notes.push('Отрицательная маржинальная прибыль у '+losses.length+' из '+items.length+' SKU. Суммарно '+rub(losses.reduce((s,p)=>s+p.contribution,0))+'.')
 if(v.lost)notes.push('Не удалось принять '+num(v.lost)+' заказов из-за недоступного остатка.')
 return panel('Аномалии',notes.length?notes.map(n=>'<p class="signal">'+icon('circle-dot',16)+esc(n)+'</p>').join(''):empty('Срабатываний по заданным правилам нет'),'<small data-tip="Падение прибыли или выручки более 10%, рост ДРР или возвратов более 20%, убыточный товар или дефицит.">Правила ⓘ</small>')
}
function home(){
 const {items,current,series}=analysis,cats={}
 for(const p of items)cats[p.category]=(cats[p.category]||0)+p.revenue
 const top=sortBy(items,'contribution')
 return kpis()+pair(graph(series,chartMode,false,true),donut(current),'wide')+
 ranking('Лидеры по прибыли',top.filter(p=>p.contribution>0).slice(0,5),'<a href="#catalog">Весь ассортимент '+icon('arrow-right',16)+'</a>')+
 pair(panel('Выручка по категориям',bars(cats)),signals())+
 ranking('Убыточные товары',top.reverse().filter(p=>p.contribution<0).slice(0,5))+
 risks()+panel('Последние рекомендации',ideas.length?ideas.slice(0,3).map(i=>'<a class="strip" href="#ideas">'+esc(i.details.title)+'</a>').join(''):empty('Пока нет рекомендаций.'))
}
function filtered(){
 return sortBy(analysis.items.filter(p=>(!category||p.category===category)&&[p.name,p.sku,p.category].join(' ').toLowerCase().includes(filter.toLowerCase().trim())),sort,direction)
}
function catalog(){
 const categories=[...new Set(analysis.items.map(p=>p.category))]
 return panel('Товары · '+analysis.items.length,'<div class="filters"><label class="search">'+icon('search')+'<input id="filter" value="'+esc(filter)+'" placeholder="Поиск по названию или SKU" aria-label="Поиск"></label>'+
 '<select id="category" aria-label="Категория">'+opt('','Все категории',category)+categories.map(t=>opt(t,t,category)).join('')+'</select><details><summary>'+icon('columns-3',16)+' Столбцы</summary><div class="popover">'+cols.map(([k,t])=>'<label><input type="checkbox" data-column="'+k+'" '+(visible.includes(k)?'checked':'')+(k==='name'?' disabled':'')+'>'+t+'</label>').join('')+'</div></details>'+
 btn('csv',icon('download',16)+' CSV','btn')+'</div><div id="grid">'+grid()+'</div><small>Цена и себестоимость по последнему заказу периода, при отсутствии заказов — из каталога. Прогноз на '+date(last,true)+'. Прибыль до накладных расходов.</small>')
}
function grid(){
 const items=filtered(),c=cols.filter(([k])=>visible.includes(k)),size=15,max=Math.max(1,Math.ceil(items.length/size))
 index=Math.min(max-1,Math.max(0,index))
 return (items.length?table(c.map(([k,t])=>'<button data-sort="'+k+'">'+t+(k===sort?(direction===1?' ↑':' ↓'):'')+'</button>'),items.slice(index*size,(index+1)*size).map(p=>'<tr data-sku="'+p.sku+'">'+c.map(([k])=>td(k==='name'?cellName(p):['category','sku'].includes(k)?esc(p[k]):fmt(k,p[k]),(p[k]<0?'negative ':'')+(['category','sku','name'].includes(k)?'text':''))).join('')+'</tr>')):empty('Товаров по этому запросу нет'))+
 '<div class="pager"><span>Найдено '+items.length+'</span>'+ib('prev','chevron-left','Предыдущая страница')+(index+1)+' / '+max+ib('next','chevron-right','Следующая страница')+'</div>'
}
function pnl(s,sku){
 const rows=[['gross','Продажи до возвратов'],['refunds','Возвраты и корректировки',-1],['revenue','Выручка',1,true],['cogs','Себестоимость',-1],['fee','Комиссии',-1],['delivery','Прямая логистика',-1],['reverse','Обратная логистика',-1],['storage','Хранение',-1],['ads','Реклама',-1],['packing','Упаковка',-1],['other','Прочие переменные',-1],['contribution','Маржинальная прибыль',1,true],...sku?[]:[['overhead','Постоянные расходы',-1],['profit','Операционная прибыль',1,true]]]
 return panel('Прибыли и убытки',table(['Статья','Выбранный период',...compare?['Предыдущий','Разница']:[]],rows.map(([k,t,sign=1,strong])=>{
 const x=s.current[k]*sign,y=s.prev?s.prev[k]*sign:null
 return '<tr class="'+(strong?'total':'')+'">'+td(t)+td(rub(x,2))+(compare?td(rub(y,2))+td(y==null?'—':rub(x-y,2),y!=null&&x<y?'negative':''):'')+'</tr>'
 }))+'<small>'+(sku?'Постоянные расходы на SKU не распределяются.':'Операционная прибыль рассчитана до налогов. Возвраты уже вычтены из выручки.')+'</small>')
}
function finance(){
 const s=financeSKU?summary(data,a,b,financeSKU):analysis
 return '<div class="filters"><select id="fin" aria-label="Детализация">'+opt('','Компания целиком',financeSKU)+data.catalog.map(p=>opt(p.sku,p.sku+' · '+p.name,financeSKU)).join('')+'</select></div>'+pair(graph(s.series,0,!!financeSKU),donut(s.current),'wide')+pnl(s,financeSKU)
}
dialog.addEventListener?.('close',()=>{if(!dialog.open)dialog.replaceChildren()})
function product(sku){
 const p=analysis.items.find(p=>p.sku===sku),s=summary(data,a,b,sku)
 dialog.innerHTML='<div class="dialogtop"><div><small>'+p.sku+' · '+esc(p.category)+'</small><h2>'+esc(p.name)+'</h2></div>'+ib('close','x','Закрыть')+'</div>'+
 '<p>'+date(a)+' — '+date(b)+' · Цена '+rub(p.price,2)+' · Себестоимость '+rub(p.cost,2)+'</p>'+
 kpis(['revenue','contribution','margin','orders','returned'],s)+
 pair(graph(s.series,0,true),graph(s.series,1,true))+
 pair(pnl(s,true),donut(s.current))+
 panel('Реклама · '+esc(p.campaign),kpis(['ads','ctr','cpc','cpa','roas'],s))+
 panel('Склад · '+esc(p.warehouse),'<p>На конец периода '+num(p.stock)+' шт. на '+rub(p.capital)+'. Прогноз на '+date(last)+': '+(p.left==null?'недостаточно данных':num(p.left,1)+' дн.')+'. В пути '+num(p.incoming)+' шт.'+(p.eta?' · '+date(p.eta):'')+'</p>')+
 panel('Возвраты и выкупы',table(['Дата','Выкуплено','Возвращено','Возвраты, ₽'],s.series.slice().reverse().map(d=>'<tr>'+td(date(d.day))+td(num(d.bought))+td(num(d.returned))+td(rub(d.refunds,2))+'</tr>')))
 dialog.showModal();dialog.scrollTop=0
}
function other(){
 const {current:v,items,series}=analysis
 if(page==='alerts')return signals()+risks()
 if(page==='sales')return kpis(['orders','orderValue','bought','shipped','avg'])+graph(series,1)+ranking('Продажи по товарам',sortBy(items,'revenue'))
 if(page==='ads'){
 const groups={}
 items.forEach(p=>{const row=groups[p.campaign]??={ads:0,clicks:0,paid:0,attributed:0};for(const k of Object.keys(row))row[k]+=p[k]})
 return kpis(['ads','adShare','ctr','cpc','roas'])+graph(series,2)+panel('Кампании',table(['Название','Расход','Клики','Заказы','ROAS'],Object.entries(groups).map(([k,p])=>'<tr>'+td(esc(k))+td(rub(p.ads))+td(num(p.clicks))+td(num(p.paid))+td(fmt('roas',ratio(p.attributed,p.ads)))+'</tr>')))
 }
 if(page==='stock'){
 const totals={};for(const p of items)totals[p.warehouse]=(totals[p.warehouse]||0)+p.capital
 return panel('Стоимость запасов на '+date(b),bars(totals))+risks()+panel('Остатки',table(['Товар','Склад','Остаток','Капитал','Запас на '+date(last)],items.map(p=>'<tr data-sku="'+p.sku+'">'+td(cellName(p))+td(esc(p.warehouse))+td(num(p.stock))+td(rub(p.capital))+td(p.left==null?'—':num(p.left,1)+' дн.')+'</tr>')))
 }
 if(page==='supplies'){
 const list=data.supplies.filter(p=>p.ordered<=b&&(!p.received||p.received>=a))
 return panel('Партии в пути или поступившие за период',list.length?table(['Артикул','Заказ','План','Факт','Штук','Стоимость'],list.map(p=>'<tr data-sku="'+p.sku+'">'+td(p.sku)+td(date(p.ordered))+td(date(p.eta))+td(p.received&&p.received<=b?date(p.received):'В пути')+td(num(p.qty))+td(rub(p.amount))+'</tr>')):empty('Поставок нет'))
 }
 if(page==='returns')return kpis(['refunds','returned','cancelled','bought','revenue'])+panel('По товарам',table(['Товар','Возвраты, шт.','Сумма','Обратная логистика'],sortBy(items,'refunds').map(p=>'<tr data-sku="'+p.sku+'">'+td(cellName(p))+td(num(p.returned))+td(rub(p.refunds))+td(rub(p.reverse))+'</tr>')))
 if(page==='settings')return panel('Оформление',btn('theme',icon(theme==='dark'?'sun':'moon')+' Переключить тему','btn')+'<p>Данные MIRA Creative синтетические. Все суммы в рублях. База обновляется после запуска эксперимента.</p>')
 if(page==='ai')return ai()
 if(page==='ideas')return ideasView()
 if(page==='logs')return panel('Инструменты выбранного диалога',runs.flatMap(r=>r.calls||[]).map(explain).join('')||empty('Выберите диалог в разделе ИИ-аналитика.'))
 return panel(pages.find(x=>x[0]===page)[2],empty(page==='competitors'?'В разработке. Данные сторонних продавцов не опубликованы.':'В разработке. ИИ-аналитик ещё не подключён.'))
}
const prompts=['Проведи полный аудит бизнеса','Почему упала прибыль?','Найди убыточные товары','Проверь эффективность рекламы','Какие товары необходимо закупить?','Где мы теряем деньги?','Какие товары являются точками роста?','Сформируй план действий на неделю','Сравни текущий месяц с предыдущим','Подготовь отчёт для собственника']
let aiState={},threads=[],cid=null,runs=[],ideas=[],working=false,stage='',live=[],query='',aiError='',generation=0
const states=['Новая','На рассмотрении','Одобрена','Отклонена','В работе','Выполнена']
const act=(k,t,id='',cls='btn')=>btn(k,t,cls,'data-id="'+esc(id)+'"')
const pretty=v=>'<pre>'+esc(JSON.stringify(v,null,2))+'</pre>'
const explain=d=>'<details><summary>'+esc(d.label)+'</summary>'+pretty(d.args)+pretty(d.result)+'</details>'
const rich=t=>esc(t).replace(/\*\*([^*\n]+)\*\*/g,'<b>$1</b>').replace(/\n/g,'<br>')
function evidence(d){
 const rows=d.result.data
 if(!rows||typeof rows!=='object')return ''
 if(d.name==='get_daily_metrics'&&rows.length&&rows.every(r=>Number.isFinite(r.profit)))return graph(rows)
 const list=Array.isArray(rows)?rows:[rows]
 if(!list.length)return ''
 const labels={day:'Дата',sku:'Артикул',category:'Категория',campaign:'Кампания',orders:'Заказы',revenue:'Выручка',contribution:'Марж. прибыль',profit:'Опер. прибыль',ads:'Реклама',stock:'Остаток',returned:'Возвраты',roas:'ROAS',lost:'Потери, шт.',gross:'Реализация',refunds:'Возвраты, ₽',cogs:'Себестоимость',fee:'Комиссия',margin:'Маржа'}
 const keys=Object.keys(labels).filter(k=>list[0][k]!=null).slice(0,7)
 if(!keys.length)return ''
 return table(keys.map(k=>labels[k]),list.map(row=>'<tr>'+keys.map(k=>td(row[k]==null?'—':typeof row[k]==='number'?esc(fmt(k,row[k])):esc(row[k]))).join('')+'</tr>'))+
 list.filter(r=>r.sku&&analysis.items.some(i=>i.sku===r.sku)).slice(0,4).map(r=>'<button class="btn" data-sku="'+esc(r.sku)+'">'+esc(r.sku)+' · '+esc(analysis.items.find(i=>i.sku===r.sku).name)+'</button>').join('')
}
function threadList(){
 return threads.filter(t=>t.title.toLowerCase().includes(query.toLowerCase())).map(t=>'<div class="thread '+(t.id===cid?'chosen':'')+'">'+act('thread',(t.pinned?'Закреплён · ':'')+esc(t.title),t.id,'threadname')+'<details><summary>Действия</summary>'+act('pin',t.pinned?'Открепить':'Закрепить',t.id)+act('rename','Изменить название',t.id)+act('remove','Удалить',t.id)+'</details></div>').join('')||empty('Диалогов нет')
}
function ai(){
 const lastRun=runs.at(-1),usage=aiState.usage
 const trace=working?live:lastRun?.calls||[]
 const messages=runs.map(r=>'<section class="turn"><small>'+esc(r.period?.from)+' — '+esc(r.period?.to)+'</small>'+(r.messages||[]).map(m=>'<div class="'+m.role+'">'+rich(m.text)+'</div>').join('')+(r.status!=='done'?'<small>Ответ не завершён</small>':'')+(r.calls||[]).map(d=>evidence(d)+explain(d)).join('')+ideas.filter(i=>i.run===r.id).map(i=>'<a class="strip" href="#ideas">'+esc(i.details.title)+' →</a>').join('')+'</section>').join('')
 return '<div class="workspace">'+panel('Диалоги',act('new','+ Новый диалог')+'<input type="search" id="findChat" placeholder="Поиск по названию" value="'+esc(query)+'"><div id="threadList">'+threadList()+'</div>')+
 '<article class="panel chat">'+(messages||'<div class="aiintro">'+icon('sparkles',38)+'<h2>Что разберём сегодня?</h2><p>Выберите период и задайте вопрос о бизнесе.</p></div><div class="questions">'+prompts.map(t=>btn('prompt',esc(t),'btn')).join('')+'</div>')+
 '<div class="composebox"><small id="live" role="status">'+esc(stage)+'</small><p class="negative">'+esc(aiError)+'</p><div class="composer"><textarea id="draft" maxlength="2000" rows="3" placeholder="Задайте вопрос об аналитике…" '+(working?'disabled':'')+'>'+esc(draft)+'</textarea>'+btn('send',icon('send')+' Отправить','primary',working||!aiState.ready?'disabled':'')+'</div><small>'+(aiState.ready?esc(aiState.model)+' · Ответы проверяйте по источникам.':'Gemini не подключён. Отправка отключена.')+'</small></div></article>'+
 panel('Контекст','<b>MIRA Creative</b><p>'+date(a)+' — '+date(b,true)+'<br>Сегодня · '+date(last,true)+'<br>'+(session?'Эксперимент · '+session.days.length+' дн.':'Основной магазин')+'</p><a href="#finance">Финансы</a> · <a href="#catalog">Ассортимент</a><p>Источники · продажи, расходы, реклама, склад</p><h2>Вызовы</h2><div id="trace">'+(trace.map(explain).join('')||empty('Нет вызовов'))+'</div>'+(lastRun?'<small>'+num(lastRun.duration/1000,1)+' с · '+num(lastRun.tokens)+' токенов</small>':'')+'<p>Сегодня · '+(usage?.requests||0)+' запросов к модели</p>')+'</div>'
}
function ideasView(){
 return (aiError?'<p>'+esc(aiError)+'</p>':'')+(ideas.map(i=>{
 const v=i.details,t=v.action,id=i.id
 const type={price:'Цена, %',budget:'Бюджет, %',pause:'Остановка кампании',supply:'Поставка, шт.',review:'Ручная проверка'}[t.kind]
 return panel(esc(v.title),'<small>'+esc(v.category)+' · '+esc(i.period.from)+' — '+esc(i.period.to)+' · '+new Date(i.created).toLocaleDateString('ru-RU')+'</small><p>'+esc(v.problem)+'</p><b>'+esc(v.proposal)+'</b><p>'+esc(type)+' · '+esc(t.target)+(t.value?' · '+num(t.value):'')+'</p><p>Гипотеза · '+esc(v.hypothesis)+'<br>Допущения · '+esc(v.assumptions)+'<br>Риски · '+esc(v.risks)+'</p>'+explain(v.evidence)+'<p>Финансовый эффект оценивается только по результатам эксперимента.</p><div class="filters"><select id="state'+id+'">'+states.map(s=>opt(s,s,i.status)).join('')+'</select><input id="note'+id+'" maxlength="1000" placeholder="Комментарий" value="'+esc(i.comment||'')+'">'+act('save','Сохранить',id)+act('accept','Одобрить',id)+act('reject','Отклонить',id)+(t.kind==='review'?'':'<select id="horizon'+id+'">'+[7,14,30].map(n=>opt(n,n+' дней',7)).join('')+'</select>'+act('trial','Проверить в симуляторе',id,'primary'))+'</div>'+(i.trials||[]).map(t=>trialView(t.result,t.days)).join(''),esc(v.priority)+' · '+esc(i.status))
 }).join('')||panel('Решения',empty('Рекомендаций пока нет. Одобрение не меняет параметры магазина.')))
}
function trialView(values,h){
 if(!values)return ''
 const [x,y]=values
 return '<h3>Модельная оценка · '+h+' дн.</h3>'+table(['Показатель','Решение','Контроль','Изменение'],Object.entries({revenue:'Выручка',profit:'Прибыль',orders:'Заказы',ads:'Реклама',margin:'Маржинальность',stock:'Остатки',missed:'Упущенные заказы',refunds:'Возвраты'}).map(([k,t])=>{
 const f=n=>k==='missed'?num(n):fmt(k,n)
 return '<tr>'+td(t)+td(f(x[k]))+td(f(y[k]))+td(x[k]==null||y[k]==null?'—':k==='margin'?num((x[k]-y[k])*100,2)+' п.п.':f(x[k]-y[k]))+'</tr>'
 }).join(''))+'<small>Оценка на виртуальных данных. Изменения остатков, возвратов и упущенных заказов показывают побочные эффекты.</small>'
}
async function loadAI(){
 const version=++generation
 try{
 const [info,all,thread]=await Promise.all([request('list'),request('decisions'),cid?request('thread',{cid}):null])
 if(version!==generation)return
 aiState=info;threads=info.threads;ideas=all;runs=thread?.runs||[]
 }catch(e){aiError=e.message}
 if(data&&!working)render()
}
async function assistantAction(k,id){
 if(working||busy)return
 aiError='';stage=''
 try{
 if(k==='new'||k==='thread'){cid=id||null;runs=[];draft=''}
 if(k==='remove'){if(!confirm('Удалить диалог, вызовы и связанные рекомендации?'))return;await request('delete',{cid:id});if(cid===id)cid=null}
 if(k==='rename'){const title=prompt('Новое название')?.trim();if(title)await request('edit',{cid:id,title})}
 if(k==='pin')await request('edit',{cid:id,pin:!threads.find(t=>t.id===id).pinned})
 if(['save','accept','reject'].includes(k))await request('status',{rec:id,status:k==='save'?$('#state'+id).value:k==='accept'?'Одобрена':'Отклонена',comment:$('#note'+id).value})
 if(k==='trial'){
 if(session)return notice('Сначала сбросьте текущий эксперимент в симуляторе.')
 const horizon=+$('#horizon'+id).value,action=ideas.find(i=>i.id===id).details.action
 if(!confirm('Применить решение «'+ideas.find(i=>i.id===id).details.title+'» для '+action.target+' только к новой копии основного магазина на '+horizon+' дн.?'))return
 step=horizon;scenario='normal';location.hash='sim';await run(false,{rec:id,horizon,confirm:true});return
 }
 if(k==='send'){
 if(!draft.trim()||!aiState.ready)return
 working=true;live=[];stage='Запрос отправлен';render()
 await request('ask',{question:draft.trim(),cid,period:{from:a,to:b}},event=>{
 if(event.cid)cid=event.cid
 if(event.stage)stage=event.stage
 if(event.detail)live.push(event.detail)
 if($('#live'))$('#live').textContent=stage
 if($('#trace'))$('#trace').innerHTML=live.map(explain).join('')
 if(event.done){draft='';stage='Ответ получен'}
 })
 }
 }catch(e){aiError=e.message;stage='';notice(e.message)}
 finally{working=false}
 await loadAI()
}
function simulator(){
 const count=session?.days?.length||0,control=session?.control??[],steps=(session?.horizon||30)-count
 const periodDays=count||step
 const before=aggregate(base.days.slice(-periodDays))
 const after=count?aggregate(session.days):null
 const sum=key=>control.reduce((n,r)=>n+Number(r[key]),0)
 const cards=['orders','revenue','profit','ads'].map(k=>'<tr>'+td(metrics[k][0])+td(fmt(k,before[k]))+td(fmt(k,after?.[k]))+td(count&&control.length===count?fmt(k,sum(k)):'—')+td(count&&control.length===count?fmt(k,after[k]-sum(k)):'—')+'</tr>')
 return panel('Параметры эксперимента','<p>Старт после '+date(base.anchor,true)+' · Основной магазин не меняется.</p>'+
 '<div class="filters"><select id="scenario" aria-label="Сценарий" '+(session||busy?'disabled':'')+'>'+Object.entries(scenarios).map(([v,t])=>opt(v,t,scenario)).join('')+'</select>'+
 '<select aria-label="Шаг" id="step" '+(busy||session?.target?'disabled':'')+'>'+(session?.horizon?[session.horizon]:[1,7,30]).map(n=>'<option value="'+n+'" '+(n>steps?'disabled ':'')+(n===step?'selected':'')+'>'+n+(n===1?' день':' дней')+'</option>').join('')+'</select>'+
 btn('run',icon('play',16)+(session?.target?'Продолжить':!steps?'Завершено':session?'Ещё '+step+' дн.':'Создать и запустить'),'primary',busy||!steps&&!session?.target?'disabled':'')+
 btn('reset',icon('rotate-ccw',16)+' Сбросить','btn',busy||!session?'disabled':'')+'</div>'+
 '<p role="status" id="progress">'+esc(progress||('Доступно '+steps+' из '+(session?.horizon||30)+' дней. У каждой сессии есть контрольный магазин без кризиса.'))+'</p>'+
 (failure?'<p id=sim-error class="negative">'+esc(failure)+'</p>':'')+(session?'<small>Копия доступна до '+new Date(session.expires).toLocaleTimeString('ru-RU')+' по местному времени. Итоги открыты во всех разделах.</small>':'<small>Сессия на один час. Дни рассчитываются последовательно. Дождитесь завершения на этой вкладке.</small>'))+
 (session?.trial?trialView(session.trial,session.horizon):'')+panel('Результат · '+periodDays+' дн.',table(['Показатель','До запуска','Эксперимент','Контроль','К контролю'],cards)+
 '<small>До запуска — предыдущие '+periodDays+' дн. Контроль — те же виртуальные даты без события. Суммы в рублях.</small>')+
 (count?graph(session.days.map(d=>({day:d.day,...aggregate([d])})))+ '<a href="#home" class="btn">Открыть аналитику эксперимента '+icon('arrow-right')+'</a>':'')
}
function render(){
 graphs=[];analysis=summary(data,a,b)
 const label=page==='home'?'Обзор бизнеса':pages.find(p=>p[0]===page)[2]
 const content=page==='home'?home():page==='finance'?finance():page==='catalog'?catalog():page==='sim'?simulator():other()
 root.className=collapsed?'collapsed':''
 root.innerHTML=nav()+'<div class="veil" data-act="menu"></div><main>'+head()+'<div class="content"><div class="heading"><h1>'+label+'</h1>'+(!['settings','sim','ideas','reports','logs','competitors'].includes(page)?controls():'')+'</div>'+
 (session&&page!=='sim'?'<a class="strip" href="#sim">Копия · '+esc(session.horizon?'Проверка решения':scenarios[scenario])+' · '+session.days.length+' дн. '+esc(progress)+' '+icon('arrow-right',16)+'</a>':'')+content+'</div></main>'
 document.title=label+' · Market Mind AI'
}
function route(){
 const key=location.hash.slice(1)
 page=pages.some(p=>p[0]===key)?key:'home'
 if(data){render();window.scrollTo(0,0);if(!working&&['ai','ideas','home','logs'].includes(page))loadAI()}
}
function applyData(){
 const more=session?.days??[]
 data={...base,days:[...base.days,...more],catalog:session?.catalog??base.catalog,
 supplies:session?.supplies?[...session.supplies,...base.supplies.filter(p=>p.received)]:base.supplies}
 first=data.days[0].day;last=data.days.at(-1).day
 setPeriod('30')
 if(more.length){period='custom';a=more[0].day;b=last}
}
function forget(){
 for(const key of ['mmKey','mmScenario','mmTarget'])sessionStorage.removeItem(key)
 session=null;progress='';step=7;applyData()
}
async function sync(){
 const r=await request('data')
 session={...r,days:normalize(r.days),target:Number(sessionStorage.mmTarget)||0}
 scenario=sessionStorage.mmScenario||'normal'
 if(session.target&&session.days.length===session.target&&session.control.length===session.target){session.target=0;sessionStorage.removeItem('mmTarget')}
 if(session.horizon)step=session.horizon;else if(session.days.length+step>30)step=1
 applyData()
}
async function run(reset=false,trial=null){
 if(busy||working)return
 busy=true;failure='';progress=reset?'Удаляем копии…':'Подготовка сессии…';render()
 try{
 if(reset){await request('reset');forget();return}
 if(!session){
  const created=trial?await request('trial',trial):await request('create',{choice:scenario})
  sessionStorage.mmKey=created.token;sessionStorage.mmScenario=scenario
  session={days:[],control:[],expires:created.expires,horizon:trial?.horizon}
 }
 const target=session.target||session.days.length+step
 sessionStorage.mmTarget=String(target);session.target=target
 for(let day=1;day<=target;day++){
 for(const op of ['step','control']){
 if(day<=(op==='step'?session.days.length:session.control.length))continue
 progress=(op==='step'?'Эксперимент':'Контроль')+' · день '+day+' из '+target
 if($('#progress'))$('#progress').textContent=progress
 await request(op,{day})
 }
 }
 progress='Обновляем аналитику…';if($('#progress'))$('#progress').textContent=progress
 await sync()
 session.target=0;sessionStorage.removeItem('mmTarget')
 progress='Готово · '+date(last,true);notice('Аналитика обновлена')
 }catch(e){
 failure=e.message;progress=''
 if([401,410].includes(e.status))forget()
 else if(session&&!reset){try{await sync()}catch{}}
 }finally{busy=false;cid=null;runs=[];draft='';render();loadAI()}
}
async function start(){
 try{
 const r=await request('main')
 base={...r,days:normalize(r.days)}
 applyData()
 if(sessionStorage.mmKey){try{await sync()}catch(e){if([410,401].includes(e.status))forget();else throw e;notice(e.message)}}
 route()
 }catch(e){root.innerHTML='<div class="loading"><h2>Не удалось загрузить данные</h2><p>'+esc(e.message)+'</p>'+btn('reload','Повторить','primary')+(sessionStorage.mmKey?btn('leave','Открыть основной магазин','btn'):'')+'</div>'}
}
function custom(){
 dialog.innerHTML='<div class="dialogtop"><h2>Выберите период</h2>'+ib('close','x','Закрыть')+'</div><form id="dates">'+['С','По'].map((t,i)=>'<label>'+t+'<input type="date" name="'+(i?'to':'from')+'" required min="'+first+'" max="'+last+'" value="'+(i?b:a)+'"></label>').join('')+'<button class="primary">Применить</button></form>'
 dialog.showModal()
}
document.addEventListener('submit',e=>{
 if(e.target.id!=='dates')return
 e.preventDefault();const f=new FormData(e.target)
 if(f.get('from')>f.get('to')){e.target.querySelector('[name=to]').setCustomValidity('Конец периода раньше начала');e.target.reportValidity();return}
 a=f.get('from');b=f.get('to');period='custom';index=0;dialog.close();render()
})
document.addEventListener('input',e=>{
 if(e.target.id==='findChat'){query=e.target.value;$('#threadList').innerHTML=threadList()}
 if(e.target.id==='filter'){filter=e.target.value;index=0;$('#grid').innerHTML=grid()}
 if(e.target.id==='draft')draft=e.target.value
 if(e.target.type==='date')e.target.form.querySelector('[name=to]').setCustomValidity('')
})
document.addEventListener('change',e=>{
 const el=e.target,v=el.value
 if(working&&el.id==='period'){el.value=period;return}
 if(el.id==='period'){
 if(v==='custom'){el.value=period;custom();return}
 setPeriod(v)
 }else if(el.id==='compare')compare=el.checked
 else if(el.id==='mode')chartMode=+v
 else if(el.id==='step')step=+v
 else if(el.id==='scenario')scenario=v
 else if(el.id==='fin')financeSKU=v
 else if(el.id==='category'){category=v;index=0}
 else if(el.dataset.column){
 visible=el.checked?[...visible,el.dataset.column]:visible.filter(k=>k!==el.dataset.column)
 $('#grid').innerHTML=grid();return
 }else return
 render()
})
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-act],[data-sku],[data-sort]')
 if(!el){if(!e.target.closest('details'))document.querySelectorAll('details[open]').forEach(x=>x.open=false);if(e.target.closest('aside a'))root.classList.remove('opened');return}
 if(el.dataset.sku){product(el.dataset.sku);return}
 if(el.dataset.sort){direction=sort===el.dataset.sort?-direction:-1;sort=el.dataset.sort;index=0;$('#grid').innerHTML=grid();return}
 switch(el.dataset.act){
 case 'logout':logout();break
 case 'new':case 'thread':case 'pin':case 'rename':case 'remove':case 'save':case 'accept':case 'reject':case 'trial':case 'send':assistantAction(el.dataset.act,el.dataset.id);break
 case 'menu':if(innerWidth<=900)root.classList.toggle('opened');else{collapsed=!collapsed;localStorage.mmCollapse=collapsed?'1':'0';root.classList.toggle('collapsed',collapsed)}break
 case 'alerts':location.hash='alerts';break
 case 'theme':theme=theme==='dark'?'light':'dark';localStorage.mmTheme=theme;document.documentElement.dataset.theme=theme;render();break
 case 'close':dialog.close();break
 case 'custom':custom();break
 case 'prev':case 'next':index+=el.dataset.act==='next'?1:-1;$('#grid').innerHTML=grid();break
 case 'csv':{
 const url=URL.createObjectURL(new Blob([csv(filtered(),cols.filter(c=>visible.includes(c[0])))],{type:'text/csv;charset=utf-8'}))
 const link=document.createElement('a');link.href=url;link.download='MIRA-'+a+'-'+b+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);break}
 case 'run':run();break
 case 'reset':run(true);break
 case 'reload':location.reload();break
 case 'leave':sessionStorage.removeItem('mmKey');sessionStorage.removeItem('mmTarget');location.reload();break
 case 'prompt':draft=el.textContent;$('#draft').value=draft;$('#draft').focus();break
 }
})
document.addEventListener('pointermove',e=>{
 const node=e.target.closest('[data-graph]')
 if(!node)return
 const {series,keys}=graphs[+node.dataset.graph],box=node.getBoundingClientRect()
 const pos=Math.max(0,Math.min(1,((e.clientX-box.left)/box.width*690-72)/598))
 const i=Math.round(pos*(series.length-1)),p=series[i],left=(72+(series.length===1?.5:i/(series.length-1))*598)/690*box.width
 node.querySelector('.marker').style.left=left+'px'
 const out=node.querySelector('output');out.style.left=Math.min(Math.max(0,left-80),box.width-181)+'px'
 out.innerHTML='<strong>'+date(p.day)+'</strong>'+keys.map((k,j)=>'<div>'+dot(j)+metrics[k][0]+'<b>'+fmt(k,p[k])+'</b></div>').join('')
})
function tooltip(e){
 const t=e.target.closest('[data-tip]'),el=$('#tip')
 if(!t){el.style.display='none';return}
 const r=t.getBoundingClientRect();el.textContent=t.dataset.tip;el.style.cssText='display:block;left:'+Math.max(4,Math.min(innerWidth-262,r.left))+'px;top:'+Math.min(innerHeight-96,r.bottom+6)+'px'
}
document.addEventListener('pointerover',tooltip);document.addEventListener('focusin',tooltip)
document.addEventListener('scroll',()=>$('#tip').style.display='none',true)
window.addEventListener('hashchange',route)
enter(start)
