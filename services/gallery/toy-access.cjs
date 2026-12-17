'use strict'
// Enabled only for an approved Toy origin. Never trusts a client-supplied UID as owner.
module.exports = function createToyAccess({approved,registerCard,limit,check,hash,random,now,admin}){
 const active=!!approved&&/^https:\/\/(?:[a-z0-9-]+\.)+(?:bilibili\.com|hdslb\.com|biligame\.com)$/.test(approved)
 const requests=new Map()
 let current=null
 function cleanup(){
  for(const [id,q] of requests)if(q.expires<=now())requests.delete(id)
  if(current&&current.expires<=now())current=null
 }
 function manage(cmd,d){
  cleanup()
  if(cmd==='status')return {configured:active,expires:current?.expires||0}
  check(active,'当前未启用 Toy 接口',404)
  if(cmd==='revoke'){current=null;requests.clear();return {ok:true}}
  check(cmd==='approve')
  const id=String(d.code||'').toUpperCase().replace(/[ -]/g,'')
  const q=requests.get(id)
  check(q&&q.expires>now(),'配对码无效或已过期',409)
  current={digest:q.digest,expires:now()+30*60000}
  requests.clear()
  return {ok:true,expires:current.expires}
 }
 function headers(req,res){
  check(active&&req.headers.origin===approved,'该请求来源未获授权',403)
  res.setHeader('Access-Control-Allow-Origin',approved)
  res.setHeader('Vary','Origin')
  res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type')
  res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS')
  res.setHeader('Access-Control-Max-Age','300')
 }
 function process(cmd,d,auth,ip){
  cleanup()
  check(active,'当前未启用 Toy 接口',403)
  if(cmd==='register')return registerCard(d,ip)
  const token=String(auth||'').match(/^Bearer ([a-f0-9]{64})$/)?.[1]
  check(token,'请重新配对',401)
  const digest=hash(token)
  if(cmd==='start'){
   limit('toyStart',ip,8,600000)
   check(requests.size<200,'请稍后再试',429)
   let code
   do{code=random(6).toUpperCase()}while(requests.has(code))
   requests.set(code,{digest,expires:now()+3*60000})
   return {code}
  }
  if(cmd==='ready')return {ready:current?.digest===digest}
  check(current&&current.digest===digest,'请先完成作者配对',401)
  if(cmd==='end'){current=null;return {ok:true}}
  if(cmd==='list'){
   const box=admin('inbox',{})
   return {expires:current.expires,requests:admin('requests',{}),users:box.users,invites:box.invites,rows:box.rows.filter(r=>['pending','selected'].includes(r.status)).map(({id,kind,status,stars,body,title,verdict,reason})=>({id,kind,status,stars,body,title,verdict,reason}))}
  }
  if(cmd==='moderate'){
   check(d.was==='pending'&&['rejected','selected','shown'].includes(d.status))
   return admin('moderate',{id:d.id,was:d.was,status:d.status})
  }
  if(cmd==='invite'){
   limit('toyInvite',ip,15,3600000)
   return admin('invite',{uid:d.uid,card:d.card||''})
  }
  if(cmd==='revoke')return admin('revoke',{uid:d.uid})
  if(cmd==='dismiss')return admin('dismiss',{suffix:d.suffix,created:d.created})
  check(false,'未知操作',404)
 }
 return {manage,headers,process,active}
}
