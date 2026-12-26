const assert = require('node:assert/strict');
const api = require('../app/art-matrix.js');
const a={stereo:true,sides:{3:'L',8:'R'},exclude:{'0-3':true,'3-8':true,'1-0':true}};
const active=(j,s)=>api.allowed(a,j,s,[0,1],[3,8]);
assert.ok(active(0,3));
assert.ok(!active(0,8));
assert.ok(!active(3,8));
assert.ok(active(3,3));
assert.ok(!active(1,0));
assert.ok(!active(1,5));
assert.ok(active(2,8));
assert.ok(api.allowed({},1,3,[],[3]));
assert.match(api.table(a,[0,1,3],[3,8],String,false),/data-support="0-3"/);
assert.equal(api.table(a,[0,1],[],String,false),'');
assert.equal(api.allowed({},0,8,[],[3]),false);
const changed={...a,stereo:false,exclude:{'0-3':true,'0-11':true}};
assert.equal(api.allowed(changed,0,3,[],[3,8]),false);
assert.equal(api.allowed(changed,0,8,[],[3,8]),true);
assert.equal(api.allowed(changed,0,3,[],[3]),true);
assert.match(api.table(changed,[0],[3,8],String,false),/data-support="0-8"[^>]*checked disabled/);
const html=api.table({},[0],[3],()=>'"<img>&',false);
assert.doesNotMatch(html,/<img/);
assert.match(html,/&quot;&lt;img&gt;&amp;/);
const config={...a,on:true,set:'all',exclude:{...a.exclude,'9-3':true,'1-99':true,'0-8':true,'0-1':false}};
const layout=[[0,1,3],[3,8],[0,1,3,4]];
assert.deepEqual(api.exclusions(config,...layout),{'3-8':true,'1-0':true});
for (const mode of ['all','subs','front']) {
  const art={...config,exclude:api.exclusions(config,...layout,mode)};
  for (const j of layout[0]) {
    assert.ok(layout[1].some(s=>api.allowed(art,j,s,[0,1,4],layout[1])));
    assert.equal(api.allowed(art,j,4,[0,1,4],layout[1]),mode==='all');
    assert.equal(api.allowed(art,j,0,[0,1,4],layout[1]),mode!=='subs');
  }
  assert.ok(!api.allowed(art,0,8,[],layout[1]));
}
assert.match(api.table({...config,exclude:api.exclusions(config,...layout,'subs')},...layout.slice(0,2),String,false,layout[2]),/unused/);
