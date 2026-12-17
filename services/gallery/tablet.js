'use strict'
const s=document.getElementById('pairState'),digits=document.getElementById('digits')
async function post(op){
 const r=await fetch('api/device/'+op,{method:'POST',body:'{}',headers:{'Content-Type':'application/json','X-Gallery':'1'},cache:'no-store',redirect:'error'})
 if(!r.ok)throw Error('无法配对')
 return r.json()
}
async function pair(){
 try{
  const a=await post('start')
  digits.textContent=a.code.match(/.{4}/g).join(' ')
  s.textContent='正在等待本机授权，配对码 3 分钟内有效。'
  for(let i=0;i<60;i++){
   await new Promise(done=>setTimeout(done,3000))
   const d=await post('claim')
   if(d.ok){digits.textContent='';s.textContent='已记住此设备';location.replace('manage');return}
  }
 }catch{}
 digits.textContent='';s.textContent='本次配对未完成，请重新打开后台登录。'
}
pair()
