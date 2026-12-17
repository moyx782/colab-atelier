'use strict'
module.exports = function({deviceAccess,hash,equal,origin}){
async function owner(req){
 return !!deviceAccess.current(req)||await originalOwner(req)
}
async function originalOwner(req){
 const cookie=(req.headers.cookie||'').split(/;\s*/).filter(p=>/^__Host-ah_(sso_)?session=/.test(p)).join('; ')
 if(!cookie)return false
 const r=await fetch(process.env.ARTIFACT_AUTH_URL||'http://127.0.0.1:4300/api/auth/me',{headers:{cookie,'X-Forwarded-Host':new URL(origin).host,'X-Forwarded-Proto':'https'},redirect:'error',signal:AbortSignal.timeout(5000)})
 if(!r.ok)return false
 const u=(await r.json()).user
 return !!u?.id&&equal(hash(u.id),process.env.OWNER_SHA)
}
 return {owner,originalOwner}
}
