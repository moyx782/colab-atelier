'use strict'
module.exports = function({root,fs,now,db,sharp,check,fail,hash,one,run}){
const assets=root+'/assets/'
// Assets are immutable. Reconcile directory membership on every write, including same-tick
// add/remove races. Recheck sizes every 10 minutes and on restart or transaction rollback.
const sizes=new Map()
let audit=0
function assetUsage(){
 if(now()>=audit){sizes.clear();audit=now()+600000}
 const files=fs.readdirSync(assets)
 let total=0
 for(const f of files){
  if(!sizes.has(f))sizes.set(f,fs.statSync(assets+f).size)
  total+=sizes.get(f)
 }
 if(files.length!==sizes.size){
  const present=new Set(files)
  for(const f of sizes.keys())if(!present.has(f))sizes.delete(f)
 }
 return total
}
function writeAsset(name,bytes){
 fs.writeFileSync(assets+name,bytes,{flag:'wx'})
 sizes.set(name,bytes.length)
}
function addRef(id,bytes){
 check(assetUsage()+bytes.length<=256*1024**2,'空间不足',507)
 writeAsset(id+'.ref.jpg',bytes)
}
function removeRef(id){
 fs.rmSync(assets+id+'.ref.jpg',{force:true});sizes.delete(id+'.ref.jpg')
}
let uploading=false
async function addArt(bytes,title,linked=null,draft=false,commit=null,digest=null){
 check(!uploading,'另一张图正在处理，请稍后重试',commit?503:409)
 uploading=true
 try{
  const id=(digest||hash(bytes)).slice(0,32)
  check(!one('SELECT id FROM art WHERE id=?',id),'这张图已存在',409)
  if(linked)check(one("SELECT id FROM feedback WHERE id=? AND kind='idea' AND status='selected'",linked),'请选择已采纳的构想',409)
  check(assetUsage()+(commit?bytes.length:0)<256*1024**2&&one('SELECT count(*) n FROM art').n<400,'画廊已达容量上限',507)
  const im=sharp(bytes,{limitInputPixels:18000000,failOn:'error'})
  let m;try{m=await im.metadata()}catch{fail(400,'无法识别图片')}
  check(['png','jpeg','webp'].includes(m.format)&&!m.pages&&m.width&&m.height,'请上传单张 PNG、JPEG 或 WebP 图片')
  const big=await im.clone().rotate().resize({width:1920,height:1920,fit:'inside',withoutEnlargement:true}).webp({quality:92}).toBuffer({resolveWithObject:true})
  const small=await im.clone().rotate().resize({width:640,height:720,fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer()
  const extra=(commit?bytes.length:0)+big.data.length+small.length
  check(assetUsage()+extra<=256*1024**2&&one('SELECT count(*) n FROM art').n<400,'画廊已达容量上限',507)
  const written=[]
  const save=(ext,data)=>{writeAsset(id+ext,data);written.push(id+ext)}
  db.exec('BEGIN IMMEDIATE')
  try{
   save('.webp',big.data);save('-s.webp',small)
   if(commit)save('.source.png',bytes)
   if(linked)check(run("UPDATE feedback SET status='done' WHERE id=? AND status='selected'",linked).changes,'构想已更改',409)
   run('INSERT INTO art VALUES(?,?,?,?,?,?,?)',id,title,big.info.width,big.info.height,draft?2:1,linked,now())
   if(commit)commit(id)
   db.exec('COMMIT')
  }catch(e){
   db.exec('ROLLBACK')
   audit=0
   for(const file of written)fs.rmSync(assets+file,{force:true})
   throw e
  }
  return {id}
 }finally{uploading=false}
}

 return {assets,assetUsage,addRef,removeRef,addArt}
}
