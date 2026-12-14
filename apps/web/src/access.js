const endpoint='https://wrdvynxqeixkksalhfnm.supabase.co/functions/v1/mira-api'
const error=status=>Object.assign(Error(({400:'Проверьте параметры.',401:'Войдите снова.',403:'Нет доступа.',409:'Запрос уже выполняется или нарушен порядок дней.',410:'Копия или диалог недоступны.',429:'Лимит запросов исчерпан. Повторите позже.',502:'Модель не вернула проверяемый ответ.'})[status]||'Сервис временно недоступен.'),{status})
const read=()=>JSON.parse(localStorage.mmSession||'null')
const post=(body,access,experiment)=>fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{}),...(experiment?{'x-experiment':experiment}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(body.op==='ask'?110000:48000)})
async function exchange(body){
 const r=await post(body)
 if(!r.ok)throw error(r.status)
 const auth=await r.json()
 if(body.op==='refresh'&&read()?.refresh!==body.refresh)return read()
 localStorage.mmSession=JSON.stringify(auth)
 return auth
}
function clear(){
 localStorage.removeItem('mmSession')
 for(const k of ['mmKey','mmScenario','mmTarget'])sessionStorage.removeItem(k)
 document.querySelector('#root').replaceChildren()
 location.reload()
}
window.addEventListener('storage',e=>{if(e.key==='mmSession'&&!e.newValue)clear()})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
let renewal
async function valid(){
 const a=read()
 if(!a)throw error(401)
 if(a.expires*1000>Date.now()+45000)return a
 const rotate=()=>read()?.refresh===a.refresh?exchange({op:'refresh',refresh:a.refresh}):read()
 return renewal??=(navigator.locks?navigator.locks.request('mm-auth',rotate):rotate()).finally(()=>renewal=null)
}
export async function logout(){
 try{const a=await valid();await post({op:'logout'},a.access)}finally{clear()}
}
export async function request(op,extra={},onEvent,retry=true){
 try{
 const auth=await valid()
 const r=await post({op,...extra},auth.access,['create','main','trial'].includes(op)?null:sessionStorage.mmKey)
 if(!r.ok)throw error(r.status)
 if(!onEvent)return await r.json()
 let carry='',done=false
 const reader=r.body.pipeThrough(new TextDecoderStream()).getReader()
 while(true){
  const chunk=await reader.read()
  if(chunk.done)break
  const lines=(carry+chunk.value).split('\n');carry=lines.pop()
  for(const line of lines){if(!line)continue;const e=JSON.parse(line);if(e.error)throw error(e.error);onEvent(e);if(e.done)done=true}
 }
 if(!done)throw error(503)
 }catch(e){
 if([401,403].includes(e.status)){clear();throw e}
 if(retry&&['main','data','step','control'].includes(op)&&(!e.status||e.status>=500))return request(op,extra,onEvent,false)
 throw e.status?e:error(503)
 }
}
export function enter(start){
 const params=new URLSearchParams(location.hash.slice(1))
 const setup=['invite','recovery'].includes(params.get('type'))&&params.get('access_token')
 const invalid=params.has('error')||params.has('access_token')&&!setup
 if(setup||invalid)history.replaceState(null,'',location.pathname)
 if(!setup&&!invalid&&read())return start()
 const root=document.querySelector('#root')
 document.title='Вход · Market Mind AI'
 root.innerHTML=`<div class="gate"><section><div class="wordmark"><img src="src/mark.svg" alt=""> MARKET MIND AI</div>
 <div class="pitch"><span>АНАЛИТИКА МАРКЕТПЛЕЙСОВ</span><h1>От продаж<br>к прибыли<span>.</span></h1><p>Финансы, ассортимент и проверка решений<br>в одном рабочем пространстве.</p>
 <svg viewBox="0 0 540 150" aria-hidden="true"><defs><pattern id="dots" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#ffffff38"/></pattern></defs><rect width="540" height="150" fill="url(#dots)"/><g fill="none" stroke-width="3"><path stroke="#b09bff" d="M0 128 L68 88 110 102 172 59 213 72 286 34 347 55 388 33 434 42 503 9"/><path stroke="#48d6bf" d="M0 145 L68 126 110 137 172 94 213 104 286 82 347 111 388 91 434 99 503 63"/></g></svg></div>
 <small>Личное рабочее пространство</small></section>
 <div><form id="login"><span class="over">ДОСТУП ВЛАДЕЛЬЦА</span><h1>Вход в систему</h1><p>Используйте почту и пароль владельца.</p>
 <label>Электронная почта<input type="email" name="email" required autocomplete="username" placeholder="name@example.com"></label>
 <label>Пароль<input type="password" maxlength="256" name="password" required autocomplete="current-password" placeholder="Введите пароль"></label>
 <button class="primary">Войти</button><p role="alert"></p><small>Публичная регистрация закрыта</small></form></div></div>`
 const form=document.querySelector('#login')
 if(invalid)form.querySelector('[role=alert]').textContent='Ссылка недействительна или истекла. Запросите новое письмо в Supabase.'
 if(setup){
  form.innerHTML='<span class="over">ДОСТУП ВЛАДЕЛЬЦА</span><h1>Задайте пароль</h1><p>Используйте не менее 12 символов.</p><label>Новый пароль<input name="password" type="password" required minlength="12" maxlength="128" autocomplete="new-password"></label><label>Повторите пароль<input name="repeat" type="password" required autocomplete="new-password"></label><button class="primary">Сохранить пароль</button><p role="alert"></p>'
  form.onsubmit=async e=>{
   e.preventDefault();e.stopPropagation()
   const msg=form.querySelector('[role=alert]'),b=form.querySelector('button')
   if(form.password.value!==form.repeat.value){msg.textContent='Пароли не совпадают.';return}
   b.disabled=true
   try{
    const response=await post({op:'password',password:form.password.value},setup)
    if(!response.ok)throw error(response.status)
    form.reset()
    localStorage.removeItem('mmSession')
    form.innerHTML='<h1>Пароль сохранён</h1><p>Войдите с новым паролем.</p><button type="button" class="primary">Ко входу</button>'
    form.querySelector('button').onclick=()=>clear()
   }catch(err){
    form.reset();b.disabled=false
    msg.textContent=err.status===400?'Выберите другой пароль.':'Не удалось сохранить пароль. Проверьте сеть и срок действия ссылки.'
   }
  }
  return
 }
 form.onsubmit=async e=>{
 e.preventDefault();e.stopPropagation()
 const button=form.querySelector('button');button.disabled=true;button.textContent='Проверяем доступ…'
 try{await exchange({op:'login',...Object.fromEntries(new FormData(form))});form.reset();location.reload()}
 catch(err){form.password.value='';form.querySelector('[role=alert]').textContent=err.status===429?'Слишком много попыток. Попробуйте позже.':'Войти не удалось. Проверьте данные и доступ к сети.';button.disabled=false;button.textContent='Войти'}
 }
}
