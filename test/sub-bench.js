const assert = require('node:assert/strict');
const api = require('../app/sub-bench.js');
const e = { re:[1], im:[0], mag:[0] };
const v = api.sample(e,0,50);
assert.ok(Math.abs(api.sum([v,v])[0]-6.0206)<.001);
assert.equal(api.sum([v,api.sample(e,0,50,{inv:true})])[1],null);
assert.ok(Math.abs(api.sum([api.sample(e,0,50,{ms:5})])[1]+90)<1e-8);
assert.ok(Math.abs(api.sum([api.sample(e,0,50,{db:-3})])[0]+3)<.001);
assert.equal(api.sum([v,api.sample({},0,50)]),null);
assert.equal(api.sample({...e,re:[0]},0,50),null);
assert.deepEqual(e.mag,[0]);
assert.equal(api.sample(e,0,NaN),null);
assert.equal(api.sample(e,0,50,{db:NaN}),null);
assert.equal(api.sample({...e,mag:[NaN]},0,50),null);
const row=(f,v)=>({f,data:[[99,0],v==null?null:[v,0]]});
assert.deepEqual(api.summary([row(19,-30),row(20,-4),row(80,null),row(120,3),row(121,90)]),{min:-4,max:3,range:7});
assert.equal(api.summary([row(50,null)]),null);
const box={};
api.mount(box,[],[],[3],[],false,String);
assert.equal(box.textContent,'');
api.mount(box,[{ch:{3:e,12:{}}}],[50],[3,12],[],false,String);
assert.match(box.textContent,/No shared seat/);
const grid=[20,30,40,55,80,100,110];
const impulse=(ms,db=0)=>({re:grid.map(f=>Math.cos(f*ms*Math.PI/500)),
  im:grid.map(f=>Math.sin(f*ms*Math.PI/500)),mag:grid.map(()=>db)});
const ch={3:impulse(0),8:impulse(6.4)},keys=[3,8];
const raw=keys.map(()=>({ms:0,db:0,inv:false}));
function range(t) {
  const levels=grid.map((f,i)=>api.sum(keys.map((k,j)=>api.sample(ch[k],i,f,t[j])))[0]).slice(1,-1);
  return Math.max(...levels)-Math.min(...levels);
}
for (const gain of [false,true]) {
  const t=api.suggest(ch,grid,keys,raw,gain);
  assert.deepEqual(t[0],raw[0]);
  assert.ok(range(t)<range(raw) && Math.abs(t[1].ms)<=30 && t[1].db<=0 && t[1].db>=-6);
  if (!gain) assert.equal(t[1].db,0);
}
const flipped={ch:{3:impulse(0,4),8:impulse(6.4,4)}};
for (const e of Object.values(flipped.ch)) for (const a of [e.re,e.im]) a.forEach((v,i)=>a[i]=-v);
const spatial=api.spread([{ch},flipped],grid,keys,raw);
assert.ok(Math.abs(spatial.sd-2)<1e-8 && Math.abs(spatial.peak-2)<1e-8);
assert.equal(api.spread([{ch}],grid,keys,raw),null);
assert.equal(api.spread([{ch},{ch:{}}],grid,keys,raw),null);
assert.equal(api.suggest(ch,grid,[3],raw),null);
assert.equal(api.suggest({},grid,keys,raw),null);
// Complete cancellation is flat only because every bin hits the display floor.
const same=impulse(0);
same.mag=grid.map((_,i)=>i);
const choice=api.suggest({3:same,8:same},grid,keys,raw,false);
assert.ok(!choice[1].inv || choice[1].ms!==0);
assert.equal(api.suggest({3:same,8:same},grid,keys,[raw[0],{...raw[1],inv:true}],false),null);
