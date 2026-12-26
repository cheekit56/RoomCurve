// node test/levels-preview.js (Playwright). OfflineAudioContext only, no real devices.
const { chromium } = require('playwright');
const fs = require('fs'), assert = require('node:assert/strict');
const code = fs.readFileSync('app/calui.js','utf8').replaceAll('\r','');
const part = code.slice(code.indexOf('function pinkBuf('),code.indexOf('\n}',code.indexOf('function stopLevel()'))+2);
assert(part.includes('async function playPreview'));
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--mute-audio']});
 try{
  const page=await browser.newPage();
  const result=await page.evaluate(async src=>{
   const ac=new OfflineAudioContext(6,48000*4,48000);
   const merger=ac.createChannelMerger(6);merger.connect(ac.destination);
   let entered=0,restored=0,busy=false,levelTest=null,unlock;
   const A={D:{mute:false},AC:ac,audio(){},wch:(_,ch)=>ch,
    stopAll(){entered++},measureEnd(){restored++},toast(msg){throw Error(msg)}};
   const macOn=()=>false,camOff=()=>false,paintVol=()=>{},outGain=()=>.1,measOut=()=>merger;
   let openMics=async()=>{};
   const api=eval(src+'\n;({playPreview,pausePreview,stopLevel,startLevel})');
   const check=(value,label)=>{if(!value)throw Error(label)};
   const delay=ms=>new Promise(r=>setTimeout(r,ms));
   openMics=()=>new Promise(r=>{unlock=r});
   const pending=api.playPreview(0);api.pausePreview();unlock();await pending;
   check(!entered&&!levelTest,'late microphone request');
   openMics=async()=>{};
   A.D.mute=true;await api.playPreview(0);check(!entered,'mute');A.D.mute=false;
   await api.playPreview(0);
   const first=ac.suspend(.1), second=ac.suspend(.25), third=ac.suspend(3.5);
   const render=ac.startRendering();
   await first;await api.playPreview(1);const t=ac.currentTime;
   check(entered===1&&restored===0,'switch reconfigured DSP');await ac.resume();
   await second;api.pausePreview();await api.playPreview(3);
   check(entered===1&&restored===0,'quick restart reconfigured DSP');await ac.resume();
   await third;api.pausePreview();const stop=ac.currentTime;await ac.resume();
   const buffer=await render;await delay(240);check(restored===1,'restore count');
   function peak(ch,a,b){
    const d=buffer.getChannelData(ch);let v=0;
    for(let i=Math.ceil(a*48000);i<Math.floor(b*48000);i++)v=Math.max(v,Math.abs(d[i]));
    return v;
   }
   check(peak(0,.03,.09)>0&&peak(0,t+.021,.5)===0,'left release');
   check(peak(1,0,t+.019)===0&&peak(1,.16,.22)>0,'right entry');
   check(peak(3,3.23,3.32)>0&&peak(3,stop+.021,4)===0,'low pass loop / stop');
   check(peak(2,0,4)+peak(4,0,4)+peak(5,0,4)===0,'unexpected output');
   return {entered,restored};
  },part);
  assert.deepEqual(result,{entered:1,restored:1});console.log('Levels preview PASS',result);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
