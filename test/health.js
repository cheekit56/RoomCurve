const assert=require('node:assert/strict'), cal=require('../app/calmath'), inspect=require('../app/health');
const ir=new Float32Array(4800);ir[960]=1;
const channels=[0,1,2,3,4,5,8];
const pos=i=>({mic:'private-mic',date:'private-date',tref:{ok:true,ms:.03},rep:i?null:{ok:true,n:3,ms:.05},
  ch:Object.fromEntries(channels.map(k=>[k,{snr:43,ir:cal.irEnc(ir),arr:.005+i*.0001}]))});
const m={positions:Array.from({length:5},(_,i)=>pos(i)),fs:48000}, before=JSON.stringify(m);
const a=inspect(m,channels);
assert.equal(a.rows.length,5);
assert.equal(a.rows[3].shiftMs,.3);
assert.ok(a.rows.every(r=>!r.problems.length&&!r.unknown.length));
assert.equal(JSON.stringify(m),before);
assert.doesNotMatch(JSON.stringify(a),/private|AAAAAAA/);
m.positions[0].rep.ok=false;
m.positions[1].tref.ok=false;
delete m.positions[1].ch[8];
m.positions[2].ch[4].snr=18;
for(const x of Object.values(m.positions[3].ch))x.arr+=.01;
delete m.positions[4].tref;
const b=inspect(m,channels);
assert.deepEqual(b.rows.map(r=>r.problems),[['repeat'],['missing','clock'],['weak'],['offset'],[]]);
assert.deepEqual(b.rows[4].unknown,['clock']);
assert.deepEqual(b.rows[1].missing,['Sub 2']);
m.positions[2].ch[4].snr=9;
assert.deepEqual(inspect(m,channels).rows[2].below,['Ls']);
m.positions[0]=null;
assert.equal(inspect(m,channels).rows[0].shiftMs,null);
assert.equal(inspect({positions:[{ch:{}}]},channels).rows[0].minSnr,null);
for(const input of [null,{}, {positions:'bad'}, {positions:[null,false,'bad']}]){
 assert.deepEqual(inspect(input,channels),{rows:[],polarity:null});
}
const single=pos(0);
assert.deepEqual(inspect({positions:[single],fs:48000},channels).polarity,[]);
const inv=ir.slice();inv[960]=-1;single.ch[1].ir=cal.irEnc(inv);
delete single.ch[2].ir;
const one=inspect({positions:[single],fs:48000},channels);
assert.deepEqual(one.polarity,[{channels:['L','R'],opposite:1,total:1}]);
assert.deepEqual(one.rows[0].unknown,['C']);
for(const bad of [undefined,'not base64',cal.irEnc(new Float32Array(32)),cal.irEnc(Float32Array.of(NaN))]){
 single.ch[0].ir=single.ch[3].ir=bad;
 assert.deepEqual(inspect({positions:[single],fs:48000},channels).polarity,[]); // Ls/Rs still usable
 const partial=inspect({positions:[single],fs:48000},[0,1,2,3]);
 assert.equal(partial.polarity,null);assert.deepEqual(partial.rows[0].unknown,['L','C','LFE']);
}
const secret='C:\\Users\\synthetic-user\\private\\demo.wav /home/mock/input <img onerror=alert(1)>', dirty=pos(0);
dirty.tref.ms=secret;dirty.rep.n='3';dirty.ch[0].snr=secret;dirty.ch[1]=secret;
dirty.ch[2].device=dirty.name=dirty.path=secret;
const clean=inspect({fs:Infinity,positions:[dirty],device:secret},[...channels,secret,'constructor',-1,13,0]);
assert.equal(clean.rows[0].expected,channels.length);
assert.equal(clean.rows[0].clockMs,null);assert.equal(clean.rows[0].repeatMs,null);
assert.deepEqual(clean.rows[0].missing,['R']);
assert.doesNotMatch(JSON.stringify(clean),/synthetic|private|Users|\/home|img|demo|mic|AAAA|device|date|path|constructor/i);
assert.equal(clean.polarity,null);
console.log('Calibration health PASS');
