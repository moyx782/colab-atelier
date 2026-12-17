'use strict'
const $=id=>document.getElementById(id),el=(tag,t,cls)=>{const a=document.createElement(tag);if(t!==undefined)a.textContent=t;if(cls)a.className=cls;return a}
let state={art:[],mine:[]},cur=0,selected,mode='review',stars=0,alertTimer,returnToForm=false,openId=0
const drafts=new Map(),art=()=>state.art[cur],img=(p,s=false)=>'images/'+p.id+(s?'-s':'')+'.webp'
function toast(t){
 const n=$('notice');clearTimeout(alertTimer);(Array.from(document.querySelectorAll('dialog[open]')).at(-1)||document.body).appendChild(n)
 n.textContent=t;n.hidden=false;alertTimer=setTimeout(()=>n.hidden=true,5000)
}
async function api(name,d){
 const r=await fetch('api/'+name,d?{method:'POST',headers:{'Content-Type':'application/json','X-Gallery':'1'},body:JSON.stringify(d)}:{cache:'no-store'})
 let x;try{x=await r.json()}catch{throw Error(r.status===429?'操作过于频繁，请稍后再试':'服务暂时不可用')}
 if(!r.ok)throw Error(x.error||'请求失败');return x
}
const click=(id,fn)=>$(id).onclick=async e=>{const b=e.currentTarget;b.disabled=true;try{await fn()}catch(err){toast(err.message)}finally{b.disabled=false}}
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close())
function hero(n){
 if(!state.art.length){$('hero').hidden=true;return}
 cur=(n+state.art.length)%state.art.length
 $('hero').hidden=false;$('featured').src=img(art());$('featured').alt=$('title').textContent=art().title
 $('index').textContent='FEATURED   /   '+String(cur+1).padStart(2,'0')+'  —  '+String(state.art.length).padStart(2,'0')
}
const stat=p=>p.votes?'★ '+p.score.toFixed(1)+'  ·  '+p.votes+' 人评分':'等你来评分'
function draw(){
 const list=$('list');list.replaceChildren();$('total').textContent=state.art.length;$('account').textContent=state.linked?'我的参与':'参与登记'
 const a=state.art.slice()
 if($('sort').value==='stars')a.sort((x,y)=>y.score-x.score)
 if($('sort').value==='popular')a.sort((x,y)=>y.votes-x.votes)
 for(const p of a){
  const b=el('button',undefined,'tile'),im=el('img'),caption=el('div',undefined,'caption')
  im.loading='lazy';im.decoding='async';im.src=img(p,true);im.alt=p.title;caption.append(el('strong',p.title),el('span',stat(p)))
  b.append(im,caption);b.onclick=()=>view(p);list.append(b)
 }
 if(!a.length)list.textContent='暂时没有展出的作品。'
}
async function load(){state=await api('state');draw();hero(cur)}
function store(){if(selected)drafts.set(selected.id+mode,{body:$('body').value,stars})}
function showStars(){Array.from($('stars').children).forEach((b,i)=>{b.classList.toggle('lit',i<stars);b.setAttribute('aria-pressed',String(stars===i+1))})}
for(let n=1;n<=5;n++){const b=el('button','★');b.type='button';b.setAttribute('aria-label',n+' 星');b.onclick=()=>{stars=n;showStars()};$('stars').append(b)}
function setMode(m){
 mode=m
 const r=m==='review',prev=drafts.get(selected.id+m)
 stars=prev?.stars||0;showStars();$('body').value=prev?.body||''
 $('stars').hidden=!r;$('reviewTab').classList.toggle('chosen',r);$('ideaTab').classList.toggle('chosen',!r)
 $('label').textContent=r?'想说的话（可选）':'你希望下一张画里有什么？'
 $('body').placeholder=r?'光线、色彩、构图，哪一点打动了你？':'试试写场景、人物、时间和光影。至少 6 个字。'
 const done=r&&state.mine.some(i=>i.art===selected.id&&i.kind==='review'&&i.status!=='rejected')
 $('tips').textContent=done?'已收到本幅作品的评价。可在“我的参与”中查看进度。':r?'评价经 AI 初审和作者确认后匿名展示。每张画限评一次。':'仅供作者和本地 AI 审核。采纳后由作者决定是否生成和发布。请勿留下联系方式。'
 $('body').disabled=done;$('send').disabled=done;$('send').textContent=done?'已评价':state.linked?(r?'提交评价':'提交构想'):'先登记，再提交'
}
async function view(p,m='review'){
 store();selected=p;const token=++openId
 $('large').src=img(p);$('large').alt=$('name').textContent=p.title;$('score').textContent=stat(p)
 $('large').classList.remove('zoom');$('full').textContent='查看大图';setMode(m)
 if(!$('viewer').open)$('viewer').showModal()
 $('comments').textContent='读取中…'
 try{
  const data=await api('reviews',{art:p.id});if(token!==openId)return
  const c=$('comments');c.replaceChildren()
  for(const r of data.items){const entry=el('article');entry.append(el('small','★'.repeat(r.stars)+'　'+new Date(r.created).toLocaleDateString('zh-CN')),el('p',r.body));c.append(entry)}
  if(!data.items.length)c.textContent='还没有留言，来说说你的感受吧。'
 }catch{if(token===openId)$('comments').textContent='留言暂时无法读取。'}
}
function shift(n){view(state.art[(state.art.findIndex(p=>p.id===selected.id)+n+state.art.length)%state.art.length],mode)}
$('prev').onclick=()=>hero(cur-1);$('next').onclick=()=>hero(cur+1);$('before').onclick=()=>shift(-1);$('after').onclick=()=>shift(1)
$('rate').onclick=()=>view(art());$('idea').onclick=()=>view(art(),'idea');$('featured').onclick=()=>view(art())
$('full').onclick=()=>$('full').textContent=$('large').classList.toggle('zoom')?'适应画面':'查看大图'
$('large').onclick=()=>$('full').click()
$('sort').onchange=draw;$('viewer').onclose=store
$('reviewTab').onclick=()=>{store();setMode('review')};$('ideaTab').onclick=()=>{store();setMode('idea')}
$('message').onsubmit=async e=>{
 e.preventDefault();store()
 if(!state.linked){$('auth').showModal();return}
 const p=selected,m=mode
 if(m==='review'&&!stars)return toast('请先选择星级。')
 if(m==='idea'&&$('body').value.trim().length<6)return toast('再多描述一点，至少需要 6 个字。')
 $('send').disabled=true
 try{
  await api('submit',{kind:m,art:p.id,stars,body:$('body').value})
  drafts.delete(p.id+m)
  if(selected===p&&mode===m){$('body').value='';stars=0;$('viewer').close()}
  toast('已送交审核。可以在“我的参与”中查看进度。')
  await load()
 }catch(err){toast(err.message);if(err.message.includes('验证')){state.linked=false;draw()}}finally{$('send').disabled=false}
}
function method(n){
 ;['bySign','byToy','byInvite'].forEach((id,i)=>$(id).classList.toggle('chosen',i===n))
 $('toy').hidden=n!==1;$('signature').hidden=n!==0;$('invitation').hidden=n===0
 $('toyLink').hidden=!state.toy;$('toyState').textContent=state.toy?'':'Toy 登记页正在等待平台审核。已有邀请可直接使用。'
 if(state.toy)$('toyLink').href=state.toy
}
$('bySign').onclick=()=>method(0);$('byToy').onclick=()=>method(1);$('byInvite').onclick=()=>method(2)
click('start',async()=>{const d=await api('start',{uid:$('uid').value.trim()});$('code').textContent=d.code;$('codebox').hidden=false;$('start').textContent='重新获取验证码'})
$('uid').oninput=()=>$('codebox').hidden=true
click('copy',async()=>{await navigator.clipboard.writeText($('code').textContent);toast('已复制')})
async function bound(){ $('auth').close();$('token').value='';$('uid').value='';$('codebox').hidden=true;await load();if($('viewer').open){store();setMode(mode)}toast('登记成功，可以提交评价和构想了。') }
click('check',async()=>{await api('check',{});await bound()})
click('redeem',async()=>{await api('redeem',{uid:$('uid').value.trim(),code:$('token').value.trim()});await bound()})
const labels={pending:'待审核',shown:'已展示',selected:'已采纳',rejected:'未采用',done:'已出图'}
$('account').onclick=()=>{
 if(!state.linked)return $('auth').showModal()
 $('head').textContent='我的参与';const info=$('info');info.replaceChildren()
 const byId=new Map(state.art.map(a=>[a.id,a]))
 for(let m of state.mine){const p=byId.get(m.art);info.append(el('p',(p?.title||'已下架')+' · '+(m.kind==='idea'?'构想':m.stars+' 星')+' · '+labels[m.status]))}
 if(!state.mine.length)info.append(el('p','已完成登记，挑一幅喜欢的画参与吧。'))
 const out=el('button','退出此浏览器');out.onclick=async()=>{try{await api('logout',{});location.reload()}catch(e){toast(e.message)}}
 info.append(out);$('help').showModal()
}
$('about').onclick=()=>{
 $('head').textContent='参与说明';$('info').replaceChildren(...['持链接即可欣赏作品。登记后可评价或提出新构想，每天最多提交 5 个构想。','评价由本地 AI 初审，作者确认后才匿名展示并计入评分。画面构想只对作者开放，不会自动生成或发布。','请只提交可供作者创作的原创想法。请勿提交联系方式、隐私、恶意内容或广告。需要撤回时请联系作者。'].map(t=>el('p',t)))
 $('help').showModal()
}
load().catch(()=>$('list').textContent='加载失败，请刷新页面重试。')
