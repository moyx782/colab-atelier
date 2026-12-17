import {createRemoteJWKSet, jwtVerify} from 'jose'
const issuer='https://api.bilibili.com/x/toy'
const audience=process.env.TOY_AUDIENCE
const keys=createRemoteJWKSet(new URL(issuer+'/open/identity/jwks'),{
  cacheMaxAge:300000, cooldownDuration:30000, timeoutDuration:5000
})
export async function verifyIdentity(token){
 if(!audience||typeof token!=='string'||token.length<40||token.length>6000)throw Error('Invalid identity')
 const {payload,protectedHeader}=await jwtVerify(token,keys,{
  issuer,audience,algorithms:['ES256'],requiredClaims:['exp','sub','iss','aud']
 })
 if(!protectedHeader.kid||typeof payload.sub!=='string'||!payload.sub||payload.sub.length>512)throw Error('Invalid subject')
 return payload.sub
}
