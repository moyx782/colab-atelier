'use strict'
;(()=>{
 const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true
 const install=document.getElementById('installApp'),help=document.getElementById('appHelp')
 if('serviceWorker' in navigator)navigator.serviceWorker.register('studio-sw.js',{scope:'./manage',updateViaCache:'none'}).catch(()=>{})
 if(standalone){document.title='拾光工作室';return}
 let offer
 install.hidden=false
 window.addEventListener('beforeinstallprompt',ev=>{ev.preventDefault();offer=ev})
 window.addEventListener('appinstalled',()=>{install.hidden=true;help.close()})
 install.onclick=async()=>{
  if(offer){const op=offer;offer=null;try{await op.prompt();return}catch{}}
  help.showModal()
 }
 document.getElementById('closeHelp').onclick=()=>help.close()
})()
