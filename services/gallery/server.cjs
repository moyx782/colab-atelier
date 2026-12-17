'use strict'
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const sharp=require(process.env.SHARP_MODULE||'sharp')
sharp.cache(false);sharp.concurrency(1)
process.umask(0o077)
const root=process.env.GALLERY_DATA||'/var/lib/artifact-gallery'
const location=new URL(process.env.GALLERY_URL)
if(location.protocol!=='https:'||location.search||location.hash||location.username||!/^\/[A-Za-z0-9/_-]+\/$/.test(location.pathname))throw Error('Invalid GALLERY_URL')
const {pathname:prefix,origin}=location
const hash=v=>crypto.createHash('sha256').update(v).digest('hex'),random=(n=24)=>crypto.randomBytes(n).toString('hex')
const db=new DatabaseSync(root+'/gallery.db'), now=()=>Date.now(),day=86400000
db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA max_page_count=16384;')
db.exec([
'CREATE TABLE IF NOT EXISTS art(id TEXT PRIMARY KEY, title TEXT NOT NULL, w INT, h INT, live INT, linked TEXT, created INT)',
'CREATE TABLE IF NOT EXISTS accounts(uid TEXT PRIMARY KEY, via TEXT NOT NULL, blocked INT DEFAULT 0, created INT, seen INT)',
'CREATE TABLE IF NOT EXISTS sessions(sid TEXT PRIMARY KEY, uid TEXT, expiry INT, target TEXT, code TEXT, deadline INT, tries INT DEFAULT 0)',
'CREATE TABLE IF NOT EXISTS invites(uid TEXT PRIMARY KEY, digest TEXT UNIQUE, expiry INT, card TEXT)',
'CREATE TABLE IF NOT EXISTS feedback(id TEXT PRIMARY KEY, uid TEXT NOT NULL, kind TEXT, art TEXT REFERENCES art(id), stars INT, body TEXT, status TEXT, created INT, verdict TEXT, reason TEXT, prompt TEXT, reviewed INT)',
"CREATE UNIQUE INDEX IF NOT EXISTS ux ON feedback(uid,art) WHERE kind='review' AND status!='rejected'",
'CREATE TABLE IF NOT EXISTS receipts(digest TEXT PRIMARY KEY, created INT)',
'CREATE TABLE IF NOT EXISTS toy_requests(digest TEXT PRIMARY KEY, suffix TEXT, created INT)',
'CREATE TABLE IF NOT EXISTS rate(k TEXT PRIMARY KEY, hits INT, expiry INT)',
'CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT)',
 "CREATE INDEX IF NOT EXISTS shown_reviews ON feedback(art,created DESC,stars) WHERE kind='review' AND status='shown'",
'CREATE INDEX IF NOT EXISTS feedback_status ON feedback(status,created)',
'CREATE INDEX IF NOT EXISTS ix_user ON feedback(uid,created)'
].join(';'))
// All SQL templates are local constants. Bound parameters never enter the statement cache.
const statements=new Map()
function stmt(sql){
 if(!statements.has(sql)){
  if(statements.size>=128)statements.delete(statements.keys().next().value)
  statements.set(sql,db.prepare(sql))
 }
 return statements.get(sql)
}
let publicList=null,publicVersion
function run(sql,...args){
 const result=stmt(sql).run(...args)
 if(result.changes&&/\b(art|feedback)\b/i.test(sql))publicList=null
 return result
}
const one=(s,...a)=>stmt(s).get(...a),all=(s,...a)=>stmt(s).all(...a)
const get=k=>one('SELECT v FROM settings WHERE k=?',k)?.v,put=(k,v)=>run('INSERT OR REPLACE INTO settings VALUES(?,?)',k,String(v))
if(!get('salt'))put('salt',random(32))
const rateSalt=get('salt')
const fail=(status,message)=>{throw Object.assign(new Error(message),{http:status})}
function check(ok,msg='请求信息不正确',status=400){if(!ok)fail(status,msg)}
function plain(x,n,min=1){check(typeof x==='string');x=x.trim().replace(/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'');check(x.length>=min&&x.length<=n,'请检查输入长度');return x}
function uid(x){check(typeof x==='string'&&/^[1-9][0-9]{0,18}$/.test(x),'请输入正确的 B 站 UID');return x}
function limit(group,who,max,period){
 const k=hash(rateSalt+group+who),t=now()
 const row=one('INSERT INTO rate VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET hits=CASE WHEN expiry<=? THEN 1 ELSE hits+1 END,expiry=CASE WHEN expiry<=? THEN excluded.expiry ELSE expiry END RETURNING hits',k,t+period,t,t)
 check(row.hits<=max,'操作太频繁，请稍后再试',429)
}
async function body(req,max=8192){
 const chunks=[];let len=0
 check(Number(req.headers['content-length']||0)<=max,'内容太大',413)
 for await(const c of req){len+=c.length;check(len<=max,'内容太大',413);chunks.push(c)}
 return chunks.length===1?chunks[0]:Buffer.concat(chunks,len)
}
function asJSON(buf){let d;try{d=JSON.parse(buf.toString())}catch{}check(d&&typeof d==='object'&&!Array.isArray(d));return d}
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===64&&b.length===64&&/^[a-f0-9]+$/.test(a+b)&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b))
const deviceAccess=require('./devices.cjs')({root,ownerHash:process.env.OWNER_SHA,now,hash,random,limit,check})
const {owner,originalOwner}=require('./identity.cjs')({deviceAccess,hash,equal,origin})
function loginCookie(res,t){res.setHeader('Set-Cookie','__Host-inspire='+t+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000')}
function guest(req,res,create){
 const raw=(req.headers.cookie||'').match(/(?:^|;\s*)__Host-inspire=([0-9a-f]{48})(?:;|$)/)?.[1]
 let row=raw?one('SELECT * FROM sessions WHERE sid=? AND expiry>?',hash(raw),now()):null
 if(!row&&create){
   run('DELETE FROM sessions WHERE expiry<?',now())
   check(one('SELECT count(*) AS n FROM sessions').n<20000,'稍后再试',503)
   const val=random(); loginCookie(res,val)
   row={sid:hash(val),uid:null}
   run('INSERT INTO sessions(sid,expiry) VALUES(?,?)',row.sid,now()+3600000)
 }
 if(row?.uid&&one('SELECT blocked FROM accounts WHERE uid=?',row.uid)?.blocked!==0)return null
 return row
}
function bind(s,target,via,res){
 check(!one('SELECT blocked FROM accounts WHERE uid=?',target)?.blocked,'此账号已停用',403)
 const val=random()
 db.exec('BEGIN IMMEDIATE')
 try{
  check(one('SELECT sid FROM sessions WHERE sid=? AND expiry>?',s.sid,now()),'会话已失效，请刷新',409)
  run('INSERT INTO accounts VALUES(?,?,0,?,?) ON CONFLICT(uid) DO UPDATE SET via=excluded.via,seen=excluded.seen',target,via,now(),now())
  if(via==='Toy'){
   const inv=one('SELECT card FROM invites WHERE uid=?',target)
   run('INSERT INTO receipts VALUES(?,?)',inv.card,now())
  }
  run('DELETE FROM sessions WHERE uid=? OR sid=?',target,s.sid)
  run('DELETE FROM invites WHERE uid=?',target)
  run('INSERT INTO sessions(sid,uid,expiry) VALUES(?,?,?)',hash(val),target,now()+day*30)
  db.exec('COMMIT')
 }catch(e){db.exec('ROLLBACK');throw e}
 loginCookie(res,val);return {ok:true}
}
async function verifySign(target,code){
 let card
 try{
  const r=await fetch('https://api.bilibili.com/x/web-interface/card?mid='+uid(target),{headers:{'User-Agent':'Mozilla/5.0 (compatible; GalleryProfileVerification/1.0)'},redirect:'error',signal:AbortSignal.timeout(8500)})
  const d=await r.json()
  if(r.ok&&d.code===0)card=d.data?.card
 }catch{}
 check(card&&String(card.mid)===target&&typeof card.sign==='string','暂时无法读取公开签名。请稍后重试，或向站主申请邀请码。',502)
 check(card.sign.normalize('NFKC').includes(code),'还没在该 UID 的公开签名里读到验证码，请确认保存后稍等再试。',409)
}
const {assets,assetUsage,addRef,removeRef,addArt}=require('./assets.cjs')({root,fs,now,db,sharp,check,fail,hash,one,run})
function catalog(){
 const version=one('PRAGMA data_version').data_version
 if(publicList&&publicVersion===version)return publicList
 publicVersion=version
 return publicList=all("SELECT art.id,title,w,h,art.created,round(avg(stars),1) score,count(f.id) votes FROM art LEFT JOIN feedback f ON art.id=f.art AND f.kind='review' AND f.status='shown' WHERE art.live=1 GROUP BY art.id ORDER BY art.created DESC,art.rowid DESC")
}
const {worker,lastReview}=require('./moderation.cjs')({now,db,check,plain,get,run,all})
function registerCard(d,ip){
 limit('toyRequest',ip,6,3600000)
 check(typeof d.card==='string'&&/^TY-[A-F0-9]{16}$/.test(d.card),'请核对登记号')
 const digest=hash(d.card)
 run('DELETE FROM toy_requests WHERE created<=?',now()-7*day)
 if(!one('SELECT digest FROM receipts WHERE digest=?',digest)&&
    !one('SELECT uid FROM invites WHERE card=? AND expiry>?',digest,now())&&
    !one('SELECT digest FROM toy_requests WHERE digest=?',digest)){
   check(one('SELECT count(*) n FROM toy_requests').n<250,'登记暂满，请稍后重试',429)
   run('INSERT INTO toy_requests VALUES (?,?,?)',digest,d.card.slice(-8),now())
 }
 return {ok:true}
}
function admin(route,d){
 switch(route){
 case 'mode':check(typeof d.manual==='boolean');put('manual',d.manual?'1':'0');return {ok:true}
 case 'requests':return all('SELECT suffix,created FROM toy_requests WHERE created>? ORDER BY created DESC LIMIT 250',now()-7*day)
 case 'dismiss':{
  const suffix=plain(d.suffix,8,8)
  check(Number.isSafeInteger(d.created))
  run('DELETE FROM toy_requests WHERE suffix=? AND created=?',suffix,d.created)
  break
 }
 case 'inbox':
  return {toyAccess:toyBridge.manage('status',{}),art:all('SELECT id,title,live,linked,EXISTS(SELECT 1 FROM outputs WHERE outputs.art=art.id) AS original FROM art ORDER BY created DESC'),rows:all("SELECT f.*,a.title FROM feedback f JOIN art a ON a.id=f.art ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'selected' THEN 1 ELSE 2 END, f.created DESC LIMIT 500"),users:all('SELECT uid,via,blocked,seen FROM accounts ORDER BY seen DESC LIMIT 500'),invites:all('SELECT uid,expiry FROM invites WHERE expiry>? ORDER BY expiry DESC LIMIT 100',now()),heartbeat:lastReview()}
 case 'invite':{
  const target=uid(d.uid)
  check(!one('SELECT blocked FROM accounts WHERE uid=?',target)?.blocked,'请先解除该账号的停用状态')
  const card=d.card||''
  check(typeof card==='string'&&(!card||/^TY-[A-F0-9]{16}$/.test(card)),'请核对登记号')
  const ticket=card?hash(card):null
  if(ticket){
   check(!one('SELECT digest FROM receipts WHERE digest=?',ticket)&&!one('SELECT uid FROM invites WHERE uid<>? AND card=? AND expiry>?',target,ticket,now()),'该卡号已经使用或关联其他邀请',409)
  }
  const code=crypto.randomBytes(16).toString('hex')
  run('INSERT OR REPLACE INTO invites VALUES(?,?,?,?)',target,hash(code),now()+day,ticket)
  if(ticket)run('DELETE FROM toy_requests WHERE digest=?',ticket)
  return {code,uid:target}
 }
 case 'revoke':run('DELETE FROM invites WHERE uid=?',uid(d.uid));break
 case 'block':{
  const target=uid(d.uid);check(typeof d.blocked==='boolean')
  run('UPDATE accounts SET blocked=? WHERE uid=?',Number(d.blocked),target)
  run('DELETE FROM sessions WHERE uid=? OR target=?',target,target)
  run('DELETE FROM invites WHERE uid=?',target);break
 }
 case 'moderate':{
  const row=one('SELECT * FROM feedback WHERE id=?',plain(d.id,64));check(row&&row.status===d.was,'状态已改变，请刷新',409)
  const next=d.status
  const options={pending:[row.kind==='idea'?'selected':'shown','rejected'],shown:['rejected'],selected:['rejected','pending'],rejected:['pending']}
  check(options[row.status]?.includes(next),'不支持此操作')
  if(row.kind==='review'&&next==='pending')check(!one("SELECT id FROM feedback WHERE art=? AND uid=? AND kind='review' AND status!='rejected'",row.art,row.uid),'用户有新的评价，请先处理')
  run('UPDATE feedback SET status=? WHERE id=?',next,row.id);break
 }
 case 'display':{
  check(typeof d.live==='boolean')
  const id=plain(d.id,32)
  check([0,1,2].includes(d.was),'请刷新管理页后重试',409)
  check(run('UPDATE art SET live=? WHERE id=? AND live=?',Number(d.live),id,d.was).changes===1,'状态已变化，请刷新',409)
  break
 }
 default:fail(404,'没有此操作')
 }
 return {ok:true}
}
const toyBridge=require('./toy-access.cjs')({approved:process.env.TOY_ALLOWED_ORIGIN,registerCard,limit,check,hash,random,now,admin})
const batch=require('./batch.cjs')({db,one,all,run,get,put,now,check,plain,random,hash,equal,body,addArt,limit,sharp,assets,fs,addRef,removeRef})
async function api(route,req,res){
 const ip=req.headers['x-real-ip']||req.socket.remoteAddress
 if(route.startsWith('generate/'))return batch.api(route.slice(9),req,ip)
 if(route.startsWith('toy/')){
  toyBridge.headers(req,res)
  if(req.method==='OPTIONS')return {}
  check(req.method==='POST'&&req.headers['content-type']?.split(';')[0]==='application/json')
  const cmd=route.slice(4), d=asJSON(await body(req))
  if(cmd==='start'||cmd==='register'){
    limit('toyProof',ip,30,600000)
    let subject
    try{
      const {verifyIdentity}=await import('./auth/verify.mjs')
      subject=await verifyIdentity(d.proof)
    }catch{fail(401,'无法验证当前 Toy 登录，请重新登录或稍后再试。')}
    delete d.proof
    limit('toySubject',subject,10,600000)
  }
  return toyBridge.process(cmd,d,req.headers.authorization,ip)
 }
 if(route.startsWith('worker/')){
  check(req.method==='POST'&&req.headers.authorization?.startsWith('Bearer ')&&equal(hash(req.headers.authorization.slice(7)),process.env.WORKER_SHA),'需要审核服务授权',401)
  return worker(route.slice(7),asJSON(await body(req)))
 }
 if(req.method==='GET'&&route==='state'){
  const s=guest(req,res,false)
  return {toy:process.env.TOY_URL||null,art:catalog(),linked:!!s?.uid,mine:s?.uid?all('SELECT art,kind,status,stars,created FROM feedback WHERE uid=? ORDER BY created DESC LIMIT 200',s.uid):[]}
 }
 check(req.method==='POST'&&req.headers.origin===origin&&req.headers['x-gallery']==='1','请在画廊页面内操作',403)
 if(route.startsWith('device/')){
  await body(req,128)
  return deviceAccess.pair(route.slice(7),req,res,ip)
 }
 if(route.startsWith('owner/')){
  check(await owner(req),'请先使用站主账号登录',401)
  if(route.startsWith('owner/device/')){
   const action=route.slice(13),data=asJSON(await body(req))
   const direct=action==='forget'&&deviceAccess.current(req)?.id===data.id
   return deviceAccess.manage(action,data,req,res,direct?false:await originalOwner(req))
  }
  if(route==='owner/pair/approve')check(await originalOwner(req),'需使用站主登录确认 Toy 配对',403)
  if(route.startsWith('owner/pair/'))return toyBridge.manage(route.slice(11),asJSON(await body(req)))
  if(route.startsWith('owner/generation/'))return batch.manage(route.slice(17),asJSON(await body(req,2200000)))
  if(route==='owner/inbox')return {generation:batch.info(),...admin('inbox',{}),manual:get('manual')==='1',requests:admin('requests',{}),trust:deviceAccess.info(req)}
  if(route==='owner/upload'){
   limit('upload',ip,24,3600000)
   const title=plain(decodeURIComponent(req.headers['x-title']||''),50)
   return addArt(await body(req,8*1024**2),title,req.headers['x-idea']||null,true)
  }
  return admin(route.slice(6),asJSON(await body(req)))
 }
 check(req.headers['content-type']?.split(';')[0]==='application/json')
 const d=asJSON(await body(req))
 if(route==='reviews'){
  const id=plain(d.art,32)
  return {items:all("SELECT f.body,f.stars,f.created FROM feedback f JOIN art a ON a.id=f.art WHERE a.live=1 AND f.art=? AND f.status='shown' AND f.kind='review' AND body<>'' ORDER BY f.created DESC LIMIT 50",id)}
 }
 limit('action',ip,45,10*60000)
 if(route==='start'||route==='redeem')limit('start',ip,10,3600000)
 const s=guest(req,res,['start','redeem'].includes(route))
 if(route==='logout'){
  if(s)run('DELETE FROM sessions WHERE sid=?',s.sid)
  res.setHeader('Set-Cookie','__Host-inspire=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0');return {ok:true}
 }
 check(s,'请先验证 B 站账号',401)
 if(route==='start'){
  check(!s.uid,'此浏览器已有绑定')
  const code='ART-'+random(8).toUpperCase(),target=uid(d.uid)
  run('UPDATE sessions SET target=?,code=?,deadline=?,tries=0 WHERE sid=?',target,code,now()+900000,s.sid)
  return {code}
 }
 if(route==='check'){
  limit('verify',ip,10,600000)
  check(!s.uid&&s.code&&s.deadline>now()&&s.tries<8,'验证码不可用，请重新申请',409)
  run('UPDATE sessions SET tries=tries+1 WHERE sid=?',s.sid)
  await verifySign(s.target,s.code)
  check(one('SELECT sid FROM sessions WHERE sid=? AND code=? AND target=? AND deadline>?',s.sid,s.code,s.target,now()),'验证码已过期',409)
  return bind(s,s.target,'签名',res)
 }
 if(route==='redeem'){
  check(!s.uid,'此浏览器已有绑定')
  const target=uid(d.uid)
  const inv=one('SELECT * FROM invites WHERE uid=? AND expiry>?',target,now())
  check(inv&&equal(hash(plain(d.code,80).toLowerCase()),inv.digest),'邀请信息不匹配或已失效',403)
  return bind(s,target,inv.card?'Toy':'邀请',res)
 }
 if(route==='submit'){
  check(s.uid,'请先验证 B 站账号',401)
  const art=plain(d.art,32)
  check(one('SELECT id FROM art WHERE id=? AND live=1',art),'作品已下架',404)
  const kind=d.kind;check(['idea','review'].includes(kind))
  const stars=kind==='review'?d.stars:null,txt=plain(d.body,480,kind==='review'?0:6)
  if(kind==='review'){
   check(Number.isInteger(stars)&&stars>=1&&stars<=5,'请选择星级')
   check(!one("SELECT id FROM feedback WHERE uid=? AND art=? AND kind='review' AND status!='rejected'",s.uid,art),'已经评价过这张作品',409)
  }
  limit('author',s.uid,15,day);limit('feedback',ip,45,day)
  if(kind==='idea')limit('ideas',s.uid,5,day)
  check(!one("SELECT id FROM feedback WHERE uid=? AND art=? AND kind=? AND body=? AND created>?",s.uid,art,kind,txt,now()-300000),'这条内容已收到，请勿重复提交',409)
  check(one("SELECT count(*) n FROM feedback WHERE status IN('pending','selected')").n<450,'投稿暂满，请稍后重试',503)
  run("INSERT INTO feedback(id,uid,kind,art,stars,body,status,created) VALUES(?,?,?,?,?,?,'pending',?)",random(12),s.uid,kind,art,stars,txt,now())
  return {ok:true}
 }
 fail(404,'未找到')
}
function reply(res,code,data,type='application/json; charset=utf-8'){
 res.writeHead(code,{'Content-Type':type});res.end(typeof data==='string'||Buffer.isBuffer(data)?data:JSON.stringify(data))
}
 const files=new Map([['',['index.html','text/html']],['manage',['manage.html','text/html']],['app.css',['app.css','text/css']],['manage.css',['manage.css','text/css']],['gallery.js',['gallery.js','text/javascript']],['manage.js',['manage.js','text/javascript']]])
 files.set('studio.js',['studio.js','text/javascript'])
 files.set('studio-sw.js',['studio-sw.js','text/javascript'])
 files.set('studio.webmanifest',['studio.webmanifest','application/manifest+json'])
 files.set('tablet',['tablet.html','text/html'])
 files.set('tablet.js',['tablet.js','text/javascript'])
const staticFiles=new Map(),types={css:'text/css',js:'text/javascript',webmanifest:'application/manifest+json',png:'image/png'}
function sendStatic(req,res,file){
 let item=staticFiles.get(file)
 if(!item){
  const data=fs.readFileSync(path.join(__dirname,file)),type=types[path.extname(file).slice(1)]
  item={data,tag:'"'+hash(data)+'"',type:type+(type==='image/png'?'':'; charset=utf-8')}
  staticFiles.set(file,item)
 }
 res.setHeader('ETag',item.tag)
 res.setHeader('Cache-Control','private, max-age=0, must-revalidate')
 if((req.headers['if-none-match']||'').split(',').some(x=>x.trim().replace(/^W\//,'')===item.tag)){
  res.writeHead(304);res.end();return
 }
 res.setHeader('Content-Length',item.data.length)
 return reply(res,200,item.data,item.type)
}
async function sendMedia(req,res,file,type){
 const size=(await fs.promises.stat(file)).size
 res.writeHead(200,{'Content-Type':type,'Content-Length':size})
 if(req.method==='HEAD')return res.end()
 const stream=fs.createReadStream(file,{highWaterMark:65536})
 res.once('close',()=>stream.destroy())
 stream.on('error',()=>res.destroy())
 stream.pipe(res)
}
async function handle(req,res){
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; worker-src 'self'; manifest-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'")
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive')
 res.setHeader('Referrer-Policy','no-referrer')
 const url=req.url.split('?')[0]
 check(url.startsWith(prefix),'未找到',404)
 const route=url.slice(prefix.length)
 if(route.startsWith('api/'))return reply(res,200,await api(route.slice(4),req,res))
 check(req.method==='GET'||req.method==='HEAD','请求方式错误',405)
 if(route==='manage'&&!await owner(req)){
  res.writeHead(302,{Location:'/api/auth/login?return_to='+encodeURIComponent(prefix+'manage')});return res.end()
 }
 if(route==='runner.py')return reply(res,200,fs.readFileSync(path.join(__dirname,'runner.py')),'text/plain; charset=utf-8')
 const original=route.match(/^originals\/([a-f0-9]{32})\.png$/)
 if(original){
  check(await owner(req),'请登录站主账号',401)
  check(one('SELECT art FROM outputs WHERE art=?',original[1]),'未找到',404)
  res.setHeader('Content-Disposition','attachment; filename="shiguang-'+original[1]+'.png"')
  return sendMedia(req,res,assets+original[1]+'.source.png','image/png')
 }
 if(route==='studio-192.png')return sendStatic(req,res,route)
 if(route==='studio.png')return sendStatic(req,res,route)
 if(route==='tablet'&&!deviceAccess.isOpen())return reply(res,404,'当前未开放设备配对。','text/plain; charset=utf-8')
 if(files.has(route)){
  const [file,type]=files.get(route)
  if(type!=='text/html')return sendStatic(req,res,file)
  return reply(res,200,fs.readFileSync(path.join(__dirname,file)),type+'; charset=utf-8')
 }
 const match=route.match(/^(?:private-)?images\/([a-f0-9]{32})(-s)?\.webp$/)
 if(match){
  const privateView=route.startsWith('private-')
  if(privateView)check(await owner(req),'请登录站主账号',401)
  const art=one('SELECT live FROM art WHERE id=?',match[1])
  check(art&&(privateView||art.live===1),'未找到',404)
  if(!privateView)res.setHeader('Cache-Control','private, max-age=300')
  return sendMedia(req,res,assets+match[1]+(match[2]||'')+'.webp','image/webp')
 }
 fail(404,'未找到')
}
async function main(){
 if(process.argv[2]==='local-device'){
  check(process.env.OWNER_SHA?.length===64)
  deviceAccess.local(process.argv[3],process.argv[3]==='approve'?fs.readFileSync(0,'utf8').trim():'')
  console.log('device setup updated')
  return
 }
 if(process.argv[2]==='seed'){
  const seed=JSON.parse(fs.readFileSync(root+'/seed/seed.json','utf8'))
  for(const img of seed){
   if(one('SELECT id FROM art WHERE id=?',img.sha256.slice(0,32)))continue
   const bytes=fs.readFileSync(root+'/seed/'+path.basename(img.name))
   check(hash(bytes)===img.sha256);await addArt(bytes,img.title)
  }
  console.log('gallery count',catalog().length);return
 }
 if(process.argv[2]==='backup'){
  await require('node:sqlite').backup(db,process.argv[3]);return
 }
 check(process.env.OWNER_SHA?.length===64&&process.env.WORKER_SHA?.length===64)
 const server=http.createServer({requestTimeout:35000,headersTimeout:10000},(req,res)=>{
  handle(req,res).catch(err=>{
   if(!err.http)console.error('request error',err.code||err.name)
   if(!res.headersSent)reply(res,err.http||500,{error:err.http?err.message:'服务繁忙，请稍后再试'})
   else res.end()
  })
 })
 server.listen(14320,'127.0.0.1')
 setInterval(()=>{
  deviceAccess.cleanup()
  run('DELETE FROM sessions WHERE expiry<?',now())
  run('UPDATE sessions SET target=null,code=null,deadline=null WHERE deadline<?',now())
  run('DELETE FROM invites WHERE expiry<?',now())
  run('DELETE FROM toy_requests WHERE created<=?',now()-7*day)
  run('DELETE FROM rate WHERE expiry<?',now())
 },600000).unref()
}
if(require.main===module)main().catch(e=>{console.error('startup',e.code||e.name);process.exit(1)})
