const assert = require('node:assert/strict');
const cal = require('../app/calmath.js');
const meas = cal.GRID.map(f => f>60 && f<140 ? 10 : 0);
const opts = {fs:48000,taps:2048,fixedRange:true};
const curve = eqPercent => cal.designFIR(meas,{...opts,eqPercent}).correction;
const full = curve(undefined);
assert.deepEqual(full,curve(100));
assert.deepEqual(full,curve(null));
assert.ok(Math.min(...full)<-3);
assert.ok(curve(0).every(x=>x===0));
assert.ok(curve(50).every((x,i)=>Math.abs(x-full[i]/2)<1e-8));
assert.equal(cal.eqPercent(-5),0);
assert.equal(cal.eqPercent(150),100);
assert.ok(cal.autoPEQ(meas,opts).filters.length);
assert.equal(cal.autoPEQ(meas,{...opts,eqPercent:0}).filters.length,0);

const dsp=require('../app/dsp.js');
const peq=eqPercent=>cal.autoPEQ(meas,{...opts,eqPercent}).filters;
assert.deepEqual(peq(undefined),peq(100));
const cut=percent=>dsp.peqResponse(peq(percent),[90],opts.fs)[0];
// The optimizer fits the scaled target, so individual filter gains need not halve.
assert.ok(cut(50)<0 && Math.abs(cut(50)/cut(100)-0.5)<0.1);
assert.equal(cal.eqPercent(NaN),100);

// Exercise the actual slot save/restore helpers without booting the renderer.
const source=require('node:fs').readFileSync(require.resolve('../app/app.js'),'utf8');
const helpers=source.slice(source.indexOf('const CAL_KEYS='),source.indexOf('function syncBassCoord('));
const D={calib:{}};
let slot={};
const {syncCalChoice,restoreCalChoice}=Function('D','curPreset','bassCoordOf',
  helpers+';return {syncCalChoice,restoreCalChoice}')(D,()=>slot,()=>({}));
for (const percent of [0,50,100]) {
  D.calib.eqPercent=percent;
  syncCalChoice();
  const saved=dsp.normPreset(JSON.parse(JSON.stringify(slot)));
  restoreCalChoice({});
  assert.equal(cal.eqPercent(D.calib.eqPercent),100);
  restoreCalChoice(saved);
  assert.equal(D.calib.eqPercent,percent);
}
for (const design of [cal.designFIR,cal.autoPEQ]) {
  const target=p=>{
    const r=design(meas,{...opts,eqPercent:p,maxCut:8,maxBoost:2});
    if (r.filters) assert.ok(dsp.peqResponse(r.filters,cal.GRID,opts.fs).every(v=>v>=-8.51 && v<=2.06));
    return r.goal || r.correction;
  };
  const max=target(100);
  let previous=target(0);
  assert.ok(max.some(v=>v< -3));
  for (const p of [0,10,25,50,75,90,100]) {
    const current=target(p);
    assert.ok(current.every((v,i)=>Math.abs(v-max[i]*p/100)<1e-8 &&
      Math.abs(v)>=Math.abs(previous[i]) && v>=-8 && v<=2));
    previous=current;
  }
}
