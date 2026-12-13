import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {generate,sql} from '../scripts/catalog.mjs'
const {products,links,campaigns,categories}=generate()
test('Миграция совпадает с генератором',()=>assert.equal(readFileSync('supabase/migrations/20261213183135_catalog.sql','utf8').replaceAll('\r',''),sql()))
test('Воспроизводимость',()=>{
 assert.deepEqual(generate(),generate())
 assert.notDeepEqual(generate('b').products,products)
})
test('Уникальные товары и квоты',()=>{
 assert.equal(products.length,150)
 for(const i of [0,2])assert.equal(new Set(products.map(r=>r[i])).size,150)
 assert.deepEqual(categories.map(([id])=>products.filter(r=>r[1]===id).length),[32,30,28,20,12,10,10,8])
})
test('Цены, размеры и запас',()=>{
 for(const r of products){
 assert.match(r[0],/^MC-[A-Z]{2}-\d{3}$/)
 assert.ok(r.slice(4).every(n=>Number.isFinite(n)&&n>0))
 assert.ok(r[4]>r[5]&&r[13]>=r[10]*r[12])
 }
})
test('Кампании охватывают все SKU ровно один раз',()=>{
 assert.equal(campaigns.length,30)
 for(const [id] of campaigns)assert.equal(links.filter(l=>l[0]===id).length,5)
 assert.deepEqual(links.map(l=>l[1]).sort(),products.map(r=>r[0]).sort())
})
