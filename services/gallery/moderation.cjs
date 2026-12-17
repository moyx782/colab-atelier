'use strict'
module.exports = function({now,db,check,plain,get,run,all}){
let workerSeen=0
const lastReview=()=>workerSeen
function worker(route,d){
 if(route==='next'){
  workerSeen=now()
  if(get('manual')==='1')return {items:[]}
  return {items:all("SELECT f.id,kind,title,body FROM feedback f JOIN art a ON f.art=a.id WHERE status='pending' AND verdict IS NULL ORDER BY f.created LIMIT 4")}
 }
 if(route==='results'){
  check(Array.isArray(d.items)&&d.items.length>0&&d.items.length<=4)
  db.exec('BEGIN IMMEDIATE')
  try{
   const results=d.items.map(item=>{check(item&&typeof item==='object');return worker('result',item)})
   db.exec('COMMIT');return {results}
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 check(route==='result'&&['pass','review','block'].includes(d.verdict))
 if(get('manual')==='1')return {ok:false}
 const r=run("UPDATE feedback SET verdict=?,reason=?,prompt=?,reviewed=? WHERE id=? AND status='pending' AND verdict IS NULL",d.verdict,plain(d.reason,240),plain(d.prompt,300,0),now(),plain(d.id,64))
 return {ok:!!r.changes}
}
 return {worker,lastReview}
}
