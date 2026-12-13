import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const snapshot=JSON.parse(readFileSync(new URL('./fixtures/scenarios.json',import.meta.url)))
const cases=Object.fromEntries(snapshot.results.map(r=>[r.code,r]))
const base=cases.normal
const number=(code,key)=>Number(cases[code][key])

test('Снимок демонстрационного сравнения содержит контроль и 12 сценариев',()=>{
 assert.equal(snapshot.synthetic,true)
 assert.equal(Object.keys(cases).length,13)
 assert.equal(snapshot.results.length,13)
 for(const row of snapshot.results){
  for(const key of ['orders','revenue','profit','spend','refunds','missed','capital']){
   assert.match(String(row[key]),/^-?\d+(\.\d{1,2})?$/)
  }
  assert.ok(+row.capital>=0 && +row.spend>=0 && +row.missed>=0)
 }
})
test('Контрольный снимок отражает направленность изменений, включая лаг возвратов',()=>{
 for(const code of ['cost','freight','excess']){
  assert.equal(number(code,'orders'),+base.orders)
  assert.equal(number(code,'revenue'),+base.revenue)
  assert.ok(number(code,'profit')<+base.profit)
 }
 assert.ok(number('excess','capital')>+base.capital)
 assert.ok(number('ad_crisis','spend')>+base.spend)
 assert.ok(number('returns','refunds')>+base.refunds)
 assert.ok(number('shortage','missed')>+base.missed)
 assert.ok(number('surge','orders')>+base.orders)
 assert.ok(number('conversion','orders')<+base.orders)
 assert.ok(number('slump','orders')<+base.orders)
 assert.ok(number('war','orders')>+base.orders && number('war','profit')<+base.profit)
})
