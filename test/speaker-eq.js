const assert=require('node:assert/strict'), eq=require('../app/speaker-eq'), dsp=require('../app/dsp');
const filters=eq.parse('Filter 1: ON PK Fc 670 Hz Gain -3 dB Q 4\nPK 1820 .85 +1.5');
const bank={on:true,byChannel:{0:filters,1:filters,3:filters}};
const preset=dsp.defPreset(), channels=[0,1,2,3,4,5];
preset.ch[0].peq=[{type:'peaking',f:120,q:1,g:-1}];
const baseline=JSON.stringify(preset);
for(const rate of [44100,48000,96000]){
 const {preset:p,margin}=eq.apply(preset,bank,channels,rate);
 assert.equal(margin,1.5);
 const config=dsp.engineConfig(p,{layout:'5.1',fs:rate});
 assert.deepEqual(config.Ch.slice(0,6).map(x=>x.Peq.length),[3,2,0,0,0,0]);
 assert.equal(JSON.stringify(preset),baseline);
 assert.equal(eq.apply(preset,{...bank,on:false},channels,rate).preset,preset);
}
for(const invalid of ['PK 0 1 3','PK 1000 1 13','Preamp: -3 dB','PK 300 1 3\nPK 300 1 3','PK 200 0 -3','Filter 1: ON PK Fc 1 kHz Gain 12 dB','PK 1500 1 +Infinity'])assert.throws(()=>eq.parse(invalid));
assert.equal(eq.apply(preset,bank,channels,3000).margin,0);
for(const s of ['PK 19.99 1 0','PK 20001 1 0','PK 20 .19 0','PK 20 20.1 0','PK 20 1 -12.1','PK 20 NaN 0',
 'Filter 1: ON PK Fc 1000..5 Hz Gain 2 dB Q 1','Filter 2: ON PK Fc 1 kHz Gain 1.1.1 dB Q 1',
 'Filter 3: ON PK Fc 200 Hz Gain 1 dB Q 1,,5','{"byChannel":{}}',null,{},Array.from({length:17},(_,i)=>'PK '+(100+i)+' 1 1').join('\n')])
 assert.throws(()=>eq.parse(s));
assert.equal(eq.parse('PK 20 .2 -12\nPK 20000 20 +12').length,2);
assert.equal(eq.parse('Filter 1: ON PK Fc 1.200,5 Hz Gain -1,2 dB Q 1,5')[0].f,1200.5);
for(const field of ['measuring','verPure','plain','testSig']){
 const out=eq.apply(preset,bank,channels,48000,{[field]:true});
 assert.equal(out.preset,preset);assert.equal(out.margin,0);
}
for(const value of [null,{},[null],[filters[0],filters[0]],[{...filters[0],g:NaN}],[{...filters[0],on:false}],{length:'<img>'}]){
 const out=eq.apply(preset,{on:true,byChannel:{0:value}},channels,48000);
 assert.equal(out.preset.ch[0],preset.ch[0]);assert.equal(out.margin,0);
}
assert.equal(eq.apply(preset,{...bank,on:'false'},channels,48000).margin,0);
assert.equal(eq.apply(preset,bank,channels,Infinity).margin,0);
const second=dsp.defPreset(), boosted={on:true,byChannel:{0:filters,1:eq.parse('PK 500 1 4\nPK 1500 1 2.01')}};
for(const slot of [preset,second,preset]){
 const n=slot.ch[0].peq.length, out=eq.apply(slot,boosted,channels,48000);
 assert.equal(out.margin,6.1);assert.equal(out.preset.ch[0].peq.length,n+2);
 out.preset.ch[0].peq[n].g=10;
 assert.equal(filters[0].g,-3);assert.equal(slot.ch[0].peq.length,n);
}
console.log('Speaker EQ PASS');
