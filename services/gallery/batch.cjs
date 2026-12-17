'use strict'
// Owner intake, read-only dispatch, single-use claim and renewable scoped output lease.
module.exports=({db,one,all,run,get,put,now,check,plain,random,hash,equal,body,addArt,limit,sharp,assets,fs,addRef,removeRef})=>{
 const minute=60000, formats={wide:[1344,768],tall:[768,1344],square:[1024,1024],land:[1152,896],portrait:[896,1152]}
 db.exec("CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,title TEXT,prompt TEXT,fmt TEXT,total INT,done INT,seed INT,state TEXT,created INT,updated INT,issue TEXT,idea TEXT,ref INT); CREATE TABLE IF NOT EXISTS outputs(job TEXT,idx INT,art TEXT UNIQUE REFERENCES art(id),digest TEXT,PRIMARY KEY(job,idx))")
 db.exec('CREATE INDEX IF NOT EXISTS job_state ON jobs(state); CREATE INDEX IF NOT EXISTS job_updated ON jobs(updated DESC)')
 let dispatched=0,notice='',minuteStart=0,minuteCount=0
 const jobs=()=>one("SELECT 1 ok FROM jobs WHERE state='queued' LIMIT 1")
 const active=()=>get('lease')&&+get('leaseUntil')>now()
 function revoke(){
  put('lease','');put('ticket','');put('leaseUntil',0);put('ticketUntil',0)
 }
 function recover(){
  if(get('lease')&&!active()){
   run("UPDATE jobs SET state='failed',issue='连接中断，检查 Colab 后可续画',updated=? WHERE state='running'",now());revoke()
  }
 }
 function info(){
  recover()
  const items=all("SELECT * FROM jobs WHERE state NOT IN ('done','cancelled') OR id IN (SELECT id FROM jobs ORDER BY updated DESC LIMIT 35) ORDER BY CASE state WHEN 'running' THEN 0 WHEN 'queued' THEN 1 WHEN 'failed' THEN 2 WHEN 'paused' THEN 3 ELSE 4 END,CASE WHEN state='queued' THEN rowid ELSE -updated END")
  const groups=new Map()
  for(const j of items){j.images=[];groups.set(j.id,j.images)}
  if(items.length)for(const row of all('SELECT job,art FROM outputs ORDER BY job,idx'))groups.get(row.job)?.push(row.art)
  return {items,synced:dispatched,notice}
 }
 async function manage(action,d){
  recover()
  if(action==='create'){
   const prompt=plain(d.prompt,5000), title=plain(d.title||prompt.slice(0,32),42),fmt=d.fmt||'square',total=d.total??8
   check(Object.hasOwn(formats,fmt)&&Number.isSafeInteger(total)&&total>=1&&total<=400,'请检查画幅和张数，画廊最多容纳 400 张')
   const id=plain(d.id,32,32)
   check(/^[0-9a-f]{32}$/.test(id))
   if(one('SELECT id FROM jobs WHERE id=?',id))return {id}
   const idea=d.idea||null
   let ref
   if(d.ref){
    check(typeof d.ref==='string'&&d.ref.length<2100000)
    try{ref=await sharp(Buffer.from(d.ref,'base64'),{limitInputPixels:4000000,failOn:'error'}).rotate().resize(1280,1280,{fit:'inside',withoutEnlargement:true}).jpeg({quality:90}).toBuffer()}catch{check(false,'参考图无法读取')}
    if(one('SELECT id FROM jobs WHERE id=?',id))return {id}
   }
   if(idea)check(one("SELECT id FROM feedback WHERE id=? AND status='selected' AND kind='idea'",plain(idea,64))&&!one("SELECT id FROM jobs WHERE idea=? AND state!='cancelled'",idea),'该构想已入队或未采纳',409)
   check(one("SELECT (SELECT count(*) FROM art)+coalesce(sum(total-done),0) n FROM jobs WHERE state NOT IN ('done','cancelled')").n+total<=400,'画廊剩余位置不足，请减少张数或取消未完成的任务',409)
   if(ref)addRef(id,ref)
   try{run("INSERT INTO jobs VALUES(?,?,?,?,?,0,?,'queued',?,?,'',?,?)",id,title,prompt,fmt,total,parseInt(random(6),16),now(),now(),idea,ref?1:0)}catch(e){if(ref)removeRef(id);throw e}
   return {id}
  }
  const job=one('SELECT * FROM jobs WHERE id=?',plain(d.id,32,32))
  check(job&&!['done','cancelled'].includes(job.state),'任务已结束',409)
  const state={pause:'paused',resume:'queued',cancel:'cancelled'}[action]
  check(typeof state==='string'&&(action==='cancel'||(action==='resume'?['failed','paused']:['running','queued']).includes(job.state)),'请刷新后再试',409)
  run("UPDATE jobs SET state=?,updated=?,issue='' WHERE id=?",state,now(),job.id)
  if(job.state==='running')revoke()
  else if(!active())put('ticket','')
  if(action==='cancel'&&job.ref)removeRef(job.id)
  return {ok:true}
 }
 const leaseOK=t=>active()&&equal(get('lease'),hash(t))
 function auth(t){
  check(leaseOK(t),'任务已暂停或连接已过期',401)
  if(+get('leaseUntil')-now()<14*minute)put('leaseUntil',now()+15*minute)
 }
 // The authenticated dispatcher may add already confirmed jobs to a warm worker. Never wait for arrivals.
 function includeQueued(){
  const last=one("SELECT max(rowid) n FROM jobs WHERE state='queued'").n
  if(last&&last>Number(get('ceiling')||0))put('ceiling',last)
 }
 function next(){
  let j=one("SELECT * FROM jobs WHERE state='running'")
  if(!j){
   j=one("SELECT * FROM jobs WHERE state='queued' AND rowid<=? ORDER BY rowid LIMIT 1",+get('ceiling'))
   if(!j){revoke();return {state:'idle'}}
   run("UPDATE jobs SET state='running',updated=? WHERE id=?",now(),j.id)
  }
  const [width,height]=formats[j.fmt]
  return {state:'running',job:{id:j.id,idx:j.done,width,height,prompt:j.prompt,seed:j.seed+j.done,ref:j.ref?fs.readFileSync(assets+j.id+'.ref.jpg').toString('base64'):null}}
 }
 async function api(cmd,req,ip){
  check(req.method==='POST'&&!req.headers.origin,'请求方式错误',403)
  const t=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'')?.[1]
  const dispatcher=cmd==='dispatch'&&t&&equal(hash(t),process.env.SYNC_SHA)
  if(dispatcher){
   if(now()-minuteStart>=minute){minuteStart=now();minuteCount=0}
   check(++minuteCount<=120,'操作太频繁，请稍后再试',429)
  }else limit('render',ip,120,minute)
  check(t,'未授权',401)
  recover()
  if(cmd==='dispatch'){
   check(dispatcher,'未授权',401)
   dispatched=now()
   const note={capacity:'L4 暂不可用，稍后重试',busy:'已有 GPU 在运行，本批等待中',auth:'请在服务器更新 Colab 授权',plugin:'调度连接异常，请检查服务器',approval:'Colab 需要你确认授权',release:'正在核对 GPU 释放情况',setup:'正在申请 L4',running:'L4 正在处理队列',account:'请检查 Colab 订阅和算力额度'}[req.headers['x-health']]
   notice=typeof note==='string'?note:''
   if(req.headers['x-include-queued']==='1'&&(active()||get('ticket')))includeQueued()
   if(active())return {v:1,state:'running'}
   const waiting=jobs()
   if(!waiting){if(get('ticket'))revoke();return {v:1,state:'idle'}}
   if(!get('ticket')||+get('ticketUntil')<now()+5*minute){
    put('ticket',random(32));put('ticketUntil',now()+95*minute)
    put('ceiling',one('SELECT MAX(rowid) n FROM jobs').n)
   }
   return {v:1,state:'ready',ticket:get('ticket'),expires:+get('ticketUntil')}
  }
  if(cmd==='open'){
   check(!active()&&equal(t,get('ticket'))&&+get('ticketUntil')>now(),'调度过期',401)
   const lease=random(32)
   put('ticket','');put('lease',hash(lease));put('leaseUntil',now()+15*minute)
   return {...next(),lease}
  }
  auth(t)
  if(cmd==='next')return next()
  if(cmd==='heartbeat')return {ok:true}
  if(cmd==='fail'){
   const issue={setup:'模型或环境加载失败',render:'出图失败',upload:'回传失败，请检查容量',timeout:'运行已超时'}[req.headers['x-stage']]
   run("UPDATE jobs SET state='failed',issue=?,updated=? WHERE state='running'",typeof issue==='string'?issue:'已中断',now())
   revoke();return {ok:true}
  }
  check(cmd==='result','未找到',404)
  const id=plain(req.headers['x-job'],32,32),idx=Number(req.headers['x-index'])
  check(Number.isSafeInteger(idx)&&idx>=0&&req.headers['content-type']==='image/png')
  const bytes=await body(req,8*1024**2)
  auth(t)
  const digest=hash(bytes),stored=one('SELECT digest FROM outputs WHERE job=? AND idx=?',id,idx)
  if(stored){check(stored.digest===digest,'重复回传冲突',409);return {digest}}
  const job=one("SELECT id,done,total,fmt,title,idea FROM jobs WHERE id=? AND state='running' AND done=?",id,idx)
  check(job,'任务进度已变化',409)
  const [w,h]=formats[job.fmt]
  check(bytes.length>32&&bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&bytes.readUInt32BE(16)===w&&bytes.readUInt32BE(20)===h,'成图格式或尺寸不符')
  await addArt(bytes,job.title+' · '+(idx+1),null,true,art=>{
   auth(t)
   const done=idx+1===job.total
   check(run("UPDATE jobs SET done=done+1,state=?,updated=? WHERE id=? AND state='running' AND done=?",done?'done':'running',now(),id,idx).changes,'任务进度已变化',409)
   run('INSERT INTO outputs VALUES(?,?,?,?)',id,idx,art,digest)
   if(done&&job.idea)run("UPDATE feedback SET status='done' WHERE id=? AND status='selected'",job.idea)
  },digest)
  // Piggyback the next seed and index only within this same job. Older workers still call next.
  if(req.headers['x-progress']==='1'&&idx+1<job.total){
   const current=one("SELECT seed,done FROM jobs WHERE id=? AND state='running' AND done=?",id,idx+1)
   if(current)return {digest,advance:{idx:current.done,seed:current.seed+current.done}}
  }
  return {digest}
 }
 return {manage,info,api}
}
