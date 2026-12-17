'use strict'
const $=id=>document.getElementById(id),v=$('view')
const E=(tag,t='',cls='')=>{const el=document.createElement(tag);el.textContent=t;el.className=cls;return el}
const group=(cls,...items)=>{const el=E('div','',cls);el.append(...items);return el}
const row=(...items)=>group('row',...items)
const buttons=(...items)=>group('buttons',...items)
const p=t=>E('p',t),time=t=>new Date(t).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
const act=(txt,fn,cls='')=>{const b=E('button',txt,cls);b.type='button';b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){toast(e.message)}finally{b.disabled=false}};return b}
const input=(hint,max)=>{const a=E('input');a.placeholder=hint;a.setAttribute('aria-label',hint);a.maxLength=max;return a}
const label=(text,i)=>{const a=E('label',text);a.append(i);return a}
const icons={
 pending:'M8 4h8M6 5H4v16h16V5h-2 M8 3h8v4H8z M8 14l3 3 5-6',
 selected:'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z M20 2v4 M18 4h4',
 works:'M3 4h18v16H3z M3 17l5-6 5 5 3-3 5 5 M16 8h.02',
 accounts:'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M19 8v6 M16 11h6',
 history:'M3 5v5h5 M3.5 10a9 9 0 1 1 1 7 M12 7v5l4 2',
 refresh:'M20 4v6h-6 M19.6 9A8 8 0 1 0 19 16',close:'M6 6l12 12M6 18L18 6'
}
function icon(name){
 const ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path')
 for(const [k,x] of Object.entries({width:22,height:22,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true}))s.setAttribute(k,x)
 path.setAttribute('d',icons[name]);s.append(path);return s
}
let data,tab='pending',filter='all',timer,objectURL,editing=false,loading=0
function toast(txt){$('notice').textContent=txt;$('notice').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('notice').hidden=true,4000)}
function ask(title,detail,action='确认',warn=false){
 const dialog=$('sheet')
 $('question').textContent=title;$('explain').textContent=detail;$('agree').textContent=action;$('agree').className=warn?'danger':'solid'
 return new Promise(resolve=>{
  dialog.onclose=()=>resolve(dialog.returnValue==='yes')
  $('cancel').onclick=()=>dialog.close('no')
  $('agree').onclick=()=>dialog.close('yes')
  dialog.returnValue='no';dialog.showModal();$('cancel').focus({preventScroll:true})
 })
}
async function api(route,d={},headers={}){
 const r=await fetch('api/owner/'+route,{method:'POST',headers:{'X-Gallery':'1','Content-Type':'application/json',...headers},body:d instanceof Blob?d:JSON.stringify(d)})
 if(r.status===401)throw Error('登录已过期，请重新打开作者后台。')
 const x=await r.json().catch(()=>({error:'请检查网络与文件大小。'}))
 if(!r.ok||x.error)throw Error(x.error||'请求失败')
 return x
}
async function copy(str){try{await navigator.clipboard.writeText(str);toast('已复制')}catch{toast('请长按文字复制。')}}
async function load(){const n=++loading,b=await api('inbox');if(loading===n){
 data=b
 data.byId=new Map(b.art.map(a=>[a.id,a]))
 data.queuedIdeas=new Set((b.generation?.items||[]).filter(j=>j.idea&&j.state!=='cancelled').map(j=>j.idea))
 render()
}}
async function leave(){return !editing||await ask('离开编辑？','尚未提交的内容会丢失。','放弃',true)}
async function go(t){if(!await leave())return;tab=t;filter='all';render();window.scrollTo(0,0)}
const states={pending:'待审核',selected:'已采纳',shown:'已展示',rejected:'未采用',done:'已交图'}
function profile(id){const a=E('a','UID '+id+' ↗');a.href='https://space.bilibili.com/'+id;a.target='_blank';a.rel='noopener noreferrer';return a}
const src=(a,small=false)=>(a.live===1?'images/':'private-images/')+a.id+(small?'-s':'')+'.webp'
function image(a,small=true){const im=E('img');im.loading='lazy';im.decoding='async';im.alt=a.title;im.src=src(a,small);return im}
function showArt(a){
 const zoom=$('zoom'),im=$('full')
 $('artTitle').textContent=a.title
 im.className='';im.alt='正在读取大图…';im.onclick=()=>im.classList.toggle('expanded')
 const actions=[]
 if(a.live===2)actions.push(displayButton(a,false))
 if(a.original??data.generation?.items.some(j=>j.images.includes(a.id))){
  const link=E('a','下载原图');link.href='originals/'+a.id+'.png';link.download=a.id+'.png';actions.push(link)
 }
 const decision=displayButton(a,a.live!==1)
 decision.disabled=a.live!==1
 im.onload=()=>{im.alt=a.title;decision.disabled=false}
 im.onerror=()=>{im.alt='读取失败，请关闭后刷新或重新登录。'}
 im.src=src(a);actions.push(decision)
 $('decide').replaceChildren(...actions);zoom.showModal()
}
function displayButton(a,live){
 const txt=a.live===1?'下架':live?(a.live===2?'通过并展示':'重新展示'):'不展示'
 return act(txt,async()=>{
  if(!await ask(txt+'《'+a.title+'》？',live?'请确认已人工检查画面。确认后所有持画廊链接的人都能看到这张图。':'将保存在作品管理的「未展示」中，后续可重新展示。',txt,!live))return
  try{await api('display',{id:a.id,live,was:a.live})}finally{if($('zoom').open)$('zoom').close()}
  await load();toast(live?'已在画廊展示':'已移至未展示')
 },live?'solid':'danger')
}
function grid(art){
 const box=group('gallery')
 for(const a of art){
  const card=E('article'),btn=act('',()=>showArt(a),'art')
  btn.setAttribute('aria-label','查看大图 '+a.title)
  btn.append(image(a),E('span',['未展示','展示中','待审核'][a.live],a.live===2?'draft':''))
  card.append(btn,E('h3',a.title),buttons(act(a.live===2?'看图审核':'查看大图',()=>showArt(a),a.live===2?'solid':'')))
  box.append(card)
 }
 v.append(box)
}
function post(r){
 const box=E('article'),isIdea=r.kind==='idea',a=data.byId.get(r.art)
 const heading=group('ref')
 if(a)heading.append(image(a))
 heading.append(group('',E('h3',r.title),E('small',(isIdea?'画面构想':'★ '+r.stars+' / 5')+' · '+time(r.created)+' · '+states[r.status])),profile(r.uid))
 box.append(heading,E('p',r.body||'仅评分','comment'))
 if(r.verdict||!data.manual&&r.status==='pending'){
  const note=E('div','','note '+(r.verdict||''));note.append(E('strong',({pass:'AI 建议通过',review:'AI 建议复核',block:'AI 建议拦截'})[r.verdict]||'等待 AI 初审，可直接人工处理'))
  if(r.reason)note.append(p(r.reason))
  if(r.prompt&&r.status!=='selected')note.append(p('画面描述　'+r.prompt))
  box.append(note)
 }
 const cmd=(title,status,cls='')=>act(title,async()=>{
  const info=({shown:'评价会匿名公开并计入评分。',selected:'构想仅进入待生成，不会自动启动 Colab。',rejected:'可从处理记录重新审核。',pending:'将移回待审核列表。'})[status]
  if(!await ask(title+'？',info+'\n\n'+(r.body||'仅评分').slice(0,110),title,status==='rejected'))return
  await api('moderate',{id:r.id,status,was:r.status});await load();toast('已'+title)
 },cls)
 const controls=buttons()
 if(r.status==='pending')controls.append(cmd('不采用','rejected','danger'),isIdea?cmd('采纳构想','selected','solid'):cmd('同意展示','shown','solid'))
 if(r.status==='selected'){
  const prompt=E('textarea');prompt.maxLength=480;prompt.rows=4;prompt.value=r.prompt||r.body
  box.append(label('给 Colab 的画面描述',prompt))
  controls.append(cmd('退回待审','pending'),act('加入队列',()=>composeJob(prompt.value,r.id)),act('上传成图',()=>upload(r),'solid'))
 }
 if(r.status==='shown')controls.append(cmd('撤下评价','rejected','danger'))
 if(r.status==='rejected')controls.append(cmd('重新审核','pending'))
 if(controls.childElementCount)box.append(controls)
 v.append(box)
}
function trustedDevices(){
 if(!data.trust)return
 const box=group('panel',E('h2','受信任的设备'),p('授权仅用于拾光后台。最长 365 天，连续 120 天未使用将失效。请仅在自己的设备上保留登录。'))
 box.id='trusted'
 const fmt=ms=>new Date(ms).toLocaleDateString('zh-CN')
 for(const d of data.trust.devices){
  const me=data.trust.me===d.id
  const label=d.label+(me?' · 本机':'')
  const details=group('',E('strong',label),E('small','上次使用 '+fmt(d.seen)+' · 到期 '+fmt(d.expiry)))
  const forget=act(me?'取消记住':'撤销',async()=>{
   if(!await ask('撤销「'+label+'」？','撤销后，此浏览器需要有效的站主登录才能进入后台。桌面图标仍会保留。','撤销授权',true))return
   await api('device/forget',{id:d.id})
   if(me){location.replace('./');return}
   await load();toast('已撤销设备授权。')
  },'danger')
  box.append(group('trustItem',row(details,forget)))
 }
 if(!data.trust.me){
  const name=input('例如 我的 iPad',30)
  name.autocomplete='off'
  const remember=act('记住当前浏览器',async()=>{
   const label=name.value.trim()
   if(!label)throw Error('请先填写设备名称。')
   if(!await ask('长期信任「'+label+'」？','能使用这个浏览器的人都能管理画廊。请确认这是本人的私人设备。','确认记住'))return
   await api('device/remember',{label});await load();toast('本浏览器已获得长期授权。')
  },'solid')
  box.append(label('本机设备名',name),buttons(remember))
 }
 v.append(box)
}
function accounts(){
 if(data.toyAccess?.configured){
  const code=input('本人 Toy 中的配对码',18),pair=group('panel',E('h2','Toy 作者设备配对'),p('只确认你自己在本作品中生成的码。不要使用访客发来的码。'),code)
  pair.append(buttons(act('断开所有配对',async()=>{await api('pair/revoke');await load();toast('已断开。')}),act('配对我的设备',async()=>{
   if(!await ask('确认这台设备属于你？','本设备将获得 30 分钟查看登记、审核及管理邀请的权限，上一台设备将退出。','确认配对'))return
   await api('pair/approve',{code:code.value});await load();toast('已授权，请回到 Toy 继续。')
  },'solid')))
  pair.append(p(data.toyAccess.expires?'有效至 '+time(data.toyAccess.expires):'没有已配对的设备。'))
  v.append(pair)
  const pending=group('panel',E('h2','待核验登记卡 · '+data.requests.length),p('仅显示主动提交的登记号后八位，保留 7 天。请核对私信中的完整卡号、UID 和关注关系。'))
  for(const r of data.requests)pending.append(row(E('code','…'+r.suffix),E('small',time(r.created)),act('移出列表',async()=>{await api('dismiss',r);await load()})))
  v.append(pending)
 }
 const id=input('输入数字 UID',19),card=input('TY- 开头，普通邀请可留空',19),result=E('section')
 id.inputMode='numeric';card.autocapitalize='characters';card.autocomplete='off'
 const revoke=uid=>act('撤销邀请',async()=>{if(await ask('撤销邀请？','UID '+uid+' 将无法用该邀请码完成登记。','撤销',true)){await api('revoke',{uid});await load()}})
 const create=act('添加并生成邀请',async()=>{
  const target=id.value.trim(),ticket=card.value.trim().toUpperCase()
  if(!/^[1-9]\d{0,18}$/.test(target))throw Error('请填写 B 站数字 UID。')
  if(ticket&&!/^TY-[A-F0-9]{16}$/.test(ticket))throw Error('请核对完整的 Toy 登记号。')
  if(!await ask('确认邀请 UID '+target+'？',(ticket?'请确认已核对私信本人和关注关系。':'本次为手动邀请。')+'新邀请将替换旧邀请，24 小时有效。','生成邀请'))return
  const r=await api('invite',{uid:target,card:ticket})
  const text='拾光画廊邀请　'+location.origin+location.pathname.replace(/manage$/,'')+'\nUID '+r.uid+'\n一次性邀请码 '+r.code+'\n请在 24 小时内用本人 UID 和邀请码完成登记。'
  result.replaceChildren(p('仅显示一次，请私信给 UID '+target+' 本人。'),E('code',r.code),buttons(revoke(target),act('复制邀请信息',()=>copy(text),'solid')))
  id.value='';card.value='';result.scrollIntoView({block:'nearest'})
 },'solid')
 const form=group('panel',E('h2','手动添加或 Toy 登记'),p('普通邀请只需 UID。收到登记卡后，请先核实发私信的人和关注关系。'),label('B 站 UID',id),label('Toy 登记号',card),buttons(create),result)
 v.append(form)
 if(data.invites.length){
  const waiting=group('panel',E('h2','待领取 · '+data.invites.length))
  data.invites.forEach(i=>waiting.append(row(profile(i.uid),E('small',time(i.expiry)+' 到期'),revoke(i.uid))))
  v.append(waiting)
 }
 const users=group('panel',E('h2','已登记账号 · '+data.users.length))
 data.users.forEach(u=>users.append(row(profile(u.uid),E('small',u.via+' · '+time(u.seen)),act(u.blocked?'恢复':'停用',async()=>{
  if(await ask(u.blocked?'恢复账号？':'停用账号？','UID '+u.uid+(u.blocked?' 可以重新验证。':' 的当前会话和邀请都会失效。'),u.blocked?'恢复':'停用',!u.blocked)){await api('block',{uid:u.uid,blocked:!u.blocked});await load()}
 }))))
 v.append(users)
 trustedDevices()
}
function upload(r=null){
 editing=true;v.replaceChildren();$('mode').hidden=true;$('title').textContent='上传成图';window.scrollTo(0,0)
 const title=input('给作品起个名字',50),file=E('input'),preview=E('img')
 file.type='file';file.accept='image/png,image/webp,image/jpeg';preview.id='preview';preview.hidden=true;preview.alt='已选成图'
 file.onchange=()=>{if(objectURL)URL.revokeObjectURL(objectURL);preview.hidden=!file.files.length;if(file.files.length){objectURL=URL.createObjectURL(file.files[0]);preview.src=objectURL}}
 const send=act('存入待审核',async()=>{
  const b=file.files[0];if(!b||!title.value.trim())throw Error('请选择图片并填写作品名称。')
  if(b.size>8*1024**2)throw Error('图片超过 8 MiB')
  await api('upload',b,{'Content-Type':'application/octet-stream','X-Title':encodeURIComponent(title.value.trim()),'X-Idea':r?.id||''})
  tab='pending';filter='draft';editing=false;await load();window.scrollTo(0,0);toast('已存入待审核，仅站主可见。')
 },'solid')
 const panel=group('panel',E('h2','保存后仅你可见'),p('请人工检查图片，再决定是否展示。支持 PNG、JPEG 和 WebP，单张不超过 8 MiB、1800 万像素。'))
 if(r)panel.append(p('关联构想　'+r.body))
 panel.append(label('作品名称',title),label('选择图片',file),preview,buttons(act('返回',async()=>{if(await leave())render()}),send))
 v.append(panel)
}
function empty(title,detail,btn){
 const el=group('empty'),photos=data.art.filter(a=>a.live===1).slice(0,3)
 if(photos.length)el.append(group('sample',...photos.map(x=>image(x))))
 el.append(E('h2',title),p(detail))
 if(btn)el.append(btn)
 v.append(el)
}
async function reference(file){
 if(!file)return null
 if(file.size>8*1024**2||!/^image\/(jpeg|webp|png)$/.test(file.type))throw Error('请选择不超过 8 MiB 的 PNG、JPEG 或 WebP')
 const img=await createImageBitmap(file),scale=Math.min(1,1280/Math.max(img.width,img.height)),c=E('canvas')
 c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale)
 const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);img.close()
 return c.toDataURL('image/jpeg',0.9).split(',')[1]
}
function composeJob(initial='',idea=null,prior=null){
 editing=true;tab='selected';$('title').textContent='新建绘画';$('mode').hidden=true
 const box=group('panel compose'),name=input('留空时使用描述开头',42),prompt=E('textarea'),count=input('8',3),fmt=E('select')
 prompt.maxLength=5000;prompt.rows=6;prompt.value=initial;prompt.placeholder='写下主体、场景、构图、色彩与画风…'
 name.value=prior?.title||''
 count.type='number';count.min=1;count.max=400;count.inputMode='numeric';count.value=prior?.total||8
 for(const [id,txt] of Object.entries({square:'方形  1:1',wide:'宽屏  7:4',tall:'长图  4:7',land:'横幅  9:7',portrait:'竖幅  7:9'})){
  const o=E('option',txt);o.value=id;fmt.append(o)
 }
 fmt.value=prior?.fmt||'square'
 const file=input('导入文字',100),img=input('参考图',100)
 file.type=img.type='file';file.accept='.txt,.md,text/plain,text/markdown';img.accept='image/jpeg,image/png,image/webp'
 file.onchange=async()=>{
  const f=file.files[0];if(!f)return
  try{
   if(f.size>24000)throw Error()
   const t=(prompt.value+'\n'+await f.text()).trim()
   if(t.length>5000||t.includes('\0'))throw Error()
   prompt.value=t
  }catch{toast('请用纯文本，合计不超过 5000 字。')}
  file.value=''
 }
 const id=crypto.randomUUID().replaceAll('-','')
 const submit=act('加入生成队列',async()=>{
  const total=Number(count.value)
  if(!prompt.value.trim())return toast('请先填写画面描述')
  if(!Number.isInteger(total)||total<1||total>400)return toast('请检查张数，画廊容量为 400 张')
  const ref=await reference(img.files[0])
  if(!await ask('生成 '+total+' 张？','将描述'+(ref?'和参考图':'')+'交给你的 Colab，消耗现有计算单元。成图仅存入待审核。','确定加入'))return
  await api('generation/create',{id,title:name.value.trim(),prompt:prompt.value,idea,fmt:fmt.value,total,ref})
  editing=false;await load();toast('已入队，成图后可在待审核查看。')
 },'solid')
 box.append(label('名称 · 选填',name),label('画面描述',prompt),label('追加文字文件 · TXT 或 Markdown',file),label('参考图 · 选填，用于引导构图',img),group('parameters',label('画幅',fmt),label('张数',count)),p('每张使用不同种子。参考图会按所选画幅居中裁切。'),buttons(act('取消',async()=>{if(await leave())render()}),submit))
 v.replaceChildren(box);window.scrollTo(0,0)
}
function showQueue(rows){
 const g=data.generation||{items:[]},states={queued:'排队中',running:'绘画中',paused:'已暂停',failed:'需处理',done:'已完成',cancelled:'已取消'}
 const panel=group('panel queue')
 panel.append(E('h2','Colab 绘画'),p('服务器按需申请 L4，默认每批 8 张。队列完成即释放，成图只送到待审核。'),act('＋ 新建绘画',()=>composeJob(),'solid'))
 if(g.notice)panel.append(p(g.notice))
 panel.append(E('small',g.synced?'调度同步于 '+time(g.synced)+(Date.now()-g.synced>300000?' · 请检查服务器调度状态':''):'等待调度服务连接'))
 v.append(panel)
 const history=E('details');history.append(E('summary','最近的批次'))
 for(const j of g.items){
  const item=E('article','','job'),bar=E('progress'),ctl=buttons()
  bar.max=j.total;bar.value=j.done;bar.setAttribute('aria-label','已完成 '+j.done+' 张')
  item.append(group('top',E('h3',j.title),E('strong',states[j.state]+' · '+j.done+' / '+j.total)),bar,E('small',time(j.created)+(j.ref?' · 有参考图':'')))
  const detail=E('details');detail.append(E('summary','查看画面描述'),p(j.prompt))
  item.append(detail)
  if(j.issue)item.append(p(j.issue))
  const action=(cmd,txt)=>act(txt,async()=>{
   if(cmd==='cancel'&&!await ask('取消剩余图片？','已完成的成图仍会保留。','取消剩余',true))return
   await api('generation/'+cmd,{id:j.id});await load()
  },cmd==='cancel'?'danger':'')
  const closed=['done','cancelled'].includes(j.state)
  if(closed)ctl.append(act('复用描述',()=>composeJob(j.prompt,null,j)))
  else ctl.append(action('cancel','取消剩余'),['paused','failed'].includes(j.state)?action('resume','继续生成'):action('pause','暂停'))
  if(j.images.length)ctl.append(act('查看成图',()=>{
   $('title').textContent=j.title;v.replaceChildren(buttons(act('返回队列',render)))
   grid(j.images.map(id=>data.byId.get(id)).filter(Boolean).reverse())
  },'solid'))
  item.append(ctl);(closed?history:v).append(item)
 }
 const unqueued=rows.filter(r=>!data.queuedIdeas.has(r.id))
 if(unqueued.length){v.append(E('h2','采纳的构想'),p('检查描述后手动加入队列。'));unqueued.forEach(post)}
 if(history.childElementCount>1)v.append(history)
}

