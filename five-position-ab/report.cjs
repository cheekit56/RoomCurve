const fs=require('fs'),assert=require('assert/strict')
const get=k=>JSON.parse(fs.readFileSync(k+'.json'))
const names=['L','R','C','LFE','Ls','Rs']
const a=get('0_120_80_40_60_80_0'), b=get('1_120_80_40_60_80_0')
const all=fs.readdirSync('.').filter(x=>/^[01]_.*json$/.test(x)).map(x=>get(x.slice(0,-5)))
const ref=[a,b]
assert.equal(a.curve.length,400)
const labels=['Legacy','3.24 new']
const fmt=x=>x.toFixed(3),avg=a=>a.reduce((x,y)=>x+y,0)/a.length
let csv=['channel,Hz,target_dB,legacy_dB,new_dB,legacy_error_dB,new_error_dB']
a.curve.forEach(([k,f,y,t],i)=>{const [j,g,z,u]=b.curve[i];assert(k===j&&g===f&&t===u);csv.push([names[k],f,t,y,z,y-t,z-t].join(','))})
fs.writeFileSync('curves.csv',csv.join('\n')+'\n')
const x=f=>100+880*Math.log10(f/25),colors=['#1263a5','#ce4b18']
let svg='<svg xmlns="http://www.w3.org/2000/svg" width="1040" height="1200" viewBox="0 0 1040 1200"><rect width="1040" height="1200" fill="#fff"/><g font-family="Arial,sans-serif" font-size="15" fill="#142638">'
const text=(x,y,t,extra='')=>svg+='<text x="'+x+'" y="'+y+'" '+extra+'>'+t+'</text>'
text(45,44,'RoomCurve  •  Five-position prediction relative to Music target','font-size="26" font-weight="bold"')
text(45,74,'5.2   /   120 Hz LCR   /   80 Hz surrounds   /   ART high-pass 40 · 60 · 80 Hz   /   MIMO   /   +6 dB cap')
text(45,103,'Mean dB, P1 weighted twice. Shaded region 75–102 Hz. Zero = target.')
labels.forEach((l,i)=>text(745+105*i,103,l,'fill="'+colors[i]+'" font-weight="bold"'))
const bound=Math.max(12,Math.ceil(Math.max(...ref.flatMap(r=>r.curve.map(([k,f,y,t])=>Math.abs(y-t))))/4)*4)
for(const [i,k] of [0,1,2,4,5].entries()){
 const mid=214+i*207,Y=d=>mid-d*80/bound
 svg+='<rect x="'+x(75)+'" width="'+(x(102)-x(75))+'" y="'+(mid-80)+'" height="160" fill="#fdf1da"/>'
 text(24,mid,names[k],'font-weight="bold" font-size="21"')
 for(let d=-bound;d<=bound;d+=bound/2){
 svg+='<path d="M100 '+Y(d)+'h880" stroke="'+(d?'#dce3e9':'#7a8891')+'"/>'
 text(90,Y(d)+5,d,'text-anchor="end"')}
 for(let f of [25,40,50,63,80,100,125,160,200,250]){
 svg+='<path d="M'+x(f)+' '+(mid-80)+'v160" stroke="#e1e7ea"/>'
 text(x(f),mid+100,f,'text-anchor="middle"')}
 ref.forEach((r,j)=>{svg+='<polyline fill="none" stroke="'+colors[j]+'" stroke-width="2.4" points="'+r.curve.filter(t=>t[0]===k).map(([,f,y,t])=>fmt(x(f))+','+fmt(Y(y-t))).join(' ')+'"/>'})
}
text(45,1183,'Frequency (Hz, log)   ·   Error (dB)   ·   Model output before master, limiter and loudness   ·   No post-EQ microphone sweep')
fs.writeFileSync('curves.svg',svg+'</g></svg>')
const header='new,front,sur,HP_LR,HP_C,HP_sur,heldOut,shape,spread,reserve,LR75_102'
fs.writeFileSync('results.csv',[header,...all.map(r=>[...r.key,r.shape,r.spread,r.reserve,r.band].join(','))].join('\n')+'\n')
for(let flag of [0,1]){
const cv=all.filter(r=>r.key.slice(0,6).join()===[flag,120,80,40,60,80].join()&&r.key[6])
if(cv.length)console.log(flag,cv.length,avg(cv.map(r=>r.shape)))
}
console.log(all.length)
