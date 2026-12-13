import test from 'node:test'
import assert from 'node:assert/strict'
import {aggregate,summary,shift,span,csv,normalize,columns} from '../apps/web/src/model.js'
const row={sku:'A',orderValue:100,gross:100,refunds:10,revenue:90,cogs:35,ads:9,contribution:26,orders:1,capital:500,stock:5}
const days=normalize([1,2].map(n=>({day:'2026-12-0'+n,profit:20,overhead:6,rows:[columns.map(k=>row[k]??0)]})))
test('Расчёт в копейках, остаток на конец и границы периода',()=>{
 const v=aggregate(days)
 assert.equal(v.profit,40);assert.equal(v.revenue,180);assert.equal(v.avg,100)
 assert.equal(v.adShare,.1);assert.equal(v.capital,500);assert.equal(v.stock,5)
 assert.equal(v.cpa,null);assert.equal(aggregate(days,'A').profit,null)
 assert.equal(span('2026-11-14','2026-12-13'),30)
 assert.equal(shift('2026-12-01',-1),'2026-11-30')
 const s=summary({days,catalog:[{sku:'A'}]},'2026-12-02','2026-12-02')
 assert.equal(s.prev.revenue,90);assert.equal(s.items[0].contribution,26)
})
test('CSV экранирует кавычки и формулы',()=>{
 const file=csv([{title:'=X"Y',margin:.21}],[['title','Товар'],['margin','Маржа']])
 assert.ok(file.includes("'=X"+'""Y'));assert.ok(file.includes('21'))
})
