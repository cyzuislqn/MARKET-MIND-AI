import {chromium} from 'playwright'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const browser=await chromium.launch()
try{
 const page=await browser.newPage()
 const errors=[]
 page.on('pageerror',e=>errors.push(e.name))
 mkdirSync('dist/screens',{recursive:true})
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:900})
  await page.goto('http://127.0.0.1:4173/#ai')
  for(const hash of ['ai','home','catalog','sim','finance','ideas','logs']){
   await page.evaluate(h=>location.hash=h,hash)
   await page.locator('#login').waitFor({timeout:4000})
   assert.equal(await page.locator('main,aside,table,#draft').count(),0)
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  }
  await page.screenshot({path:'dist/screens/login-'+width+'.png'})
 }
 for(const type of ['invite','recovery']){
  await page.goto('about:blank')
  await page.goto('http://127.0.0.1:4173/#type='+type+'&access_token=invalid&refresh_token=invalid')
  await page.locator('input[name=repeat]').waitFor({timeout:4000})
  assert.equal(new URL(page.url()).hash,'')
  assert.equal(await page.locator('main,table').count(),0)
  assert.equal(await page.evaluate(()=>localStorage.getItem('mmSession')),null)
 }
 assert.deepEqual(errors,[])
 // External hosting is updated independently. Record version drift separately.
 for(const url of ['https://market-mind-ai.pages.dev/','https://cyzuislqn.github.io/MARKET-MIND-AI/']){
  const live=await browser.newPage()
  const origin=new URL(url).hostname
  try{
   const response=await live.goto(url+'#ai',{timeout:15000})
   await live.locator('#login,main,.loading h2').first().waitFor({timeout:8000})
   const login=await live.locator('#login').isVisible()
   const privateUI=await live.locator('main,aside,table,#draft').count()
   const access=await live.request.get(url+'src/access.js',{timeout:9000})
   const recovery=access.ok()&&(await access.text()).includes('Задайте пароль')
   console.log('HOST_CHECK',origin,response.status(),{login,privateUI,recovery})
   if(origin==='market-mind-ai.pages.dev' && login && recovery){
    await live.goto('about:blank')
    await live.goto(url+'#type=invite&access_token=invalid',{timeout:15000})
    await live.locator('#login input[name=repeat]').waitFor({timeout:8000})
    console.log('INVITE_CHECK',origin,new URL(live.url()).hash==='')
   }
  }catch(err){console.log('HOST_CHECK',origin,'inconclusive',err.name)}
  finally{await live.close()}
 }
 console.log('Private routes display login only at both sizes')
}finally{await browser.close()}