function render(){
 if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null}
 editing=false
 $('myDevice').hidden=!data.trust
 $('myDevice').textContent=data.trust?.me?'本机已授权':'设备'
 const tabs={pending:'待审核',selected:'待生成',works:'作品管理',accounts:'账号登记',history:'处理记录'}
 const drafts=data.art.filter(x=>x.live===2),submissions=data.rows.filter(r=>r.status==='pending')
 const counts={pending:drafts.length+submissions.length,selected:(data.generation?.items||[]).filter(j=>!['cancelled','done'].includes(j.state)).length+data.rows.filter(r=>r.status==='selected'&&!data.queuedIdeas.has(r.id)).length,works:data.art.length,accounts:data.requests.length}
 $('title').textContent=tabs[tab]
 if(['pending','selected','works'].includes(tab))$('title').append(E('small',String(counts[tab])))
 const mode=$('mode');mode.hidden=tab!=='pending'
 const online=Date.now()-data.heartbeat<7*60000
 mode.textContent=data.manual?'纯人工审核':online?'AI 辅助初审':'AI 暂离线'
 mode.setAttribute('aria-label','切换审核方式，当前'+mode.textContent)
 mode.className=!online||data.manual?'quiet':''
 const nav=$('nav');nav.replaceChildren();v.replaceChildren()
 for(const [key,text] of Object.entries(tabs)){
  const b=act('',()=>go(key));b.append(icon(key),E('span',text))
  if(tab===key)b.setAttribute('aria-current','page')
  if(key!=='works'&&counts[key])b.append(E('b',counts[key]>99?'99+':String(counts[key])))
  nav.append(b)
 }
 if(tab==='accounts')return accounts()
 if(tab==='pending'||tab==='works'){
  const opts=tab==='pending'?{all:'全部',draft:'成图',review:'评价',idea:'构想'}:{all:'全部',1:'展示中',2:'待审',0:'未展示'}
  const bar=group('controls')
  for(const key of (tab==='works'?['all','1','2','0']:Object.keys(opts))){
   const btn=act(opts[key],()=>{filter=key;render()})
   btn.setAttribute('aria-pressed',String(key===filter));bar.append(btn)
  }
  if(tab==='works'||counts.pending||filter!=='all')bar.append(act('＋ 上传',()=>upload(),'solid'))
  v.append(bar)
 }
 if(tab==='works'){
  const items=data.art.filter(a=>filter==='all'||String(a.live)===filter)
  return items.length?grid(items):empty('这里还没有作品','切换筛选条件，或上传一张新图。')
 }
 if(tab==='pending'){
  const art=['all','draft'].includes(filter)?drafts:[],rows=submissions.filter(r=>filter==='all'||r.kind===filter)
  if(!art.length&&!rows.length)return empty(filter==='all'?'没有待审内容':'这个分类已处理完','新成图先由你审核，评价和构想也要经你确认。',filter==='all'?act('＋ 上传成图',()=>upload(),'solid'):null)
  if(art.length){v.append(p('仅你可见。轻点图片查看全图，确认后才会展示。'));grid(art)}
  if(art.length&&rows.length)v.append(p('待审投稿'))
  return rows.forEach(post)
 }
 const rows=data.rows.filter(r=>tab==='history'?!['pending','selected'].includes(r.status):r.status===tab)
 if(tab==='selected')return showQueue(rows)
 if(!rows.length)return empty(tab==='history'?'还没有处理记录':'还没有待生成的构想',tab==='history'?'已处理的评价和构想会保存在这里。':'在待审核里采纳构想后，即可复制画面描述。')

 rows.forEach(post)
}
$('mode').onclick=async()=>{
 const manual=!data.manual
 if(!await ask(manual?'切换到纯人工审核？':'启用 AI 文字初审？',manual?'停止向 Mac 分发新的待审文字，已处理的建议保留。所有投稿由你决定。':'待审文字将交给你的 Mac 提供建议。图片仍靠你人工检查，所有展示都要你确认。',manual?'纯人工审核':'启用辅助'))return
 try{await api('mode',{manual});await load();toast(manual?'已切换到纯人工审核':'已开启 AI 文字初审')}catch(e){toast(e.message)}
}
const deviceBtn=act('设备',async()=>{if(!await leave())return;tab='accounts';filter='all';render();$('trusted')?.scrollIntoView({block:'center'})})
deviceBtn.id='myDevice';deviceBtn.hidden=true;$('refresh').before(deviceBtn)
$('close').append(icon('close'));$('close').onclick=()=>$('zoom').close()
$('zoom').onclose=()=>$('full').removeAttribute('src')
$('refresh').append(icon('refresh'));$('refresh').onclick=async()=>{if(await leave())await load().then(()=>toast('已刷新')).catch(e=>toast(e.message))}
load().catch(e=>v.textContent=e.message)
