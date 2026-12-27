// The range control reuses v3.21.0's ampPct and opts.amp; no second gain stage.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const CAL = require('../app/calmath.js'), DSP = require('../app/dsp.js');
const meas = CAL.GRID.map(f => f>60 && f<140 ? 10 : 0);
const opts = { fs:48000,taps:2048,fixedRange:true,maxCut:8,maxBoost:2,intero:true,loSet:true,fmin:45 };
const full = CAL.designFIR(meas,opts);
assert.ok(Math.min(...full.correction)<-3);
for (const p of [0,10,25,50,75,90,100]) {
  const r=CAL.designFIR(meas,{...opts,amp:p/100});
  assert.deepEqual(r.fullGoal,full.fullGoal);
  assert.ok(r.correction.every((v,i)=>Math.abs(v-full.correction[i]*p/100)<1e-8 && v>=-8 && v<=2));
  assert.ok(r.correction.every((v,i)=>CAL.GRID[i]>=opts.fmin || v>=0));
}
assert.deepEqual(CAL.designFIR(meas,{...opts,amp:1}).fir,full.fir);
assert.equal(CAL.designFIR(meas,{...opts,amp:0}).fir[0],1);

// Keep official PEQ-gain semantics, including deep-bass protection.
const pOpts={...opts,intero:false}, peq=CAL.autoPEQ(meas,pOpts);
assert.ok(peq.filters.length);
for(const p of [0,25,50,75,100]){
  const r=CAL.autoPEQ(meas,{...pOpts,amp:p/100});
  assert.deepEqual(r.fullGoal,peq.fullGoal);
  assert.equal(r.filters.length,peq.filters.length);
  assert.ok(r.filters.every((x,i)=>x.f===peq.filters[i].f&&x.q===peq.filters[i].q&&Math.abs(x.g-peq.filters[i].g*p/100)<=0.11));
  assert.ok(DSP.peqResponse(r.filters,CAL.GRID,opts.fs).every(v=>v>=-8.51&&v<=2.06));
}
assert.ok(CAL.autoPEQ(meas,{...pOpts,amp:0}).filters.every(x=>x.g===0));
for(const p of [0,50,100]){
  const r=CAL.autoPEQ(meas,{...opts,amp:p/100});
  assert.ok(r.fullGoal.every((v,i)=>CAL.GRID[i]>=opts.fmin||v===0));
  assert.ok(r.calo>=-0.1);
}
const lin=CAL.linearDesign(CAL.designFIR(meas,{...opts,amp:0.5}),opts.fs,false,true);
assert.deepEqual(lin.fullGoal,full.fullGoal);
// A synthetic impulse and zero phase amount: fixed mixed latency stays independent of magnitude amount.
const ir=new Float32Array(4096); ir[512]=1;
for(const p of [0,50,100]){
  const r=CAL.designMixed(meas,[ir],[1],{...opts,amp:p/100,phaseAmt:0,taps:4096,pre:256});
  assert.equal(r.phaseStrength,0);
  assert.equal(r.pre,256);
  assert.deepEqual(r.fullGoal,full.fullGoal);
  assert.ok(r.correction.every((v,i)=>Math.abs(v-full.correction[i]*p/100)<1e-8));
  const mixed=CAL.designMixed(meas,[ir],[1],{...opts,amp:p/100,phaseAmt:0.5,taps:4096,pre:256});
  assert.equal(mixed.phaseStrength,1); // the simple impulse passes the phase safeguard at each amplitude
  assert.equal(mixed.pre,256);
  assert.deepEqual(mixed.correction,r.correction);
}

// Integration with #64: detected speaker roll-off is not the cut boundary.
{
  const G=CAL.GRID, fs=48000, pts=CAL.targetPts('music'), fm=60, f3=50;
  const bump=DSP.peqResponse([{on:true,type:'peaking',f:fm,g:8,q:6}],G,fs);
  const m=G.map((f,i)=>CAL.target(null,pts,f)-10*Math.log10(1+(f3/f)**8)+bump[i]);
  const o={custom:pts,fmin:20,fmax:20000,fs,taps:8192,limit:500,deadband:1,
    maxBoost:6,safe:true,maxCut:12,maxFilters:12,low0:true,intero:true};
  const idx=G.findIndex(f=>f>=fm), full=CAL.designFIR(m,o);
  assert.ok(full.range[0]>o.fmin && full.inizio===o.fmin && full.fullGoal[idx]<-3);
  const firDb=(fir,f)=>DSP.firResponse(fir,[f],fs)[0];
  const fullLin=CAL.linearDesign(full,fs,true,true), fullPeq=CAL.autoPEQ(m,{...o,fmax:600});
  const peqDb=r=>DSP.peqResponse(r.filters,[fm],fs)[0];
  assert.ok(firDb(full.fir,fm)<-4 && firDb(fullLin.fir,fm)<-2 && peqDb(fullPeq)<-3);
  for (const amp of [0,0.5,1]) {
    const r=CAL.designFIR(m,{...o,amp});
    const lin=CAL.linearDesign(r,fs,true,true);
    const mixed=CAL.designMixed(m,[ir],[1],{...o,amp,phaseAmt:0,taps:16384,pre:256});
    const peq=CAL.autoPEQ(m,{...o,fmax:600,amp});
    assert.deepEqual(r.fullGoal,full.fullGoal);
    assert.deepEqual(lin.fullGoal,full.fullGoal);
    assert.deepEqual(mixed.fullGoal,full.fullGoal);
    assert.equal(mixed.pre,256);
    assert.ok(r.correction.every((v,i)=>Math.abs(v-full.fullGoal[i]*amp)<1e-8));
    assert.deepEqual(mixed.correction,r.correction);
    assert.ok(Math.abs(firDb(r.fir,fm)-firDb(full.fir,fm)*amp)<0.2);
    assert.ok(Math.abs(firDb(lin.fir,fm)-firDb(fullLin.fir,fm)*amp)<0.2);
    assert.ok(Math.abs(peqDb(peq)-peqDb(fullPeq)*amp)<0.2);
    for (const freq of [10,16,20]) {
      assert.ok(firDb(r.fir,freq)>-0.1 && firDb(lin.fir,freq)>-0.1);
      assert.ok(DSP.peqResponse(peq.filters,[freq],fs)[0]>-0.1);
    }
  }
}

