'use strict'
const {DatabaseSync}=require('node:sqlite'),crypto=require('node:crypto')
module.exports=function devices({root,ownerHash,now,check,hash,random,limit}){
 const db=new DatabaseSync(root+'/studio-devices.db')
 db.exec('PRAGMA busy_timeout=3000;PRAGMA secure_delete=ON;CREATE TABLE IF NOT EXISTS trusted(id TEXT PRIMARY KEY, digest TEXT UNIQUE, subject TEXT, label TEXT, created INTEGER, seen INTEGER, expiry INTEGER); CREATE TABLE IF NOT EXISTS waiting(digest TEXT PRIMARY KEY, code TEXT UNIQUE, expiry INTEGER, approved INTEGER DEFAULT 0);CREATE TABLE IF NOT EXISTS setup(slot INTEGER PRIMARY KEY,expiry INTEGER)')
 const run=(q,...x)=>db.prepare(q).run(...x),one=(q,...x)=>db.prepare(q).get(...x)
 const day=86400000,life=365*day,idle=120*day
 const cookieName='__Host-sgStudio',probeName='__Host-sgSetup'
 const cookie=(name,value,age)=>name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+age
 function cleanup(){
  run('DELETE FROM trusted WHERE expiry<=? OR seen<=? OR subject<>?',now(),now()-idle,ownerHash)
  run('DELETE FROM waiting WHERE expiry<=?',now())
  run('DELETE FROM setup WHERE expiry<=?',now())
 }
 function read(req,name){
  const prefix=name+'='
  const raw=(req.headers.cookie||'').split(/;\s*/).find(p=>p.startsWith(prefix))?.slice(prefix.length)
  return /^[0-9a-f]{64}$/.test(raw||'')?hash(name+raw):null
 }
 function current(req){
  const digest=read(req,cookieName)
  if(!digest||!ownerHash)return null
  const d=one('SELECT id,label,seen,expiry FROM trusted WHERE digest=? AND subject=? AND expiry>? AND seen>?',digest,ownerHash,now(),now()-idle)
  if(d&&now()-d.seen>3600000)run('UPDATE trusted SET seen=? WHERE id=?',now(),d.id)
  return d||null
 }
 function issue(req,res,label){
  cleanup()
  const prev=current(req)
  if(prev)run('DELETE FROM trusted WHERE id=?',prev.id)
  check(one('SELECT count(*) n FROM trusted').n<8,'请先移除不用的设备。',409)
  const raw=random(32),id=random(12),expiry=now()+life
  run('INSERT INTO trusted VALUES(?,?,?,?,?,?,?)',id,hash(cookieName+raw),ownerHash,label,now(),now(),expiry)
  res.setHeader('Set-Cookie',[cookie(cookieName,raw,life/1000),cookie(probeName,'',0)])
  return {ok:true,expiry}
 }
 function info(req){
  cleanup()
  const me=current(req)
  return {me:me?.id||'',devices:db.prepare('SELECT id,label,created,seen,expiry FROM trusted WHERE subject=? ORDER BY created DESC').all(ownerHash)}
 }
 function manage(cmd,d,req,res,oidc){
  const me=current(req)
  if(cmd==='forget'&&me&&d.id===me.id){
   run('DELETE FROM trusted WHERE id=?',me.id)
   res.setHeader('Set-Cookie',cookie(cookieName,'',0))
   return {ok:true}
  }
  check(oidc,'请先用站主账号重新登录，再管理其他设备。',403)
  if(cmd==='remember'){
   const label=String(d.label||'').trim()
   check(label.length>0&&label.length<=30&&!/[\x00-\x1f]/.test(label),'请填写设备名')
   return issue(req,res,label)
  }
  if(cmd==='forget'){
   check(typeof d.id==='string')
   run('DELETE FROM trusted WHERE id=? AND subject=?',d.id,ownerHash)
   return {ok:true}
  }
  check(false,'操作无效',404)
 }
 // USB setup can only be opened and approved from the trusted host's local console.
 function local(cmd,value){
  cleanup()
  if(cmd==='open'){
   run('DELETE FROM waiting');run('INSERT OR REPLACE INTO setup VALUES(1,?)',now()+300000)
   return true
  }
  if(cmd==='close'){run('DELETE FROM waiting');run('DELETE FROM setup');return true}
  if(cmd==='approve'){
   check(/^\d{12}$/.test(value||''),'配对码格式不正确')
   check(run('UPDATE waiting SET approved=1 WHERE code=? AND approved=0 AND expiry>?',hash(value),now()).changes===1,'配对已失效',409)
   run('DELETE FROM waiting WHERE approved=0');run('DELETE FROM setup')
   return true
  }
  check(false,'未知操作',404)
 }
 function pair(cmd,req,res,ip){
  if(cmd==='claim'){
   const digest=read(req,probeName)
   check(digest,'未找到本机请求',401)
   const pending=one('SELECT approved FROM waiting WHERE digest=? AND expiry>?',digest,now())
   check(pending,'配对已失效',410)
   if(!pending.approved)return {ok:false}
   check(run('DELETE FROM waiting WHERE digest=? AND approved=1',digest).changes===1,'已使用',409)
   return issue(req,res,'iPad Air 13 英寸')
  }
  check(cmd==='start'&&one('SELECT 1 FROM setup WHERE slot=1 AND expiry>?',now()),'当前没有待配对的设备。',404)
  limit('ipadRequest',ip,5,300000)
  cleanup()
  check(one('SELECT count(*) n FROM waiting').n<12,'请稍后再试',429)
  const code=String(crypto.randomInt(100000000000,1000000000000)),raw=random(32)
  run('INSERT INTO waiting VALUES(?,?,?,0)',hash(probeName+raw),hash(code),now()+180000)
  res.setHeader('Set-Cookie',cookie(probeName,raw,180))
  return {code}
 }
 return {current,info,manage,pair,local,cleanup,isOpen:()=>!!one('SELECT 1 FROM setup WHERE slot=1 AND expiry>?',now())}
}
