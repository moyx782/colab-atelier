'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm')
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gallery-flow-'))
const approved='https://test.bilibili.com'
process.env.TOY_ALLOWED_ORIGIN=approved
process.env.GALLERY_URL='https://example.org/gallery/demo/'
process.env.TOY_AUDIENCE='toy:123'
process.env.GALLERY_DATA=dir
const source=path.join(__dirname,'../services/gallery/server.cjs')
const src=fs.readFileSync(source,'utf-8')


const temp=new (require('node:module').Module)(source)
temp.filename=source;temp.paths=require("module")._nodeModulePaths(path.dirname(source))
temp._compile(src+'\nmodule.exports={run,one,api,admin,toyBridge,db,now,day,hash,worker,handle}',source)
const {run,one,api,admin,toyBridge,db,now,day,hash}=temp.exports
const art='a'.repeat(32)
run('INSERT INTO art VALUES(?,?,?,?,?,?,?)',art,'画作',512,512,1,null,now())
run("INSERT INTO feedback(id,uid,art,body,status,kind,created) VALUES('a','2',?,'一只猫在看一本书','pending','idea',?)",art,now())
run("INSERT INTO feedback(id,uid,art,body,status,kind,stars,created) VALUES('b','3',?,'喜欢配色','pending','review',5,?)",art,now())
const url='https://example.org/gallery/demo/api/toy/'
const calls=[]
let proof
async function request(u,v){
 assert(u.startsWith(url))
 assert.equal(v.credentials,'omit')
 const op=u.slice(url.length)
 calls.push(op)
 const req=require('node:stream').Readable.from([Buffer.from(v.body)])
 req.headers={'content-type':v.headers['Content-Type'],origin:approved,authorization:v.headers.Authorization,'x-real-ip':'mock'}
 req.method=v.method
 try{
  const data=await api('toy/'+op,req,{setHeader(){}})
  return {status:200,ok:true,json:async()=>data}
 }catch(e){if(!e.http)throw e; return {status:e.http,ok:false,json:async()=>({error:e.message})}}
}
class Stub {
 constructor(t){this.tag=t;this.children=[];this.textContent='';this.value='';this.hidden=false}
 append(...xs){this.children.push(...xs)}
 prepend(el){el.parent=this;this.children.unshift(el)}
 remove(){this.parent.children=this.parent.children.filter(x=>x!==this)}
 scrollIntoView(){}
 setAttribute(k,v){this[k]=v}
 replaceChildren(...xs){this.children=xs}
 showModal(){this.open=true}
 close(){this.open=false;this.onclose?.()}
 all(){return [this,...this.children.flatMap(el=>el.all())]}
}
const read=f=>fs.readFileSync(path.join(__dirname,'../integrations',f),'utf8')
function create(mode,which='toy-owner'){
 const nodes=new Map(),buttons=Array.from({length:4},()=>new Stub('button')),stored={}
 const get=id=>{if(!nodes.has(id))nodes.set(id,new Stub(id));return nodes.get(id)}
 let relation=0
 const sdk={isSupport:async()=>true,getAuthorRelation:async()=>{relation++;return mode==='out'?{status:'unauthorized'}:{status:'ok',data:{isFollowing:mode==='following'}}},getCloudStorage:async()=>{if(mode==='out')throw Error();return stored},setCloudStorage:async d=>Object.assign(stored,d)}
 sdk.getIdentityToken=async()=>{if(mode==='out')throw Error();return {token:proof}}
 const document={getElementById:get,querySelectorAll:()=>buttons,createElementNS:(_,n)=>new Stub(n),createElement:t=>new Stub(t)}
 const ctx=vm.createContext({window:{toy:sdk,addEventListener(){}},document,crypto:require('node:crypto').webcrypto,AbortSignal,fetch:request,setTimeout,clearTimeout,confirm:()=>true})
 const html=read(which+'/index.html')
 vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],ctx)
 if(which==='toy-owner')vm.runInContext(read(which+'/owner.js'),ctx)
 const find=t=>get('dashboard').all().find(el=>el.textContent===t)
 const click=async t=>{const b=find(t);assert(b,'missing '+t);const future=b.onclick();if(find('确认操作'))await find('确认操作').onclick();await future;assert(!get('adminStatus').textContent.includes('失败'))}
 return {get,stored,find,click,rel:()=>relation}
}
async function main(){
 const {worker,handle}=temp.exports
 admin('mode',{manual:true})
 assert.equal(worker('next',{}).items.length,0)
 assert.equal(worker('result',{id:'a',verdict:'pass'}).ok,false)
 admin('mode',{manual:false})
 assert.equal(worker('next',{}).items.length,2)
 const id='f'.repeat(32)
 run('INSERT INTO art VALUES(?,?,?,?,?,?,?)',id,'待审图',1,1,2,null,now())
 const readImage=k=>handle({url:'/gallery/demo/'+k+'/'+id+'.webp',method:'GET',headers:{}},{setHeader(){}})
 await assert.rejects(readImage('images'),e=>e.http===404)
 await assert.rejects(readImage('private-images'),e=>e.http===401)
 admin('display',{id,live:true,was:2})
 assert.throws(()=>admin('display',{id,live:false,was:2}))
 admin('display',{id,live:false,was:1})
 await assert.rejects(readImage('images'),e=>e.http===404)
 console.log('PASS manual moderation pause, pending art private, stale review blocked, withdrawal')
 const {generateKeyPair,exportJWK,SignJWT}=await import('../services/gallery/node_modules/jose/dist/webapi/index.js')
 const {privateKey,publicKey}=await generateKeyPair('ES256')
 const key={...await exportJWK(publicKey),kid:'local',alg:'ES256',use:'sig'}
 const issuer='https://api.bilibili.com/x/toy'
 globalThis.fetch=async u=>{assert.equal(String(u),issuer+'/open/identity/jwks');return Response.json({keys:[key]})}
 const sign=(aud='toy:123',ttl='5m')=>new SignJWT({}).setProtectedHeader({alg:'ES256',kid:'local'}).setIssuer(issuer).setAudience(aud).setSubject('fixture').setExpirationTime(ttl).sign(privateKey)
 proof=await sign()
 const {verifyIdentity}=await import('../services/gallery/auth/verify.mjs')
 assert.equal(await verifyIdentity(proof),'fixture')
 await assert.rejects(verifyIdentity(await sign('toy:other')))
 await assert.rejects(verifyIdentity(await sign(undefined,1)))
 await assert.rejects(verifyIdentity('invalid'))
 console.log('PASS local ES256 signature, audience and expiry checks')
 for(const ver of ['toy','toy-owner']){
  for(const mode of ['out','nonfollower','following']){
   const user=create(mode,ver)
   await user.get('save').onclick()
   assert.equal(user.get('receipt').hidden,mode!=='following')
   if(mode==='following'){
    const card=user.stored.galleryCard;assert.match(card,/^TY-[A-F0-9]{16}$/)
    await user.get('save').onclick();assert.equal(user.stored.galleryCard,card)
   }else assert.equal(user.stored.galleryCard,undefined)
  }
 }
 assert.equal(calls.length,0)
 console.log('PASS both visitor forms: signed out, non-follower, follower, stable card, no automatic submission')
 const out=create('out');await out.get('pair').onclick();assert.equal(calls.length,0)
 const follower=create('following')
 await follower.get('save').onclick()
 const card=follower.stored.galleryCard
 await follower.get('request').onclick();await follower.get('request').onclick()
 const requests=admin('requests',{})
 assert.equal(requests.length,1)
 assert.equal(requests[0].suffix,card.slice(-8))
 assert(!JSON.stringify(requests).includes(card))
 const unpaired=create('following')
 await unpaired.get('pair').onclick();await unpaired.click('我已确认，进入管理');assert(!unpaired.find('登记与邀请'))
 unpaired.get('dismiss').onclick()
 const author=create('nonfollower'),{get,find,click}=author
 get('studio').onclick();await get('pair').onclick()
 const code=get('dashboard').children[0].textContent
 assert.match(code,/^[A-F0-9]{4} [A-F0-9]{4} [A-F0-9]{4}$/)
 toyBridge.manage('approve',{code})
 await click('我已确认，进入管理')
 await click('采纳构想');await click('展示评价')
 assert.equal(one("SELECT status FROM feedback WHERE id='a'").status,'selected')
 assert.equal(one("SELECT status FROM feedback WHERE id='b'").status,'shown')
 await click('登记与邀请')
 assert(find('待核验登记卡 · 1'))
 const [uid,ticket]=get('dashboard').all().filter(z=>z.tag==='input')
 uid.value='42';ticket.value=card
 await click('生成一次性邀请')
 const inv=get('dashboard').all().find(z=>z.tag==='code')
 assert(inv);assert.equal(hash(inv.textContent),one("SELECT digest FROM invites WHERE uid='42'").digest)
 assert.equal(admin('requests',{}).length,0)
 await click('撤销邀请')
 assert.equal(admin('inbox',{}).invites.length,0)
 await click('断开设备')
 assert.equal(toyBridge.manage('status').expires,0)
 assert.equal(author.rel(),0)
 console.log('PASS anonymous opt-in, duplicate suppression, private list, unpaired denial, author without follow, moderation, invite, revoke and disconnect')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});process.exit(process.exitCode||0)})
