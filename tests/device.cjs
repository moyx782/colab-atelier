'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto')
const root=fs.mkdtempSync(path.join(os.tmpdir(),'gallery-test-'))
let t=Date.now()
const day=86400000
const deps={root,ownerHash:'a'.repeat(64),now:()=>t,check:(ok,msg)=>{if(!ok)throw Error(msg)},random:n=>crypto.randomBytes(n).toString('hex'),hash:s=>crypto.createHash('sha256').update(s).digest('hex'),limit:()=>{}}
const create=require('../services/gallery/devices.cjs'),d=create(deps)
const req={headers:{}},other={headers:{}},res={setHeader(k,headers){assert.equal(k,'Set-Cookie');const line=Array.isArray(headers)?headers[0]:headers;assert(line.includes('HttpOnly; Secure; SameSite=Lax;'));req.headers.cookie=line.split(';')[0]}}
try{
 assert(!d.current(req))
 assert.throws(()=>d.pair('start',req,res,'ip'))
 assert.throws(()=>d.manage('remember',{label:'Chrome'},req,res,false))
 d.local('open')
 const q=d.pair('start',req,res,'ip')
 assert.equal(d.pair('claim',req,res,'ip').ok,false)
 assert.throws(()=>d.local('approve','000000000000'))
 d.local('approve',q.code)
 assert.throws(()=>d.pair('claim',other,res,'ip'))
 const pre=structuredClone(req)
 assert(d.pair('claim',req,res,'ip').ok)
 assert.throws(()=>d.pair('claim',pre,res,'ip'))
 assert(!d.isOpen());assert(d.current(req));assert(!d.current(other))
 assert(create(deps).current(req))
 assert.throws(()=>d.manage('remember',{label:'Chrome'},req,res,false))
 assert.throws(()=>d.manage('forget',{id:d.current(req).id},other,res,false))
 d.manage('forget',{id:d.current(req).id},other,res,true)
 assert(!d.current(req))
 d.manage('remember',{label:'Test 1'},req,res,true)
 t+=120*day+1;assert(!d.current(req))
 d.manage('remember',{label:'Test 2'},req,res,true)
 for(let i=0;i<4;i++){t+=90*day;assert(d.current(req))}
 t+=5*day;assert(!d.current(req))
 d.local('open');const z=d.pair('start',req,res,'ip')
 t+=180001;assert.throws(()=>d.local('approve',z.code))
 console.log('PASS no anonymous enrollment, single use, no replay, trusted after restart, owner-only grant, revocation, idle/absolute expiry')
}finally{fs.rmSync(root,{recursive:true,force:true})}
