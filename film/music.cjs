// Original quiet instrumental at 80 BPM. Each chapter lasts four bars.
const fs=require('node:fs'), sr=48000, n=96*sr, left=new Float32Array(n),right=new Float32Array(n)
const pi2=2*Math.PI, sin=Math.sin, exp=Math.exp
function note(at,key,dur,volume,pan,voice){
 const omega=pi2*440*2**((key-69)/12),offset=Math.floor(at*sr)
 const l=volume*Math.sqrt(1-pan),r=volume*Math.sqrt(pan)
 for(let i=0;i<sr*dur&&i+offset<n;i++){
  const t=i/sr,p=omega*t
  let y
  if(voice==='glass')y=(1-exp(-t*96))*(sin(p)*exp(-2*t)+.28*sin(p*2.001)*exp(-3*t)+.15*sin(p*3.002)*exp(-5*t))
  if(voice==='cloud')y=(sin(p)+.41*sin(p*1.0025)+.1*sin(p*2))*(1-exp(-2.5*t))*exp(-.4*t)
  if(voice==='low')y=(sin(p)+.17*sin(p*2))*(1-exp(-12*t))*exp(-t)
  if(voice==='soft')y=sin(300*t+13*(1-exp(-32*t)))*exp(-14*t)*(1-exp(-360*t))
  y*=Math.min(1,(dur-t)*2.8)
  left[i+offset]+=l*y;right[i+offset]+=r*y
 }
}
const chords=[[38,57,61,64,66],[45,56,59,61,64],[42,57,61,64,68],[40,56,59,62,66],
              [38,54,57,61,64],[37,56,59,61,64],[35,54,57,61,62],[40,56,59,62,66]]
const arps=[[1,3,4,2],[4,2,3,1],[2,4,2,3],[3,1,4,2]]
for(let i=0;i<32;i++){
 const at=i*3,ch=i===31?chords[0]:chords[i%8],arp=arps[Math.floor(i/4)%4]
 for(let k=1;k<=4;k++)note(at+.03*k,ch[k],5.3,.046,[0,.18,.7,.35,.84][k],'cloud')
 note(at,ch[0],3.1,.123,.49,'low')
 for(let k=0;k<4;k++){
  if((i<4||i>=28)&&k%2)continue
  const pitch=ch[arp[k]]+12
  const when=at+[0,.75,1.125,2.25][k]
  note(when,pitch,2.2,k===0?.095:.053,k%2?.72:.35,'glass')
  note(when+.5625,pitch,1.9,.018,k%2?.31:.65,'glass')
 }
 if(i>3&&i<28){note(at,0,.5,.095,.5,'soft');note(at+1.5,0,.5,.062,.5,'soft')}
}
let out=Buffer.alloc(n*4)
for(let i=0;i<n;i++){
 const v=32766*Math.min(1,i/(.45*sr),(n-i)/(2.3*sr))
 out.writeInt16LE(Math.round(v*Math.tanh(left[i])),i*4)
 out.writeInt16LE(Math.round(v*Math.tanh(right[i])),i*4+2)
}
process.stdout.write(out)