// Exercise the actual persistence helpers, including migration of #57's draft key.
const source=fs.readFileSync(require.resolve('../app/app.js'),'utf8');
const helpers=source.slice(source.indexOf('const CAL_KEYS='),source.indexOf('function syncBassCoord('));
const D={calib:{},dsp:{presets:[]}}; let slot={};
const {calChoiceOf,syncCalChoice,restoreCalChoice}=Function('D','curPreset','bassCoordOf',
  helpers+';return {calChoiceOf,syncCalChoice,restoreCalChoice}')(D,()=>slot,p=>({...p?.bassCoord}));
for (const percent of [0,50,100]) {
  Object.assign(D.calib,{ampPct:percent,phasePct:35,res:24,loB:50,art:{on:true,exclude:{0:[3]}}});
  syncCalChoice();
  const saved=DSP.normPreset(JSON.parse(JSON.stringify(slot)));
  restoreCalChoice({});
  assert.equal(D.calib.ampPct??100,100);
  restoreCalChoice(saved);
  assert.equal(D.calib.ampPct,percent);
  assert.equal(D.calib.phasePct,35);
  assert.equal(D.calib.res,24);
  assert.equal(D.calib.loB,50);
  assert.deepEqual(D.calib.art.exclude,{0:[3]});
}
assert.equal(calChoiceOf({calChoice:{eqPercent:25}}).ampPct,25);
assert.equal(calChoiceOf({calChoice:{eqPercent:0}}).ampPct,0);
assert.equal(calChoiceOf({calChoice:{eqPercent:50,ampPct:75}}).ampPct,75);
assert.equal(calChoiceOf({calChoice:{eqPercent:50,ampPct:75}}).eqPercent,undefined);

// Execute the actual preview renderer using the numeric output as synthetic input.
const ui=fs.readFileSync(require.resolve('../app/calui.js'),'utf8');
const graph=ui.slice(ui.indexOf('const strengthText='),ui.indexOf('function vFil()'));
const {eqGraph,ampPercent}=Function('window','cgFind','selG','R','GRID','NAMES','esc','clamp',
  graph+';return {eqGraph,ampPercent}')({RC_LANG:'en'},()=>({ch:[0]}),'fr',{ch:{0:full}},CAL.GRID,['L'],String,(v,a,b)=>Math.min(b,Math.max(a,v)));
assert.equal(ampPercent({}),100);
assert.equal(ampPercent({ampPct:0}),0);
assert.ok(eqGraph(0).includes('Bounded target (estimate, not filter response)'));
assert.notEqual(eqGraph(0),eqGraph(100));
assert.ok(eqGraph(50).includes('>50%</text>'));
assert.ok(!/NaN|Infinity/.test(eqGraph(50)));
// The quick buttons drive exactly the same input/change path as the slider.
const c={phasePct:35}, output={}, preview={};
const slider={value:'100'};
const clickCase=ui.match(/case'eqStep':.*?return\}/)[0];
const inputCase=ui.match(/ if\(v==='amppct'\).*?return\}/)[0];
const changeCase=ui.match(/case'amppct':.*?break;/)[0];
const onInput=Function('t','$','eqGraph',"const v='amppct';"+inputCase);
const onChange=Function('t','c','clamp',"switch('amppct'){"+changeCase+"}");
const runClick=Function('document','Event','t',"switch('eqStep'){"+clickCase+"}");
const nodes=id=>id==='#ampPctO'?output:preview;
const press=p=>runClick({querySelector:()=>slider},class{constructor(type){this.type=type;}},{dataset:{v:String(p)}});
slider.dispatchEvent=function(e){if(e.type==='input')onInput(this,nodes,eqGraph);else onChange(this,c,(v,a,b)=>Math.min(b,Math.max(a,v)));};
press(50);
assert.equal(output.textContent,'50%');
assert.ok(preview.innerHTML.includes('>50%</text>'));
assert.equal(c.ampPct,50);
press(0);
assert.equal(c.ampPct,0);
press(100);
assert.equal(c.ampPct,undefined);
assert.equal(c.phasePct,35);
assert.equal((ui.match(/data-v="amppct" value=/g)||[]).length,1);
console.log('Magnitude strength: target preview, canonical per-bank amount, legacy migration, FIR/PEQ/mixed/linear, and deep-bass protections passed');
