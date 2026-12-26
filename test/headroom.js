const assert = require('node:assert/strict');
const api = require('../app/headroom.js');
const raw=api.run(6,-12,1,-1,0,100);
assert.equal(raw[6].margin,-7);
assert.ok(raw.every(x=>x.reduction===0));
const instant=api.run(0,-12,2,-1,0,100);
assert.equal(instant[6].reduction,6);
assert.equal(instant[6].margin,5);
assert.ok(instant[7].reduction>0 && instant[7].reduction<1);
assert.ok(api.run(0,-12,2,-1,40,100)[6].peak>instant[6].peak);
assert.equal(api.run(NaN,-12,2,-1,0,100),null);
assert.equal(api.run(0,-12,0,-1,0,100),null);
assert.equal(api.run(0,-12,2,1,0,100),null);
const source=require('node:fs').readFileSync(require.resolve('../app/headroom.js'),'utf8');
assert.doesNotMatch(source,/AudioContext|applyDSP|applyVol|\.play\(|getUserMedia|__app|ipcRenderer/);
for (const args of [[-24,0,1,0,100,1000],[30,-60,20,-12,0,1]]) {
  const rows=api.run(...args);
  assert.equal(rows.length,8);
  assert.ok(rows.every(r=>Object.values(r).every(Number.isFinite) && r.reduction>=0 && r.margin===args[3]-r.peak));
  args.forEach((_,i)=>assert.equal(api.run(...args.map((v,j)=>j===i?NaN:v)),null));
}
assert.equal(api.run(30,-60,20,-12,0,1)[6].reduction,85.5);
assert.equal(api.run(31,-60,20,-12,0,1),null);
assert.equal(api.run(-24,-61,1,0,100,1000),null);
for (const scenario of [0,1,2]) {
  const points=[],rows=api.run(6,-12,2,-1,10,150,scenario,points);
  assert.equal(rows.length,8);
  rows.forEach((r,i)=>{
    const step=points.filter(([ms])=>Math.floor(ms/250)===i);
    assert.equal(step[0][0],250*i);
    assert.equal(step.at(-1)[0],250*i+249);
    assert.equal(step.at(-1)[3],r.reduction);
    assert.equal(Math.max(...step.map(p=>p[2])),r.peak);
    assert.ok(step.every(([,input,output,gr])=>output===input+6-gr));
  });
}
assert.equal(api.run(0,-12,2,-1,0,100,3),null);
assert.equal(api.run(0,-12,2,-1,0,100,2)[2].input,0);
assert.equal(api.run(0,-12,2,-1,0,100,1)[4].input,0);
