// RoomCurve - parti in comune delle prove dell'interfaccia (ui.js, ui-strada.js): motore e sistema finti, misure finte, piccolo server.
const http = require('http'), fs = require('fs'), path = require('path');
const CAL = require('../app/calmath.js'), DSP = require('../app/dsp.js');
const APP = path.join(__dirname, '..', 'app');

/* ---------- motore e sistema finti (come preload.js, senza Electron) ---------- */
const STUB = `<script>
window.__cmds=[];window.__blobs=window.__disk?.blobs||{};window.__aiCalls=[];
window.__availableModels=['roomcurve-test','qwen3:4b'];
window.cabina={engine:async o=>{window.__cmds.push(JSON.parse(JSON.stringify(o)));return true},
 loadCfg:async()=>window.__disk?.cfg||JSON.stringify({eng:{outName:'Scheda USB'},dsp:{layout:'5.1'},calib:{step:'imp',classic:window.__wz?false:true,det:{x:1,s:1}},ui:window.__wz?'simple':'expert',why:true,seenUi:true,news:'99.0.0'}),saveCfg:async t=>{window.__savedCfg=t;return true},
 saveBlob:async(n,t)=>{window.__blobs[n]=t;return true},loadBlob:async n=>n in window.__blobs?window.__blobs[n]:(n==='misure.json'?await (await fetch('/misure.json')).text():null),
 saveText:async()=>true,openText:async()=>null,log:async()=>{},openLogs:async()=>{},setLogin:async()=>{},getLogin:async()=>false,
 clipboardReadText:async()=>window.__clipboardText||'',clipboardWriteText:async text=>{window.__clipboardText=text;return true},
 appInfo:async()=>({version:'99.0.0',platform:'win32',arch:'x64',data:'x',engine:true}),openSound:async()=>{},openSoundCpl:async()=>{},openUrl:async()=>{},quit:async()=>{},
 importCinema:async()=>({ok:false}),on:(ch,cb)=>{(window.__on=window.__on||{})[ch]=cb},remoteSet:async()=>({ok:true}),remoteState:()=>{},
 updateReady:async()=>null,updateDownload:async()=>({ok:false}),updateInstall:async()=>({ok:false}),readLogs:async()=>[],
 aiModels:async()=>({ok:true,models:window.__availableModels}),aiChat:async req=>{window.__aiCalls.push(JSON.parse(JSON.stringify(req)));return{ok:true,answer:'Risposta IA locale di prova.',actions:req.message==='Proponi una modifica sicura.'?[{type:'gain',channel:0,value:-1}]:[]}}};
</script>`;

/* ---------- misure finte: 9 punti, 5.1, casse con passa-alto a 50 Hz, sub fino a 120 Hz, riflessioni e una risonanza ---------- */
function fakeMeasurements() {
  const fs = 48000, L = Math.round(fs * 0.4), on = Math.round(fs * 0.02), dist = [3.0, 3.0, 2.8, 3.2, 2.2, 2.2];
  const run = (c, x) => { const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = c[0] * x[i] + c[1] * x1 + c[2] * x2 - c[4] * y1 - c[5] * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; };
  const positions = [];
  for (let j = 0; j < 9; j++) {
    const ch = {};
    for (let k = 0; k < 6; k++) {
      let x = new Float64Array(L); x[on] = 0.5; x[on + Math.round(fs * (0.0031 + j * 0.0004))] += 0.25; x[on + Math.round(fs * 0.0072)] -= 0.15;
      for (let i = on; i < L; i++) { const t = (i - on) / fs; x[i] += 0.01 * Math.exp(-t * 6) * Math.sin(2 * Math.PI * 45 * t + j); }
      if (k === 3) { x = run(DSP.biquadCoefs('lowpass', 120, DSP.BW_DB, 0, fs), run(DSP.biquadCoefs('lowpass', 120, DSP.BW_DB, 0, fs), x)); }
      else { x = run(DSP.biquadCoefs('highpass', 50, DSP.BW_DB, 0, fs), x); x = run(DSP.biquadCoefs('lowpass', 18000, DSP.BW_DB, 0, fs), x); }
      const res = CAL.response(x, fs, on - Math.round(fs * 0.002)), r3 = a => a.map(v => Math.round(v * 1000) / 1000);
      ch[k] = { mag: r3(res.mag), re: r3(res.re.map(v => v * 1e3)), im: r3(res.im.map(v => v * 1e3)), arr: dist[k] / 343 + 0.3, snr: 60, ir: CAL.irEnc(Float32Array.from(x.slice(0, L))) };
    }
    positions.push({ ch, mic: 0, date: '2026-12-08T10:00:00Z', t0: 0 });
  }
  return JSON.stringify({ v: 2, fs, layout: '5.1', arr: 'chair', positions, date: '2026-12-08T10:00:00Z' });
}

function serve(meas) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
  return http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0].split('#')[0]);
    if (u === '/misure.json') { r.writeHead(200, { 'content-type': 'application/json' }); return r.end(meas); }
    const f = path.join(APP, u === '/' ? 'index.html' : u);
    if (!f.startsWith(APP) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    let b = fs.readFileSync(f);
    if (u === '/' || u === '/index.html') b = Buffer.from(b.toString().replace('<script src="i18n.js"></script>', STUB + '<script src="i18n.js"></script>'));
    r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(b);
  }).listen(0);
}

module.exports = { STUB, fakeMeasurements, serve, APP };
