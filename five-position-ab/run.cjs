const fs=require('fs'),vm=require('vm'),os=require('os'),assert=require('assert/strict')
os.setPriority(0,os.constants.priority.PRIORITY_LOW)
globalThis.self=globalThis
const source=f=>require('child_process').execFileSync('git',['-C',process.argv[2],'show','50b20b209089b246cc66605b28d64e8b73b92515:app/'+f+'.js'],{encoding:'utf8'})
const run=s=>vm.runInThisContext(s)
run(source('dsp'));run(source('calmath'))
self.__app={LAYOUTS:CinemaDSP.LAYOUTS,clamp:(x,l,h)=>Math.max(l,Math.min(x,h)),LBL:['L','R','C','LFE','Ls','Rs','Lb','Rb'],chList:()=>CinemaDSP.LAYOUTS[self.__app.D.dsp.layout]}
run(source('calui').replace('hp:+c.art.hp||40','hp:globalThis.hp[k]').replace('R=compute();return R};','R=compute();return R}; window.renderAB=p=>{p=DSP.normPreset(p);if(protOn())p.safeBoost=true;const fir=calCore(p);p.suono=2;return {p,fir}};'))
const api=run(fs.readFileSync('response.js','utf8').replace('a.errors.push(m-', 'curve.push([a.k,f,m,R.ch[a.k].target[i]]);a.errors.push(m-')+';RCResponse')
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length,fmt=x=>+x.toFixed(5)
function test([flag,front,sur,lr,center,rear,fold=0]){
const {M,c,p}=structuredClone(require('./five.json'))
M.sb=!!flag;globalThis.hp=[lr,lr,center,0,rear,rear]
for(const g of Object.values(c.groups)){g.base='music';g.pts=CinemaCal.targetPts('music')}
c.bm.xover=front;c.bmx={fr:front,c:front,sur}
let hold=M.positions[fold-1];if(fold)M.positions[fold-1]=null;if(fold===1)c.firstWeight=1
Object.assign(p,{bassSup:[],bassMimo:false,artch:null,subs:{n:1,list:[]},subOwn:0,limiter:{...p.limiter,on:false,auto:false},tetto:true})
self.__app.D={dsp:{layout:M.layout}}
const R=self.provaCalcolo(M,c),z=self.renderAB(p)
globalThis.curve=[]
const r=api.evaluate(hold?{...M,positions:[hold]}:M,c,R,z.p,z.fir,{groups:['fr','c','sur'],values:c.bmx},CinemaDSP,CinemaCal.GRID)
const metric=k=>fmt(avg(r.metrics.map(m=>m[k])))
assert.deepEqual([0,1,2,4,5].map(i=>z.p.ch[i].xo),[front,front,front,sur,sur]);assert.equal(z.p.bassSup.length,5);assert(z.p.bassMimo)
let band=curve.filter(([k,f])=>k<2&&f>=75&&f<=102)
return {key:[flag,front,sur,lr,center,rear,fold],shape:metric('shape'),spread:metric('spread'),reserve:r.reserve,autoReserve:CinemaDSP.headroomDb({...z.p,upmix:"auto",limiter:{...z.p.limiter,auto:true}},{layout:M.layout,fs:M.fs,fir:z.fir}),band:fmt(Math.sqrt(avg(band.map(([k,f,y,t])=>(y-t)**2)))),support:z.p.bassSup,sub:z.p.subs.list,curve}
}
for(const key of (process.argv[3]?JSON.parse(process.argv[3]):[0,1].flatMap(i=>[0,1,2,3,4,5].map(j=>[i,120,80,40,60,80,j]).concat([[i,120,80,40,40,40]])))){
const r=test(key);fs.writeFileSync(r.key.join('_')+'.json',JSON.stringify(r))
console.log(r.key.join('_'),r.shape,r.spread,r.reserve,r.band)
}


