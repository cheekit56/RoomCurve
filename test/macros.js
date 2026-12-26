const assert = require('node:assert/strict');
const api = require('../app/macros.js');
const s={slot:'a',name:' Cinema ',profile:'film',balance:-2,loud:false,vol:10,mute:true,command:'ignore'};
assert.deepEqual(api.bank(null),[]);
assert.equal(api.bank(Array.from({length:30},(_,i)=>({...s,name:String(i)}))).length,16);
assert.equal(api.scene(s).name,'Cinema');
assert.deepEqual(api.plan(s,['a'],false,null),{slot:'a',settings:{profile:'film',balance:-2,loud:false}});
assert.equal(api.plan(s,[],false,null),null);
assert.equal(api.plan(s,['a'],true,null),null);
assert.equal(api.plan(s,['a'],false,{film:'b'}),null);
assert.ok(api.plan(s,['a'],false,{film:'a'}));
assert.equal(api.scene({...s,balance:7}),null);
assert.equal(api.scene({...s,profile:'unknown'}),null);
assert.equal(api.scene({...s,name:' '}),null);
assert.ok(!('command' in api.scene(s)));
assert.equal(api.bank([s,{...s,name:'Cinema'}]).length,1);
assert.equal(api.scene({...s,name:'a'.repeat(49)}),null);
assert.equal(api.scene({...s,name:'a'.repeat(48)}).name.length,48);
assert.deepEqual(Object.keys(api.scene(s)).sort(),['balance','loud','name','profile','slot']);
assert.equal(api.scene({...s,balance:NaN}),null);

// Simulate a slot restoring different listening settings, with no engine or IPC.
const source=require('node:fs').readFileSync(require.resolve('../app/app.js'),'utf8');
const preset=source.slice(source.indexOf('function setPreset('),source.indexOf('\n//',source.indexOf('function setPreset(')));
for (const mute of [true,false]) {
  const D={vol:-18,mute,calib:{},dsp:{cur:'b',presets:[{id:'a'}]}};
  const noop=()=>{};
  const context={D,AP:{},syncListen:noop,syncCalChoice:noop,curPreset:()=>D.dsp.presets[0],
    restoreListen:()=>Object.assign(D,{vol:-4,mute:!mute}),vmax:()=>0,restoreCalChoice:noop,
    save:noop,applyDSP:noop,applyVol:noop,ev:noop,profSeen:''};
  const setPreset=require('node:vm').runInNewContext('('+preset+')',context);
  const action=api.plan(s,['a'],false,null);
  setPreset(action.slot,'macro',true,action.settings);
  assert.deepEqual([D.vol,D.mute,D.dsp.cur,D.balance,D.profile,D.loud],[-18,mute,'a',-2,'film',false]);
}
const valid=api.scene(s), json=api.encode([valid]);
assert.deepEqual(api.decode(json),[valid]);
for (const key of ['__proto__','constructor','prototype','command','vol','mute']) {
  const extra=JSON.stringify([{...valid,[key]:{polluted:true}}]);
  assert.throws(()=>api.decode(extra),/forbidden/);
  assert.throws(()=>api.encode(JSON.parse(extra)),/forbidden/);
}
assert.equal({}.polluted,undefined);
assert.throws(()=>api.decode('[{"\\u005f_proto__":{}}]'),/forbidden/);
assert.throws(()=>api.decode('['),/Invalid JSON/);
assert.throws(()=>api.decode('{}'),/array/);
assert.throws(()=>api.decode(JSON.stringify([valid,valid])),/Duplicate/);
assert.throws(()=>api.decode(JSON.stringify(Array(17).fill(valid))),/16 scenes/);
for (const change of [{balance:-6.01},{loud:0},{slot:' '},{profile:'unknown'},{name:''},{name:'x'.repeat(49)}])
  assert.throws(()=>api.decode(JSON.stringify([valid,{...valid,...change}])),/Scene 2/);
assert.throws(()=>api.encode([Object.create(valid)]),/Missing/);
assert.deepEqual(api.decode(json.padEnd(16384)),[valid]);
assert.throws(()=>api.decode(json.padEnd(16385)),/16 KB/);
const large={...valid,slot:'音'.repeat(5500)};
assert.throws(()=>api.encode([large]),/16 KB/);
assert.throws(()=>api.decode(JSON.stringify([large])),/16 KB/);
const sixteen=Array.from({length:16},(_,i)=>({...valid,name:String(i),balance:i%2?6:-6}));
assert.deepEqual(api.decode(api.encode(sixteen)),sixteen);
