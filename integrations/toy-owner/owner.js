'use strict'
;(()=>{
 const apiRoot='https://example.org/gallery/demo/api/toy/'
 const get=id=>document.getElementById(id)
 const dash=get('desk'),body=get('dashboard'),msg=get('adminStatus')
 const make=(tag,t)=>{const x=document.createElement(tag);x.textContent=t;return x}
 get('request').onclick=async()=>{
  const b=get('request'),note=get('status')
  if(b.disabled||get('receipt').hidden)return
  b.disabled=true
  try{
   const sdk=window.toy,{token:proof}=await sdk.getIdentityToken(),rel=await sdk.getAuthorRelation()
   if(rel?.status!=='ok'||rel.data?.isFollowing!==true)throw Error()
   const card=(await sdk.getCloudStorage(['galleryCard'])).galleryCard
   if(!/^TY-[A-F0-9]{16}$/.test(card)||!get('card').textContent.endsWith(card))throw Error()
   const r=await fetch(apiRoot+'register',{method:'POST',mode:'cors',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},body:JSON.stringify({card,proof}),signal:AbortSignal.timeout(12000)})
   if(!r.ok||!(await r.json()).ok)throw Error()
   note.textContent='提交完成。请在 B 站私信作者完整登记卡，已发过的无需重复。'
  }catch{note.textContent='未能确认提交。请检查登录和关注状态，也可直接私信作者登记卡。'}
  finally{b.disabled=false}
 }
 let token='',expiry=0,section='pending',timer,seq=0,cancelPrompt
 function confirmAction(text){
  if(cancelPrompt)cancelPrompt()
  const box=make('section','')
  return new Promise(resolve=>{
   const done=ok=>{box.remove();cancelPrompt=null;resolve(ok)}
   cancelPrompt=()=>done(false)
   const choices=make('div','');choices.className='acts'
   choices.append(button('取消',()=>done(false)),button('确认操作',()=>done(true)))
   box.append(make('p',text),choices)
   body.prepend(box);box.scrollIntoView({block:'center'})
  })
 }
 function reset(){
  if(cancelPrompt)cancelPrompt()
  token='';expiry=0;seq++;clearTimeout(timer);body.replaceChildren();msg.textContent='';get('pair').hidden=false
 }
 async function call(op,value={}){
  if(!token)throw Error('请先配对')
  const r=await fetch(apiRoot+op,{method:'POST',mode:'cors',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(value),signal:AbortSignal.timeout(12000)})
  const d=await r.json()
  if(r.status===401)reset()
  if(!r.ok)throw Error(d.error||'请求失败')
  return d
 }
 function button(t,fn){
  const b=make('button',t)
  b.onclick=async()=>{
   b.disabled=true
   try{await fn()}catch(e){msg.textContent=e.name==='TypeError'?'服务暂不可用，请检查平台授权或网络。':e.message}
   finally{b.disabled=false}
  }
  return b
 }
 function countdown(ms){clearTimeout(timer);timer=setTimeout(()=>{reset();msg.textContent='会话已过期，请重新配对。'},Math.max(0,ms))}
 const clock=t=>new Date(t).toLocaleTimeString('zh-CN',{hour12:false})
 function field(t,len){
  const i=document.createElement('input');i.placeholder=t;i.maxLength=len;i.autocomplete='off';i.setAttribute('aria-label',t);return i
 }
 async function render(){
  if(cancelPrompt)cancelPrompt()
  const generation=seq
  const d=await call('list');if(generation!==seq)return
  expiry=d.expires;countdown(expiry-Date.now());msg.textContent='配对有效至 '+clock(expiry)
  body.replaceChildren()
  const nav=make('div','');nav.className='acts'
  for(const [k,n] of [['pending','待审核'],['selected','已采纳'],['users','登记与邀请']]){
   const b=button(n,()=>{section=k;return render()})
   b.setAttribute('aria-pressed',String(section===k));nav.append(b)
  }
  body.append(nav)
  if(section==='users'){
   body.append(make('h3','待核验登记卡 · '+d.requests.length),make('p','仅显示主动提交的登记号后八位，7 天后移除。请在私信中核实完整卡号和账号。'))
   for(const r of d.requests)body.append(make('p','…'+r.suffix+' · '+new Date(r.created).toLocaleString()),button('移出列表',async()=>{await call('dismiss',r);await render()}))
   const id=field('B 站 UID',19),ticket=field('收到的 Toy 登记号（普通邀请可留空）',19),answer=make('div','')
   id.inputMode='numeric'
   body.append(make('p','核对私信发送人的 UID。Toy 用户还需核实关注关系。'),id,ticket,button('生成一次性邀请',async()=>{
    const uid=id.value.trim(),card=ticket.value.trim().toUpperCase()
    if(!/^[1-9]\d{0,18}$/.test(uid)||card&&!/^TY-[A-F0-9]{16}$/.test(card))throw Error('请核对 UID 和登记号。')
    if(!await confirmAction('确认已核实 UID '+uid+'？生成新邀请将取代原有邀请。'))return
    const x=await call('invite',{uid,card})
    if(generation!==seq)return
    answer.replaceChildren(make('p','请私信给 UID '+x.uid+' 本人，限 24 小时内兑换。'),make('code',x.code),button('复制邀请码',()=>navigator.clipboard.writeText(x.code)),button('撤销邀请',async()=>{await call('revoke',{uid:x.uid});await render()}))
   }),answer)
   body.append(make('h3','待领取的邀请'))
   for(const i of d.invites)body.append(make('p','UID '+i.uid+' · '+new Date(i.expiry).toLocaleString()+' 到期'),button('撤销',async()=>{await call('revoke',{uid:i.uid});await render()}))
   body.append(make('h3','已登记 '+d.users.length+' 人'))
   for(const u of d.users)body.append(make('p','UID '+u.uid+' · '+u.via+(u.blocked?' · 已停用':'')))
  }else{
   const rows=d.rows.filter(r=>r.status===section)
   if(!rows.length)body.append(make('p','暂时没有记录。'))
   for(const r of rows){
    const item=make('article',''),idea=r.kind==='idea'
    item.append(make('strong',r.title+' · '+(idea?'画面构想':r.stars+' 星')),make('p',r.body||'仅评分'),make('p',({pass:'AI 建议通过',review:'AI 建议复核',block:'AI 建议拦截'})[r.verdict]||'等待 AI 初审'))
    if(r.reason)item.append(make('small',r.reason))
    if(section==='pending'){
     function change(t,status){return button(t,async()=>{
       if(await confirmAction('确认'+t+'？'+r.title+' · '+(r.body||'仅评分').slice(0,100))){await call('moderate',{id:r.id,was:'pending',status});await render()}
     })}
     const row=make('div','');row.className='acts'
     row.append(change(idea?'采纳构想':'展示评价',idea?'selected':'shown'),change('不采用','rejected'));item.append(row)
    }
    body.append(item)
   }
  }
  body.append(button('刷新列表',render),button('断开设备',async()=>{try{await call('end')}finally{reset()}}))
 }
 get('studio').onclick=()=>{dash.showModal()}
 get('dismiss').onclick=()=>dash.close()
 dash.onclose=()=>{if(token)call('end').catch(()=>{});reset()}
 get('pair').onclick=async()=>{
  reset()
  const generation=seq
  get('pair').disabled=true
  try{
   const sdk=window.toy
   const {token:proof}=await sdk.getIdentityToken()
   if(generation!==seq)return
   token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')
   const d=await call('start',{proof})
   if(generation!==seq)return
   get('pair').hidden=true
   countdown(180000)
   body.append(make('h3',d.code.match(/.{4}/g).join(' ')),make('p','3 分钟内，在已登录的作者后台「账号登记」中确认这台设备。仅供本人使用，不要把配对码发给其他人。'),button('我已确认，进入管理',async()=>{
    if((await call('ready')).ready)await render()
    else msg.textContent='尚未收到站主授权。'
   }))
  }catch{reset();msg.textContent='暂时无法配对。请检查当前 B 站登录、Toy 后端权限和网络。'}
  finally{get('pair').disabled=false}
 }
 window.addEventListener('pagehide',()=>{if(dash.open)dash.close();reset()})
})()
