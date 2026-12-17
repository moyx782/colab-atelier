// Camera and layout in a 1600 × 900 design space. Original illustrations stay undistorted.
const fs=require("node:fs"), {once}=require("node:events"), {createCanvas,loadImage}=require("@napi-rs/canvas")
const script=require("./script.json")
const W=1920,H=1080,FPS=24, cv=createCanvas(W,H), c=cv.getContext("2d")
const ink="#0a1d27",deep="#102d39",dark="#112f3b",paper="#f6f4e9",mint="#79f4d6",amber="#ffad56",smoke="#abc5cb"
let first,second,t=0,local=0,idx=0
const clamp=x=>Math.min(1,Math.max(0,x)),ease=x=>1-(1-clamp(x))**3,sw=x=>.5-.5*Math.cos(Math.PI*clamp(x))
function text(s,x,y,px,color=paper,weight=500,align="left",face="Hiragino Sans GB"){
 c.font=weight+' '+px+'px "'+face+'", "Heiti SC", sans-serif'
 c.fillStyle=color;c.textAlign=align;c.textBaseline="middle";c.fillText(String(s),x,y)
}
const mono=(s,x,y,px=20,col=smoke,a="left")=>text(s,x,y,px,col,500,a,"Menlo")
function rect(x,y,w,h,k,fill,border,width=1){
 c.beginPath();c.roundRect(x,y,w,h,k)
 if(fill){c.fillStyle=fill;c.fill()}
 if(border){c.lineWidth=width;c.strokeStyle=border;c.stroke()}
}
function line(x,y,X,Y,col,w=2){c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.strokeStyle=col;c.lineWidth=w;c.stroke()}
function circle(x,y,r,col,stroke,w=2){
 c.beginPath();c.arc(x,y,r,0,Math.PI*2)
 if(col){c.fillStyle=col;c.fill()}
 if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke()}
}
function block(at,draw,dx=0,dy=30){
 c.save();const a=ease((local-at)/.72)
 c.globalAlpha*=a;c.translate(dx*(1-a),dy*(1-a));draw();c.restore()
}
function grad(x,y,X,Y,...colors){
 let g=c.createLinearGradient(x,y,X,Y);colors.forEach((co,i)=>g.addColorStop(i/(colors.length-1),co));return g
}
function photo(img,x,y,w,h,r=0,pos=.5,zoom=1){
 c.save();rect(x,y,w,h,r);c.clip()
 const z=Math.max(w/img.width,h/img.height)*zoom,ww=img.width*z,hh=img.height*z
 c.drawImage(img,x+(w-ww)*pos,y+(h-hh)*.4,ww,hh)
 c.restore()
}
function glow(x,y,r,col){
 const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,"#0c253000");rect(x-r,y-r,2*r,2*r,0,g)
}
function grid(){
 rect(0,0,1600,900,0,ink)
 glow(1270,180,880,"#196271bf")
 for(let x=48;x<1600;x+=56)for(let y=36;y<900;y+=56)circle(x,y,1,"#9cf3ec20")
 for(let i=0;i<9;i++){
  c.beginPath();c.moveTo(0,660+i*17)
  c.bezierCurveTo(680,420+i*15,1020,1130+i*15,1650,455+20*i+16*Math.sin(t*.32+i*.1))
  c.strokeStyle="#80dfc321";c.lineWidth=1;c.stroke()
 }
}
function brand(){
 c.save();c.translate(88,74)
 circle(0,0,16,null,mint,3);line(-25,4,24,-4,mint,2);circle(4,-1,5,amber)
 mono("COLAB  /  ATELIER",39,0,20,paper)
 c.restore()
 mono('0'+(idx+1)+'   /   08',1515,74,21,paper,"right")
}
function heading(k,title){
 block(.05,()=>{mono(k,90,165,22,mint);text(title,88,241,58,paper,700)},0,16)
}
function footer(){
 if(process.env.POSTER||process.env.CLEAN)return
 const caption=script[idx][1][Math.min(2,Math.floor(local/4))][0]
 rect(0,711,1600,189,0,grad(0,711,0,900,"#07182200","#071822de","#071822"))
 const opacity=clamp(Math.min((local%4)/.16,(4-local%4)/.14))
 c.save();c.globalAlpha*=opacity;text(caption,800,808,34,paper,600,'center');c.restore()
 for(let i=0;i<8;i++){
  const x=87+i*180
  line(x,866,x+166,866,"#ffffff31",3)
  if(i<=idx)line(x,866,x+166*(i===idx?local/12:1),866,mint,3)
 }
}
function route(x,y,X,Y,p,col=mint){
 const cx=x+p*(X-x),cy=y+p*(Y-y)
 line(x,y,X,Y,"#ffffff26",3);line(x,y,cx,cy,col,3)
 circle(cx,cy,12,col+"38");circle(cx,cy,5,paper)
}
function label(s,x,y,w,fg=mint,bg="#133e45"){
 rect(x,y,w,46,23,bg)
 text(s,x+w/2,y+23,21,fg,600,'center')
}
function hero(){
 photo(first,0,0,1600,900,0,.65,1.015+.05*sw(local/12))
 rect(0,0,1600,900,0,grad(0,0,1100,0,"#061924ed","#082333b4","#10283b00"))
 rect(0,0,1600,172,0,grad(0,0,0,172,"#06192496","#06192400"))
 block(.12,()=>{
  mono('01    /    ON-DEMAND GPU',91,260,22,mint)
  text("Google Colab",82,362,104,paper,750,'left','Avenir Next')
  text("按需开工的画室",84,475,84,paper,700)
 },-35,0)
 block(1.15,()=>{
  line(92,563,176,563,amber,6);text('一块 L4   ·   两张插画   ·   画完释放',201,565,31,paper,600)
 })
}
function blueprint(){
 heading('02    /    ARCHITECTURE','三个地方，各做一件事')
 const items=[['平板工作室','提交与审核','PWA'],['常驻服务器','队列与调度','VPS'],['Google Colab','按批绘画','L4']]
 for(let j=0;j<3;j++){
  let x=307+j*490
  if(j<2)route(x+113,448,x+364,448,clamp((local-1.5-j*3.2)/1.6))
  block(j*2.65+.32,()=>{
   const col=[paper,mint,amber][j]
   circle(x,450,108,'#0e2834',col+'58')
   if(j===0){rect(x-44,387,88,126,12,null,col,4);circle(x,501,3,col);line(x-29,413,x+23,413,mint,3);line(x-29,428,x+6,428,mint,3);line(x-29,443,x+15,443,mint,3)}
   if(j===1){for(let k=0;k<3;k++){rect(x-58,396+k*40,116,29,6,null,col,3);circle(x+40,410+k*40,4,k===1?amber:mint)}}
   if(j===2){rect(x-50,398,100,100,13,null,col,4);for(let k=0;k<5;k++)for(let d of [-1,1]){
    line(x-32+k*16,448+d*54,x-32+k*16,448+d*66,col,3)
    line(x+d*54,416+k*16,x+d*66,416+k*16,col,3)}
    mono("L4",x,448,40,col,'center')}
   text(items[j][0],x,617,39,col,700,'center')
   text(items[j][1],x,677,28,smoke,500,'center')
  })
 }
}
function tablet(){
 block(.15,()=>{
  rect(86,142,620,578,42,paper)
  text('新建绘画',132,208,36,ink,700);mono('01 / 01',648,207,20,'#536772','right')
  line(130,257,658,257,'#ced4cb')
  text('画面描述',132,303,23,'#536772',600)
  const s='云海之上，戴着护目镜的领航员，红围巾被晨风吹起。'
  const m=s.slice(0,Math.floor(sw(local/3.5)*s.length))
  text(m.slice(0,16),132,356,30,ink,600)
  text(m.slice(16),132,405,30,ink,600)
  label('横幅  1344 × 768',132,480,231,'#0e514b','#cce8df')
  label('2 张',377,480,91,ink,'#e5e6dd')
  const ok=local>8.7
  rect(131,580,530,88,20,ok?'#1b675f':ink)
  text(ok?'已加入待生成':'确认加入队列',395,624,29,paper,700,'center')
  if(local>8.55&&local<9.35)circle(395,624,(local-8.55)*86,null,"#88f2d4b0",4)
 })
 block(.25,()=>{photo(second,762,142,744,578,42,.77);label("生成结果预览",793,182,182,paper,"#0c293bd9")},75,0)
}
function poll(){
 heading('04    /    SCHEDULER','先查队列，再申请算力')
 const p=clamp((local-1)/6.9)
 circle(397,505,185,"#0c2732","#41616b",2)
 for(let k=0;k<60;k++){
  const a=k/30*Math.PI-Math.PI*.5,r=k%5===0?150:161
  line(397+r*Math.cos(a),505+r*Math.sin(a),397+173*Math.cos(a),505+173*Math.sin(a),k/60<p?mint:'#48626b',4)
 }
 mono('≈ 60 s',397,491,57,paper,'center');text("检查间隔",397,559,24,smoke,500,'center')
 block(.5,()=>{
  mono("LOCAL QUEUE",736,371,24,smoke)
  let yes=local>=7.8
  text(yes?"发现新任务":"当前没有任务",730,455,59,yes?amber:paper,700)
  line(735,527,1479,527,"#9cb7bb70",2)
  text(yes?"核对授权、订阅和 L4 资格":"不请求 Google，不占用 GPU",734,599,34,mint,600)
  if(yes)route(737,667,1435,667,ease((local-7.8)/3),amber)
 })
}
function batches(){
 heading('05    /    BATCH INFERENCE','同一批图，只加载一次模型')
 const a=sw((local-.6)/3.7),b=sw((local-4.3)/1.5),d=sw((local-5.8)/1.3)
 const bars=[[90,753,'环境与模型',a,mint],[853,304,'第 1 张',b,amber],[1168,335,'第 2 张',d,amber]]
 bars.forEach(([x,w,s,p,col])=>{
  rect(x,350,w,124,16,"#193946")
  if(p>.01)rect(x,350,w*p,124,16,col)
  text(s,x+26,412,31,paper,700);c.save();rect(x,350,w*p,124,16);c.clip();text(s,x+26,412,31,ink,700);c.restore()
 })
 block(4.6,()=>{
  text("参数不变，种子递增",92,566,34,paper,600)
  mono("SEED   N   →   N + 1",1497,566,28,amber,'right')
 })
 block(7.55,()=>{
  for(let j=0;j<8;j++){
   const x=92+96*j
   rect(x,634,79,62,12,j<2?amber:'#143340',j<2?null:'#5c7a83')
   mono('0'+(j+1),x+40,666,22,j<2?ink:smoke,'center')
  }
  text("本次 2 张   /   默认 8 张",1497,668,30,smoke,500,'right')
 })
}
function proof(){
 heading('06    /    INTEGRITY','原图逐张回传，逐张校验')
 ;[first,second].forEach((img,j)=>{
  const x=86+j*733
  block(.22+1.35*j,()=>{
   photo(img,x,301,694,397,21,.65,1+.02*sw(local/12))
   rect(x+17,319,63,43,12,'#08202fdd');mono(j?'B':'A',x+48,342,24,paper,'center')
   const ok=local>4.3+j*.6
   if(ok){rect(x+18,625,319,55,11,'#071f2ce8');circle(x+46,653,7,mint);mono((j?'ABAD1479':'38960C50')+'    SHA-256 OK',x+67,653,20,mint)}
  },20,0)
 })
}
function stats(){
 heading('07    /    FIELD TEST','这次实测，时间花在了哪里？')
 const cards=[['03′06″','申请到首图','准备环境与首次绘画'],['23 s','两张图的间隔','复用同一台 L4'],['5 s','末图到确认释放','临时监控接手收尾']]
 cards.forEach(([number,caption,desc],j)=>{
  let x=92+j*486
  block(.55+j*3.35,()=>{
   line(x,343,x+430,343,j===2?amber:mint,3)
   text(number,x,443,93,j===2?amber:mint,700,'left','Avenir Next')
   text(caption,x,553,35,paper,600);text(desc,x,619,25,smoke,500)
  })
 })
 mono("01 RUN   /   1344 × 768   /   2 PNG",92,709,20,smoke)
 text('单次记录，实际用时因资源而异',1508,709,22,smoke,500,'right')
}
function end(){
 photo(second,0,0,1600,900,0,.67,1.055-.05*sw(local/12))
 rect(0,0,1600,900,0,grad(0,0,1200,0,"#061a27fc","#061b29c4","#071c2600"))
 rect(0,0,1600,162,0,grad(0,0,0,162,"#081a288e","#071c2600"))
 block(.12,()=>{
  mono("08    /    HUMAN REVIEW",88,249,22,mint)
  text("让算力按需工作",82,360,75,paper,700)
  text("把选择留给人",82,459,75,paper,700)
  line(90,549,194,549,amber,6)
 })
 block(5.9,()=>{
  text("Colab Atelier",87,633,56,mint,750,"left","Avenir Next")
  mono('GITHUB   /   COLAB-ATELIER',90,699,22,paper)
 })
}
const scenes=[hero,blueprint,tablet,poll,batches,proof,stats,end]
function draw(time){
 t=time;idx=Math.min(7,Math.floor(t/12));local=t-idx*12
 c.save();c.scale(W/1600,H/900);c.lineCap='round'
 if(idx>0&&idx<7)grid()
 scenes[idx]();brand();footer()
 if(!process.env.POSTER){
  const edge=Math.min(local,12-local)
  if(edge<.24)rect(0,0,1600,900,0,'rgba(6,23,32,'+(1-sw(edge/.24))+')')
 }
 c.restore()
}
;(async()=>{
 first=await loadImage('../media/pilot-1.png');second=await loadImage('../media/pilot-2.png')
 if(process.env.POSTER){draw(3);fs.writeFileSync('../media/cover.jpg',cv.toBuffer('image/jpeg',93));return}
 if(process.argv[2]){for(let i=0;i<8;i++){draw(i*12+10);fs.writeFileSync(process.argv[2]+'/'+i+'.jpg',cv.toBuffer('image/jpeg',85))}return}
 for(let i=0;i<96*FPS;i++){draw(i/FPS);if(!process.stdout.write(cv.data()))await once(process.stdout,'drain')}
})().catch(err=>{console.error(err);process.exitCode=1})
