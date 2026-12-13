import {writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
// Категория, код, ориентир ₽, заказанные единицы, доля суммы с праздничным маркером, масса, размеры, темы, варианты
const groups = [
['Картины по номерам','PN',539,167185,.0107,480,[42,32,4],'Сирень у окна|Трамвай на закате|Синие крыши|Берег маяка|Тёплый апрель|Пионы в меди|Огни на реке|Лунная бухта','30×40 см|40×50 см|50×60 см|60×80 см'],
['Наборы для опытов','EX',492,201379,.448,350,[22,16,7],'Свет и тень|Мосты из бумаги|Секреты магнита|Радуга в воде|Танец звука|Солнечные часы|Мир оптики|Сила воздуха|Лабиринт зеркал|Погода дома','3 опыта|5 опытов|8 опытов'],
['Алмазные мозаики','DM',545,103387,.0202,410,[35,8,7],'Мятный лес|Тихий залив|Лиса в снегу|Кит среди звёзд|Маки на рассвете|Золотые карпы|Ночной экспресс','20×30 см|30×40 см|40×50 см|50×60 см'],
['Наборы для изготовления игрушек','TY',331,120813,.6715,180,[18,12,5],'Лис Тофи|Кролик Кекс|Гном Лён|Совёнок Иви|Щенок Чип|Пингвин Лёд|Ёж Финик|Кот Пломбир|Медведь Ян|Белка Нюша','фетр|плюш'],
['Скрапбукинг и аппликации','SC',139,130655,.3055,75,[21,15,1],'Морской дневник|Садовые письма|Чайная коллекция|Снежные марки','6 листов|10 листов|14 листов'],
['Ротанг для плетения','RT',1328,11669,0,1000,[30,30,12],'Песок|Дымчатый дуб|Белая глина|Тёмный мёд|Олива','лента 7 мм|лента 9 мм'],
['Наборы для рисования','DR',462,30779,.0929,250,[24,14,4],'Цвет моря|Летний луг|Ночной город|Горный воздух|Пыльная роза','акварель|гуашь'],
['Наборы для декорирования','DC',1124,10389,.7853,600,[28,20,9],'Ледяные звёзды|Домик в елях|Ягодный венок|Северные птицы','на 4 украшения|на 8 украшений']]
const labels=['Картина по номерам','Опыты','Алмазная мозаика','Сшей игрушку','Аппликации','Ротанг','Краски','Декор']
export function generate(seed='mira-01'){
 const categories=[],products=[],links=[]
 groups.forEach(([category,code,avg,units,holiday,weight,dims,themes,variants],i)=>{
  categories.push([i+1,category,avg,holiday])
  const list=variants.split('|'), names=themes.split('|'), count=list.length*names.length
  for(let n=0;n<count;n++){
   const sku='MC-'+code+'-'+String(n+1).padStart(3,'0')
   const random=key=>createHash('sha256').update(seed+':'+sku+':'+key).digest().readUInt32LE()/2**32
   const v=n%list.length, title=labels[i]+' «'+names[Math.floor(n/list.length)]+'», '+list[v]
   const scale=.75+.5*v/(list.length-1)
   const price=Math.round(avg*scale*(.9+.2*random('price')))
   const demand=+(units*.071/31/count*(.45+1.1*random('demand'))).toFixed(3)
   const lead=4+Math.floor(random('lead')*10)
   products.push([sku,i+1,title,'MIRA Creative · '+category+' · '+list[v],price,Math.round(price*(.29+.21*random('cost'))),Math.round(weight*scale),...dims.map(d=>Math.max(1,Math.round(d*Math.sqrt(scale)))),demand,+(1+price*.012*random('bid')).toFixed(2),lead,Math.ceil(demand*(lead+4))])
   links.push([1+Math.floor((products.length-1)/5),sku])
  }
 })
 const campaigns=Array.from({length:30},(_,i)=>[i+1,'MIRA · группа '+(i+1),i%2?'Поиск':'Полка',1200+i*30])
 return {categories,products,links,campaigns}
}
const literal=x=>typeof x==='string'?"'"+x.replaceAll("'","''")+"'":String(x)
const insert=(table,rows)=>'insert into mira.'+table+' values\n'+rows.map(row=>'('+row.map(literal).join(',')+')').join(',\n')+'\non conflict do nothing;\n'
export function sql(){
 const {categories,products,links,campaigns}=generate()
 return insert('categories',categories)+insert('warehouses',['Центр','Север','Волга','Урал'].map((x,i)=>[i+1,x,60000]))+
 insert('advertising_campaigns',campaigns)+insert('products(sku,category_id,title,description,price,cost,grams,length_cm,width_cm,height_cm,demand,bid,lead_days,reorder_units)',products)+insert('campaign_products',links)
}
if(import.meta.main)writeFileSync(process.argv[2]||'catalog.sql',sql())
