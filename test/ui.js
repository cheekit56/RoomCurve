// RoomCurve - prove dell'interfaccia: apre il vero programma (app/index.html) in un browser senza finestra, con il motore audio
// finto (registra i comandi che riceverebbe) e misure finte generate qui, poi fa clic come un utente e controlla cosa arriva al motore.
// Uso: node test/ui.js   (serve playwright; per usare il Chrome di sistema: CHROME_PATH=/usr/bin/google-chrome node test/ui.js)
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const CAL = require('../app/calmath.js'), DSP = require('../app/dsp.js');
const APP = path.join(__dirname, '..', 'app');
let fail = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fail++; console.log('  NO  ' + msg); } };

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

(async () => {
  const srv = serve(fakeMeasurements()), port = srv.address().port, base = `http://127.0.0.1:${port}/index.html`;
  const FAKE_MIC = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: FAKE_MIC } : { args: FAKE_MIC });
  const open = async (lang, wzOn, disk) => {
    const pg = await browser.newPage({ viewport: { width: 1360, height: 900 } }), errs = [];
    if (disk) await pg.addInitScript(d => { window.__disk = d; }, disk);
    if (wzOn) await pg.addInitScript(() => { window.__wz = true; });
    else await pg.addInitScript(() => { window.__startView = 'sinottico'; window.__noWzBoot = true; window.__noTabs = true; /* qui si prova cosa fanno i comandi: pannelli tutti aperti. Le schede si provano in ui-strada.js */ });
    pg.on('pageerror', e => errs.push(String(e.stack||e))); pg.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text()+' @ '+JSON.stringify(m.location())); });
    await pg.route(u => !u.href.startsWith(`http://127.0.0.1:${port}/`), r => r.fulfill({ status: 404, body: '{}' })); // niente internet: GitHub, font
    await pg.addInitScript(l => { try { localStorage.setItem('rc-lang', l); } catch (e) {} }, lang);
    await pg.goto(base); await pg.waitForTimeout(1500);
    await pg.evaluate(() => { const m = document.getElementById('modal'); if (m) m.hidden = true; });
    return { pg, errs };
  };
  const lastCfg = pg => pg.evaluate(() => { const c = window.__cmds.filter(x => x.cmd === 'config').pop(); return c ? c.cfg : null; });
  const lastVol = pg => pg.evaluate(() => { const c = window.__cmds.filter(x => x.cmd === 'volume').pop(); return c ? c.db : null; });
  const settle = pg => pg.waitForTimeout(400);

  console.log('Livelli: cursore e volume del bypass senza riproduzione');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { location.hash = '#calibrazione'; });
    await settle(pg);
    await pg.evaluate(() => { window.__calGo('vol'); });
    await pg.waitForSelector('[data-v="level"]', { state: 'attached' });
    const levels = await pg.evaluate(() => {
      const el = document.querySelector('[data-v="level"]'), c = window.__app.D.calib;
      c.level = 0;
      window.__calState();
      if (c.level !== -3 || el.max !== '-3') return false;
      return [-40, -18, -3, -2, -1, 0].every(v => {
        el.value = v;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        window.__calState();
        const expected = Math.min(-3, v);
        return +el.value === expected && c.level === expected &&
          document.querySelector('#cvL').textContent === expected + ' dBFS';
      });
    });
    ok(levels, 'il segnale manuale non torna a -15 dopo ensure()');
    for (const [vol, cap, mute] of [[-28, 0, false], [-20, 0, true], [6, 6, false], [0, -6, false]]) {
      await pg.evaluate(({ vol, cap, mute }) => {
        const a = window.__app;
        Object.assign(a.D, { vol, volMax: cap, mute });
        a.D.eng.mode = 'asio';
        window.__cmds.length = 0;
        a.stopAll();
      }, { vol, cap, mute });
      await pg.waitForFunction(() => window.__cmds.some(x => x.cmd === 'config' && x.cfg.Bypass));
      const initial = await pg.evaluate(() => window.__cmds.find(x => x.cmd === 'volume'));
      const cfg = await lastCfg(pg);
      ok(initial.db <= Math.min(vol, cap, 0) && initial.db === cfg.MasterDb &&
        initial.mute === mute && cfg.Mute === mute, 'volume e muto coerenti in misura: ' + vol + ' dB');
      await pg.evaluate(() => window.__app.measureEnd());
      await settle(pg);
      const normal = await lastCfg(pg);
      ok(!normal.Bypass && normal.MasterDb === await pg.evaluate(() => window.__app.outVol()), 'ripristino ascolto');
    }
    ok(!errs.length, 'Livelli: ' + errs.join(' | '));
    await pg.close();
  }

  console.log('1) Il programma si apre in italiano, inglese e tedesco');
  {
    const { pg, errs } = await open('it');
    ok(await pg.locator('#upAuto').count() === 1, 'pagina principale caricata');
    ok(errs.length === 0, 'nessun errore in italiano: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
    const en = await open('en');
    const txt = await en.pg.evaluate(() => document.body.innerText);
    ok(/All Channels/.test(txt) && /Keep in stereo/.test(txt), 'in inglese i pulsanti dello stereo sono tradotti, All Channels resta All Channels');
    ok(await en.pg.evaluate(() => window.RC_tr('Audio senza correzione (passante, DSP spento)')) === 'Audio without correction (pass-through, DSP off)', 'il messaggio di bypass è tradotto in inglese');
    ok(en.errs.length === 0, 'nessun errore in inglese: ' + en.errs.slice(0, 2).join(' | '));
    await en.pg.close();
    const de = await open('de');
    const deText = await de.pg.evaluate(() => document.body.innerText);
    ok(/All Channels/.test(deText), 'in tedesco All Channels resta All Channels');
    ok(await de.pg.evaluate(() => window.RC_tr('Audio senza correzione (passante, DSP spento)')) === 'Audio ohne Korrektur (Durchleitung, DSP aus)', 'il messaggio di bypass è tradotto in tedesco');
    ok(!/Ich sehe die virtuelles Audiogerät/.test(deText), 'il messaggio VB-CABLE ha una formulazione tedesca corretta');
    ok(await de.pg.evaluate(() => window.RC_tr('schermo')) === 'Leinwand', 'in tedesco «schermo» viene tradotto come «Leinwand»');
    ok(de.errs.length === 0, 'nessun errore in tedesco: ' + de.errs.slice(0, 2).join(' | '));
    await de.pg.close();
  }

  console.log('1b) Geometrie ohne Mikrofon auf Deutsch');
  {
    const { pg, errs } = await open('de');
    await pg.evaluate(() => { location.hash = '#calibrazione'; }); await pg.waitForTimeout(800);
    const entry = await pg.locator('[data-c="step"][data-s="geo"]').innerText();
    ok(entry.includes('Ohne Mikrofon') && !/Senza microfono|dalla pianta/.test(entry), 'Auswahl «Ohne Mikrofon» ist übersetzt');
    await pg.locator('[data-c="step"][data-s="geo"]').click(); await pg.waitForTimeout(500);
    const text = await pg.locator('#calView').innerText();
    ok(text.includes('Raumplan') && text.includes('Abstände und Verzögerungen') && text.includes('Raumvolumen:'), 'Geometrieseite ist auf Deutsch');
    ok(!/Pianta della stanza|Distanze e ritardi|Sono le risonanze teoriche|Volume della stanza|Salva e attiva/.test(text), 'keine italienischen Texte in der Geometrieseite');
    const fullText = await pg.locator('body').innerText();
    ok(!/Passo 2 di 3|Metti le misure della stanza|Senza microfono/.test(fullText), 'Anleitungstexte sind ebenfalls auf Deutsch');
    const untranslated = await pg.evaluate(() => [
      'Sono le risonanze teoriche tra le pareti (f = c / 2 × dimensione). Non ce ne sono due quasi uguali: buona proporzione della stanza. Il sub in un angolo dà più bassi ma eccita tutte le risonanze; a un quarto della larghezza dalla parete ne attenua alcune. Con un microfono le corregge la calibrazione completa.',
      'L: in quella direzione la parete è a 5 m. Spostala sulla pianta o allarga la stanza.',
      'Il microfono non sente il rumore rosa (solo +5.0 dB rispetto al silenzio): la cassa non suona. Controlla collegamenti, volume dell\'amplificatore e che la correzione sia avviata (percorso DSP). Le barre grigie sono solo il rumore della stanza.',
      'il microfono non sente il rumore rosa (L)',
      'testo troppo lungo per il QR'
    ].filter(s => window.RC_tr(s) === s));
    ok(untranslated.length === 0, 'le note dinamiche e gli errori non restano in italiano: ' + untranslated.join(' | '));
    ok(errs.length === 0, 'keine Browserfehler: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('1c) Geometria senza microfono in inglese');
  {
    const { pg, errs } = await open('en');
    await pg.evaluate(() => { location.hash = '#calibrazione'; }); await pg.waitForTimeout(800);
    await pg.locator('[data-c="step"][data-s="geo"]').click(); await pg.waitForTimeout(500);
    const text = await pg.locator('#calView').innerText();
    ok(text.includes('Room plan') && text.includes('Distances and delays') && text.includes('Room volume:'), 'geometry page is in English');
    ok(!/Pianta della stanza|Distanze e ritardi|Volume della stanza/.test(text), 'no Italian text on the geometry page');
    ok(errs.length === 0, 'no browser errors: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('2) Contenuti stereo e profili (bug 3.6.8: il profilo Musica spegneva la conversione in 5.1)');
  {
    const { pg, errs } = await open('it');
    for (const prof of ['film', 'music', 'night']) {
      await pg.click(`.top [data-a="prof"][data-v="${prof}"]`).catch(() => pg.evaluate(p => { window.__app.D.profile = p; window.__app.applyDSP(); }, prof));
      await pg.click('#upAuto'); await settle(pg);
      let cfg = await lastCfg(pg); ok(cfg && cfg.Upmix === 'auto', `profilo ${prof}: «All Channels» arriva al motore (Upmix=${cfg && cfg.Upmix})`);
      await pg.click('#upOff'); await settle(pg);
      cfg = await lastCfg(pg); ok(cfg && cfg.Upmix === 'off', `profilo ${prof}: «Lascia in stereo» arriva al motore`);
    }
    await pg.click('#upAuto'); await settle(pg);
    let cfg2 = await lastCfg(pg); ok(cfg2.MatUp[4][0] === 1 && cfg2.MatUp[5][1] === 1 && cfg2.MatUp[2][0] === 0.595 && cfg2.UpAdaptive === false, 'All Channels: surround allo stesso livello dei frontali, centrale media, niente adattivo');
    await pg.click('#upOff'); await settle(pg);
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('3) Bassi, alti e «Azzera» (bug 3.6.5)');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { const A = window.__app; A.D.profile = 'music'; A.D.tone.music = { b: 4, t: -3, d: 2 }; A.save(); });
    await pg.click('.top [data-a="prof"][data-v="music"]').catch(() => {}); await settle(pg);
    await pg.evaluate(() => { document.getElementById('tones').__h = ''; });
    await pg.click('[data-a="tone-reset"]'); await settle(pg);
    const v = await pg.evaluate(() => [...document.querySelectorAll('#tones input[data-tone]')].map(i => +i.value));
    ok(v.length === 3 && v.every(x => x === 0), 'dopo «Azzera» i tre cursori (bassi, alti, dialoghi) sono a 0: ' + v.join(', '));
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('4) Volume e margine anti-saturazione');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(async () => { const A = window.__app, p = A.curPreset(); p.ch[0].gain = 2; p.ch[0].peq = [{ on: true, type: 'peaking', f: 60, g: 3, q: 2 }]; p.limiter = { ...(p.limiter || {}), auto: true }; A.D.vol = -20; A.D.dsp.on = true; await A.applyDSP(); A.applyVol(); });
    await pg.waitForTimeout(500);
    ok(await pg.evaluate(() => window.__app.HR) === 5, 'margine calcolato: +2 dB di livello e +3 dB di EQ = 5 dB');
    ok(await lastVol(pg) === -25, 'al motore arriva il volume abbassato del margine (−20 − 5 = ' + (await lastVol(pg)) + ')');
    await pg.evaluate(async () => { const A = window.__app; A.D.profile = 'music'; A.D.tone.music = { b: 6, t: 0, d: 0 }; await A.applyDSP(); A.applyVol(); });
    await pg.waitForTimeout(400);
    ok(await pg.evaluate(() => window.__app.HR) === 5 && await lastVol(pg) === -25, 'bassi del profilo a +6: medi e alti non si abbassano (margine sempre 5 dB)');
    await pg.evaluate(() => { window.__app.D.tone.music = { b: 0, t: 0, d: 0 }; });
    await pg.evaluate(async () => { const A = window.__app; A.curPreset().limiter.auto = false; await A.applyDSP(); A.applyVol(); });
    await pg.waitForTimeout(300);
    ok(await lastVol(pg) === -20, 'margine spento: volume come impostato');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5) Calibrazione completa con le misure finte (filtri, alti, esportazione nello slot)');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { location.hash = '#calibrazione'; });
    await pg.waitForTimeout(800);
    await pg.evaluate(() => { const c = window.__app.D.calib; c.arr = 'chair'; c.mode = 'peq'; c.bm = { on: true, xover: 80 }; window.__calGo('fil'); });
    await pg.waitForTimeout(6000);
    const note = await pg.evaluate(() => [...document.querySelectorAll('.note')].some(e => /Sopra gli 8 kHz la correzione è dolce/.test(e.innerText)));
    ok(note, 'nella pagina delle curve c\'è la nota sugli alti');
    await pg.evaluate(() => window.__calGo('esp')); await pg.waitForTimeout(700);
    const slot = pg.locator('#avanti .wznext[data-c="toslot"]');
    ok(await slot.count() === 1, 'c\'è il pulsante per salvare nello slot');
    if (await slot.count()) { await slot.click(); await pg.waitForTimeout(2500); }
    const P = await pg.evaluate(() => window.__app.curPreset());
    const peq = (P.ch[0] && P.ch[0].peq) || [];
    ok(peq.length > 0, `filtri PEQ salvati per la cassa sinistra (${peq.length})`);
    ok(peq.filter(f => f.f >= 5000).every(f => f.q <= 2 && f.g <= 3 && f.g >= -6), 'sopra i 5 kHz solo campane larghe, tra −6 e +3 dB');
    ok(peq.filter(f => f.g > 0).every(f => f.q <= 3), 'gli aumenti sono larghi (Q ≤ 3)');
    ok(P.calib && P.calib.eqLevelV === 2 && Number.isFinite(P.calib.eqLevel), `Prima/Dopo alla pari: differenza di volume calcolata su tutta la banda (${P.calib && P.calib.eqLevel} dB)`);
    const cfg = await lastCfg(pg);
    ok(cfg && cfg.Ch && cfg.Ch[0].Peq.length === peq.filter(f => f.on !== false).length, 'i filtri salvati arrivano al motore');
    await pg.evaluate(()=>{location.hash='#sinottico'});
    await settle(pg);
    const snapshot=()=>pg.evaluate(()=>{const a=window.__app,p=a.curPreset();return JSON.stringify([p.ch,p.calib,p.subs,p.bm,p.limiter,a.D.calib.groups,window.__calM(),window.__blobs])});
    // An unused target is calculated from a saved snapshot even if the wizard
    // has since changed. The same snapshot object and live wizard must survive.
    const isolation=await pg.evaluate(()=>{
      const a=window.__app,c=a.D.calib,p=a.curPreset(),data=JSON.parse(window.__blobs['cal-'+p.id+'.json']);
      const saved=JSON.stringify(data), before=JSON.stringify([c,window.__calM()]);
      const baseline=window.__slotCurveCalc(data,'harman',p).v;
      const changes={maxBoost:0,maxCut:1,limit:100,firstWeight:9,excl:[2],mode:'mix',bm:{on:false,xover:150},art:{on:true,set:'all',hp:100}};
      const old=Object.fromEntries(Object.keys(changes).map(k=>[k,c[k]]));Object.assign(c,changes);
      const live=JSON.stringify([c,window.__calM()]);
      const variant=window.__slotCurveCalc(data,'harman',p).v;
      const wizardUnchanged=live===JSON.stringify([c,window.__calM()]);
      Object.assign(c,old);
      for(const k of Object.keys(old))if(old[k]===undefined)delete c[k];
      return {same:!!baseline&&JSON.stringify(baseline)===JSON.stringify(variant),snapshot:saved===JSON.stringify(data),wizard:wizardUnchanged&&before===JSON.stringify([c,window.__calM()])};
    });
    for(const [k,v] of Object.entries(isolation))ok(v,'target snapshot isolation: '+k);
    // Observe an animation frame before the first synchronous calculation.
    await pg.evaluate(()=>{
      let visible=false;
      const tick=()=>{const b=document.querySelector('[data-a="slot-target"][aria-busy="true"]');if(b&&b.disabled&&/Calcolo/.test(b.textContent)&&[...document.querySelectorAll('[data-a="slot-target"]')].every(x=>x.disabled))visible=true;if(!window.__targetFrameDone)requestAnimationFrame(tick)};
      requestAnimationFrame(tick);
      const run=window.__slotCurveCalc;
      window.__slotCurveCalc=(...args)=>{window.__targetFrameDone=true;window.__targetPainted=visible;window.__slotCurveCalc=run;return run(...args)};
    });
    const original=await snapshot(), outputs=new Set();
    for(const k of ['flat','music','harman','home','saved']){
      await pg.locator('[data-a="slot-target"][data-v="'+k+'"]').click({timeout:4000});
      await pg.waitForFunction(k=>window.__app.curPreset().slotCurve?.key===k,k,{timeout:5000});
      await settle(pg);
      const config=await lastCfg(pg);
      if(k!=='saved')outputs.add(JSON.stringify(config.Ch));
    }
    ok(await pg.evaluate(()=>window.__targetPainted),'first-use calculating button is disabled and appears before compute');
    ok(outputs.size===4,'quattro curve diverse arrivano al motore');
    ok(original===await snapshot(),'la curva salvata ripristina filtri e livelli senza cambiare le misure');
    // Give two valid slots their own measurements and independent targets.
    const ids=await pg.evaluate(()=>{
      const a=window.__app,p=a.curPreset(),d=a.D,clone=JSON.parse(JSON.stringify(p));
      clone.id='second-curve-test';delete clone.slotCurve;
      d.dsp.presets.push(clone);d.calib.slots[1]={id:clone.id,name:'B',date:clone.calib.date};
      window.__blobs['cal-'+clone.id+'.json']=window.__blobs['cal-'+p.id+'.json'];
      a.save();a.renderStatus();return [p.id,clone.id];
    });
    const target=async k=>{
      await pg.locator('[data-a="slot-target"][data-v="'+k+'"]').click({timeout:6000});
      await pg.waitForFunction(k=>window.__app.curPreset().slotCurve?.key===k,k,{timeout:20000});await settle(pg);
      ok(await pg.locator('[data-a="slot-target"][data-v="'+k+'"]').getAttribute('aria-pressed')==='true','selected button: '+k);
    };
    const use=async (page,id)=>{
      await page.locator('[data-a="slot-use"][data-v="'+id+'"]').click();
      await page.waitForFunction(id=>window.__app.D.dsp.cur===id,id);await settle(page);
    };
    await target('harman');
    const warm=JSON.stringify((await lastCfg(pg)).Ch);
    await use(pg,ids[1]);await target('home');
    const cinema=JSON.stringify((await lastCfg(pg)).Ch);
    await use(pg,ids[0]);
    ok(warm!==cinema&&warm===JSON.stringify((await lastCfg(pg)).Ch)&&await pg.locator('[data-v="harman"][data-a="slot-target"]').getAttribute('aria-pressed')==='true','two valid slots retain distinct Warm/Cinema DSP and selection');
    // Wait for the real save() debounce, then pass its serialized bytes and
    // saved blobs to a fresh browser page/context, not an in-memory object.
    await pg.waitForFunction(ids=>{try{const d=JSON.parse(window.__savedCfg);return d.dsp.cur===ids[0]&&d.dsp.presets.find(p=>p.id===ids[0]).slotCurve.key==='harman'&&d.dsp.presets.find(p=>p.id===ids[1]).slotCurve.key==='home'}catch(e){return false}},ids);
    const disk=await pg.evaluate(()=>({cfg:window.__savedCfg,blobs:window.__blobs}));
    const reopened=await open('it',false,disk);
    try{
      await reopened.pg.evaluate(()=>window.__app.applyDSP());await settle(reopened.pg);
      ok(await reopened.pg.locator('[data-a="slot-target"][data-v="harman"]').getAttribute('aria-pressed')==='true'&&warm===JSON.stringify((await lastCfg(reopened.pg)).Ch),'restart restores Warm selection and engine filters from serialized config');
      await use(reopened.pg,ids[1]);
      ok(await reopened.pg.locator('[data-a="slot-target"][data-v="home"]').getAttribute('aria-pressed')==='true'&&cinema===JSON.stringify((await lastCfg(reopened.pg)).Ch),'restart restores Cinema selection and engine filters from serialized config');
      await reopened.pg.locator('[data-a="slot-target"][data-v="flat"]').click();
      await reopened.pg.waitForFunction(()=>window.__app.curPreset().slotCurve?.key==='flat',null,{timeout:20000});
      ok(await reopened.pg.locator('[data-a="slot-target"][data-v="flat"]').getAttribute('aria-pressed')==='true','uncached target after restart uses restored slot measurement blob');
      ok(reopened.errs.length===0,'no browser errors after restart: '+reopened.errs.slice(0,2).join(' | '));
    }finally{await reopened.pg.close()}
    // 3.17.0 moved manual channel editing from Sinottico into DSP.
    await target('saved');
    await pg.evaluate(()=>{location.hash='#dsp'});await settle(pg);
    const edit=async (selector,val)=>{await pg.locator(selector).evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}))},val);await settle(pg)};
    const savedBefore=await pg.evaluate(()=>JSON.parse(JSON.stringify(window.__app.curPreset().ch[0])));
    await edit('[data-ch="0"][data-f="gain"]',-11.1);
    await edit('[data-ch="0"][data-f="delay"]',12.3);
    const savedManual=await pg.evaluate(()=>JSON.stringify(window.__app.curPreset().ch[0]));
    await target('flat');
    const flatBefore=await pg.evaluate(()=>JSON.parse(JSON.stringify(window.__app.curPreset().ch[0])));
    const flatCfg=await lastCfg(pg);
    // il ritardo dipende dalla curva: quello di «Flat» è il suo calcolo più il ritocco fatto a mano nella curva salvata
    const flatFresh=await pg.evaluate(()=>{const p=window.__app.curPreset();return window.__slotCurveCalc(JSON.parse(window.__blobs['cal-'+p.id+'.json']),'flat',p).v.ch[0].delay});
    const wantD=flatFresh+(12.3-savedBefore.delay);
    ok(flatBefore.gain!==-11.1&&Math.abs(flatBefore.delay-wantD)<.002&&Math.abs(flatCfg.Ch[0].DelayMs-wantD)<.002,'Flat calculates levels and its own delay, keeping the manual delay change ('+[flatBefore.delay,wantD]+')');
    await pg.locator('[data-d="sel"][data-k="0"]').click();
    await pg.locator('[data-d="f-add"]').click();await settle(pg);
    await edit('[data-q="'+flatBefore.peq.length+'"][data-f="g"]',-4.7);
    const flatManual=await pg.evaluate(()=>JSON.stringify(window.__app.curPreset().ch[0]));
    const flatEngine=JSON.stringify((await lastCfg(pg)).Ch[0]);
    await target('saved');
    ok(savedManual===await pg.evaluate(()=>JSON.stringify(window.__app.curPreset().ch[0]))&&(await lastCfg(pg)).Ch[0].DelayMs===12.3,'Saved restores manual gain and keeps manual delay; Flat PEQ does not leak');
    await target('flat');
    ok(flatManual===await pg.evaluate(()=>JSON.stringify(window.__app.curPreset().ch[0]))&&flatEngine===JSON.stringify((await lastCfg(pg)).Ch[0]),'manual Flat PEQ returns intact and reaches engine');
    await target('saved');
    // A real packed matching speaker FIR is loaded and retained in engine commands.
    const speaker=await pg.evaluate(async()=>{
      const a=window.__app,p=a.curPreset(),old=p.spk;
      await a.saveSpk({0:{fs:48000,range:[200,12000],peakDb:1,meas:[0,0],corr:[0,1],fir:Float32Array.of(0.8,0.1)}},{});
      p.spk=a.D.spk.id;a.renderStatus();await a.applyDSP();
      return {id:p.spk,old};
    });
    await settle(pg);const spkFir=(await lastCfg(pg)).Ch[0].Spk;
    await target('home');
    ok(!!spkFir&&(await lastCfg(pg)).Ch[0].Spk===spkFir&&await pg.evaluate(id=>window.__app.spkSet()&&window.__app.D.spk.id===id&&document.getElementById('spkWarn').hidden,speaker.id),'speaker FIR remains active, unchanged in engine and no mismatch warning');
    await target('saved');
    ok((await lastCfg(pg)).Ch[0].Spk===spkFir&&await pg.evaluate(()=>window.__app.spkSet()&&document.getElementById('spkWarn').hidden),'Saved keeps matching speaker FIR too');
    await pg.evaluate(async old=>{const a=window.__app;a.curPreset().spk=old||'';await a.setSpk(false);},speaker.old);
    // Stale data, unsupported slots and measurement guard.
    await use(pg,ids[1]);
    await pg.evaluate(()=>{const a=window.__app,p=a.curPreset();window.__blobs['cal-'+p.id+'.json']=JSON.stringify({date:'stale'});});
    await pg.locator('[data-a="slot-target"][data-v="music"]').click();
    await pg.waitForFunction(()=>!document.querySelector('[data-a="slot-target"][aria-busy="true"]'),null,{timeout:15000});
    ok(await pg.evaluate(()=>window.__app.curPreset().slotCurve?.key==='home'),'stale snapshot cannot replace target');
    await pg.evaluate(()=>{const a=window.__app;a.curPreset().calib.mode='mix';a.renderStatus()});
    ok(await pg.locator('.slotTargets').count()===1,'mixed-phase slot has the target selector too (3.19.0: works with FIR)');
    await use(pg,ids[0]);
    const blocked=await pg.evaluate(()=>{
      const a=window.__app,p=a.curPreset();a.E.measuring=true;a.renderStatus();
      const b=document.querySelector('[data-a="slot-target"][data-v="music"]'),disabled=b.disabled;b.click();a.E.measuring=false;a.renderStatus();return disabled&&p.slotCurve.key==='saved';
    });
    ok(blocked,'measurement disables target switching');
    await pg.evaluate(({ids,savedBefore})=>{
      const a=window.__app,d=a.D,p=a.curPreset();
      p.ch[0]=savedBefore;delete p.slotCurve;d.dsp.presets=d.dsp.presets.filter(q=>q.id!==ids[1]);d.calib.slots[1]=null;delete d.dsp.prev;a.save();a.applyDSP();a.renderStatus();
    },{ids,savedBefore});
    await pg.evaluate(()=>{location.hash='#calibrazione'});await settle(pg);
    const sf = await pg.evaluate(() => { const c = window.__app.D.calib, old = c.intensity; c.intensity = 'soft'; c.softFixBig = false; const R1 = window.__calR(true);
      const big = new Set((R1.softBig || []).filter(x => x.kind === 'level').map(x => x.k)), md = Object.entries(R1.ch).filter(([k]) => k !== '3').map(([, r]) => r.delay), allKept = Object.values(R1.ch).every(r => r.trim === 0) && Math.max(...md) - Math.min(...md) < 1e-9;
      c.softFixBig = true; const R2 = window.__calR(true); const fixed = [...big].every(k => R2.ch[k].trim !== 0);
      c.intensity = old; c.softFixBig = false; window.__calR(true); return { allKept, fixed, n: big.size, list: !!R1.softBig, dbg: JSON.stringify(Object.entries(R1.ch).map(([k, r]) => [k, r.trim, r.delay])) + ' big ' + JSON.stringify(R1.softBig) }; });
    ok(sf.list && sf.allKept, '«Delicata»: livelli e ritardi restano come sono (stesso ritardo per tutte le casse)' + (sf.allKept ? '' : ' ' + sf.dbg));
    ok(sf.fixed, `«Delicata»: con «Correggi anche queste» le differenze grandi (${sf.n}) si correggono`);
    const lr = await pg.evaluate(() => { const c = window.__app.D.calib, om = c.mode; const ph = (h, f) => { let re = 0, im = 0; for (let n = 0; n < h.length; n++) { re += h[n] * Math.cos(2 * Math.PI * f * n / 48000); im -= h[n] * Math.sin(2 * Math.PI * f * n / 48000); } return Math.atan2(im, re); };
      const dph = R => [300, 400, 500].map(f => { let d = ph(R.ch[0].fir, f) - ph(R.ch[1].fir, f); d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); return Math.abs(d) * 180 / Math.PI; });
      c.mode = 'mix'; c.linkLR = true; const A1 = window.__calR(true), a = dph(A1); c.linkLR = false; const B1 = window.__calR(true), b = dph(B1); c.linkLR = true; c.mode = om; const R0 = window.__calR(true);
      const dT = Math.abs(R0.ch[0].trim - R0.ch[1].trim), dD = Math.abs(R0.ch[0].delay - R0.ch[1].delay);
      return { a: a.map(v => v.toFixed(1)), b: b.map(v => v.toFixed(1)), ok: Math.max(...a) <= Math.max(...b) + 0.5, lvl: dT === 0 || dT >= 0.5, del: dD === 0 || dD >= 0.1 }; });
    ok(lr.ok, `fase mista: L e R con la stessa correzione di fase (differenza a 300/400/500 Hz: ${lr.a.join('/')}° collegati, ${lr.b.join('/')}° separati)`);
    ok(lr.lvl && lr.del, 'centro L/R: livelli e ritardi uguali quando la differenza è solo rumore della misura');
    const hon = await pg.evaluate(() => { const R = window.__calR(); return Object.values(R.ch).every(r => !r.corr || r.pred.every((v, i) => Math.abs(v - (r.meas[i] + r.corr[i])) < 1e-9)); });
    ok(hon, 'voto onesto: il «dopo» è la stessa misura del «prima» più la correzione (stessa lisciatura)');
    await pg.evaluate(() => { window.__app.D.calib.classic = false; window.__calGo('esp'); window.__calRefresh && window.__calRefresh(); }); await pg.waitForTimeout(1500);
    const ex = await pg.evaluate(() => ['[data-c="expfilt"]', '[data-a="pr-exp"]', '[data-c="expady"]'].map(q => !!document.querySelector('#v-calibrazione ' + q)));
    ok(ex.every(Boolean), 'in «Salva e attiva» ci sono le esportazioni (filtri, preset, Audyssey): ' + ex.join());
    if (ex[2]) { await pg.evaluate(() => document.querySelector('#v-calibrazione [data-c="expady"]').click()); await pg.waitForTimeout(400); }
    ok(await pg.evaluate(() => !document.getElementById('modal').hidden && !!document.querySelector('#mbox [data-a="ady-go"]')), 'Audyssey: prima compare l\'avviso della copia di sicurezza');
    await pg.evaluate(() => { document.querySelector('#mbox [data-a="news-ok"]').click(); });
    if (ex[1]) { await pg.evaluate(() => document.querySelector('#v-calibrazione [data-a="pr-exp"]').click()); await pg.waitForTimeout(400); }
    ok(await pg.evaluate(() => !!document.querySelector('#mbox [data-a="pr-exp-go"]') && !!document.getElementById('prM')), 'preset: finestra con la scelta delle misure');
    ok(errs.length === 0, 'nessun errore nella calibrazione: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5i) Verifica con il microfono: parte davvero (dalla 3.6.0 si fermava subito per un errore nel programma)');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { location.hash = '#calibrazione'; });
    await pg.waitForTimeout(600);
    await pg.evaluate(() => { const c = window.__app.D.calib; c.arr = 'chair'; c.mode = 'fir'; c.classic = true; window.__calGo('fil'); });
    await pg.waitForTimeout(5000);
    await pg.evaluate(() => { const A = window.__app; A.E.running = true; A.D.dsp.on = true; window.__calR && window.__calR(); window.__calRefresh && window.__calRefresh(); });
    await pg.waitForTimeout(800);
    const btn = pg.locator('[data-c="verify"]').first();
    ok(await btn.count() === 1, 'c\'è il pulsante «Misura di verifica»');
    if (await btn.count()) { await pg.evaluate(() => document.querySelector('[data-c="verify"]').click()); await pg.waitForTimeout(5000); }
    const txt = await pg.evaluate(() => document.body.innerText + ' ' + [...document.querySelectorAll('.toast,#toast')].map(e => e.textContent).join(' '));
    ok(!/is not defined/i.test(txt), 'la verifica non si ferma più per l\'errore del programma');
    ok(/scheda virtuale/i.test(txt), 'la verifica arriva fino alla scheda virtuale (qui non c\'è, quindi lo dice)');
    await pg.close();
  }

  console.log('5j) Novità della 3.9.4 all\'apertura dopo l\'aggiornamento (da 3.9.2)');
  {
    const { pg, errs } = await open('it');
    const r = await pg.evaluate(() => { window.__app.news('3.9.4', '3.9.2'); const m = document.getElementById('modal'), t = document.getElementById('mbox').innerText; return { open: !m.hidden, n: document.querySelectorAll('#mbox .newsl li').length, first: document.querySelector('#mbox .newsl li').innerText, title: t.split('\n')[0] }; });
    ok(r.open && /3\.9\.4/.test(r.title) && /Voto della stanza onesto/.test(r.first) && r.n === 8, `si apre «${r.title}», prima voce il voto onesto, ${r.n} voci (le 5 della 3.9.4 e le 3 della 3.9.3)`);
    await pg.close();
  }

  console.log('5c) Scheda a 96 kHz, calibrazione a 48 kHz: i FIR vengono adattati');
  {
    const { pg, errs } = await open('it');
    const r = await pg.evaluate(async () => {
      const A = window.__app, p = A.curPreset(); p.useFir = true; p.firFs = 48000;
      const h = new Float32Array(4096); h[0] = 1; h[200] = 0.5; await A.saveFir(p.id, [h, null, null, null, null, null, null, null]);
      A.E.st = { running: true, input: { name: 'x', ch: 8, rate: 96000 }, output: { name: 'y', ch: 8, rate: 96000 } };
      await A.applyDSP(); await new Promise(r => setTimeout(r, 300));
      const c = window.__cmds.filter(x => x.cmd === 'config').pop().cfg, b = atob(c.Ch[0].Fir);
      return { n: b.length / 4, toast: [...document.querySelectorAll('.toast,#toast')].map(e => e.textContent).join(' ') };
    });
    ok(Math.abs(r.n - 8192) <= 1, `al motore arriva il FIR a 96 kHz (${r.n} campioni invece di 4096)`);
    ok(/96 kHz/.test(r.toast), 'un avviso spiega che i filtri sono stati adattati: ' + r.toast.slice(0, 90));
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5b) CamillaDSP: «Canali ingresso» si salva (bug 3.6.12)');
  {
    const { pg, errs } = await open('it');
    const v = await pg.evaluate(async () => { const s = document.createElement('select'); s.id = 'cInCh'; s.innerHTML = '<option>2</option><option>6</option><option>8</option>'; s.value = '6'; document.body.appendChild(s);
      s.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 300)); s.remove(); return window.__app.D.cam.inCh; });
    ok(v === 6, 'scegliendo 6 canali in ingresso resta 6 (era ' + v + ')');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5c) Bassi per canale (come Dirac ART): calcolo al salvataggio nello slot');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { location.hash = '#calibrazione'; }); await pg.waitForTimeout(800);
    await pg.evaluate(() => { const c = window.__app.D.calib; c.arr = 'chair'; c.mode = 'peq'; c.bm = { on: true, xover: 80 }; window.__calGo('fil'); });
    await pg.waitForTimeout(6000);
    ok(await pg.locator('select[data-v="intens"]').count() === 1, 'c\'è «Intensità della correzione»');
    ok(!(await pg.evaluate(() => /Dirac|Audyssey/.test(document.body.innerText))), 'nella calibrazione non compaiono nomi di altri prodotti');
    const sel = pg.locator('select[data-v="artmode"]');
    ok(await sel.count() === 1, 'c\'è la scelta «Come escono i bassi»');
    // 3.13: i pannelli di Curve e filtri sono a fisarmonica: si apre quello con la scelta
    await pg.evaluate(() => { const p = document.querySelector('select[data-v="artmode"]').closest('.panel.acc.closed'); if (p) p.querySelector('h3').click(); });
    if (await sel.count()) { await sel.selectOption('perch'); await pg.waitForTimeout(800); }
    ok(await pg.evaluate(() => document.body.innerText.includes('45 ms')), 'la nota avvisa del ritardo di circa 45 ms');
    await pg.evaluate(() => window.__calGo('esp')); await pg.waitForTimeout(700); await pg.locator('#avanti .wznext[data-c="toslot"]').click(); await pg.waitForTimeout(30000);
    const r = await pg.evaluate(() => { const A = window.__app, P = A.curPreset(), c = A.D.calib, cfg = window.__cmds.filter(x => x.cmd === 'config').pop();
      return { msg: c.artMsg, art: !!P.artch, srcs: P.artch ? Object.keys(P.artch.taps).length : 0, cfgArt: !!(cfg && cfg.cfg.Art), nTaps: cfg && cfg.cfg.Art ? cfg.cfg.Art.Taps.filter(Boolean).length : 0, sup: cfg ? cfg.cfg.Sup.length : -1 }; });
    ok(r.art ? (r.cfgArt && r.nTaps === r.srcs && r.srcs >= 5 && r.sup === 0) : !!r.msg, 'bassi per canale: o i filtri di tutti i canali arrivano al motore, o un messaggio spiega perché no (' + JSON.stringify(r) + ')');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5c2) Bassi coordinati: lo slot dice se lavorano davvero, avviso con l\'incrocio spento');
  for (const lang of ['it', 'en', 'de']) {
    const { pg, errs } = await open(lang);
    const t = await pg.evaluate(async () => { const A = window.__app, p = A.curPreset(), c = A.D.calib, out = []; location.hash = '#calibrazione'; await new Promise(r => setTimeout(r, 600));
      c.slots[0] = { id: p.id, date: Date.now() }; p.calib = { positions: 1, mode: 'mix', date: new Date().toISOString() }; p.bassCoord = { on: true, set: 'all', hp: 40, mimo: true, mode: 'sum' }; p.bassSup = []; p.bm = { ...p.bm, on: true };
      const see = async () => { window.__calGo('esp'); await new Promise(r => setTimeout(r, 500)); const e = document.querySelector('.slbass'); out.push(e ? e.textContent : ''); };
      await see(); p.calib.positions = 5; await see(); p.bassSup = [{ ch: 0, gainDb: 0, delayMs: 1, hp: 40 }]; await see(); p.bm.on = false; await see(); p.bassCoord.on = false; await see(); return out; });
    const W = { it: ['in attesa', 'spenti dal calcolo', 'attivi', 'solo sul canale LFE', ''], en: ['waiting', 'turned off', 'active', 'only on the film LFE', ''], de: ['wartet', 'abgeschaltet', 'aktiv', 'nur auf dem LFE', ''] }[lang];
    ok(t.every((x, i) => W[i] ? x.includes(W[i]) : x === ''), `slot (${lang}): stato vero dei bassi coordinati (${t.join(' | ')})`);
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5d) Rumore rosa con il microfono in movimento');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { location.hash = '#rta'; }); await pg.waitForTimeout(1500);
    await pg.evaluate(() => { const d = document.querySelector('#v-rta details.zdet'); if (d) d.open = true; });
    const cb = pg.locator('input[data-r="pkmmm"]');
    ok(await cb.count() === 1, 'c\'è la scelta «Microfono in movimento»');
    if (await cb.count()) { await cb.check(); await pg.waitForTimeout(500); }
    ok(await pg.locator('select[data-r="pkms"]').count() === 1 && await pg.evaluate(() => /Misura con il microfono in movimento/.test(document.body.innerText)), 'con il microfono in movimento cambiano durata e pulsante');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5e) Importa: misure esportate e file progetto (bug 3.7.3: il progetto dava «File non valido»)');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { location.hash = '#calibrazione'; }); await pg.waitForTimeout(800);
    const r = await pg.evaluate(async () => {
      const meas = JSON.parse(await (await fetch('/misure.json')).text()); meas.arr = 'bed1';
      const c = window.__app.D.calib; c.arr = 'chair'; window.__calGo('mis'); await new Promise(r => setTimeout(r, 800));
      const out = {};
      for (const [k, file] of [['progetto', { type: 'roomcurve-progetto', v: 1, calib: {}, misure: meas }], ['misure', meas]]) {
        window.cabina.openText = async () => ({ name: k + '.json', text: JSON.stringify(file) });
        const b = [...document.querySelectorAll('[data-c="import"]')][0]; if (!b) { out[k] = 'nessun pulsante'; continue; }
        b.click(); await new Promise(r => setTimeout(r, 1500));
        out[k] = { arr: c.arr, n: window.__calR() ? Object.keys(window.__calR().ch).length : 0 };
      }
      return out; });
    ok(r.progetto && r.progetto.arr === 'bed1' && r.progetto.n > 0, 'Importa accetta il file progetto e prende la disposizione delle misure (' + JSON.stringify(r.progetto) + ')');
    ok(r.misure && r.misure.n > 0, 'Importa accetta le misure esportate');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5f) Profili legati agli slot e pareggio del livello fra slot (idea di hansbkk)');
  {
    const { pg, errs } = await open('it');
    const r = await pg.evaluate(async () => {
      const A = window.__app, D = A.D, w = ms => new Promise(r => setTimeout(r, ms));
      const base = A.curPreset(), mk = (n, t) => { const p = JSON.parse(JSON.stringify(base)); p.id = 'slt' + n; p.name = 'Slot ' + n + ' · prova'; p.lvlTrim = t; D.dsp.presets.push(p); return p; };
      const a = mk(1, -2), b = mk(2, 1.5); D.calib.slots = [{ id: a.id, name: a.name }, { id: b.id, name: b.name }]; D.dsp.on = true;
      const click = sel => { const e = document.querySelector(sel); if (e) e.click(); return !!e; };
      location.hash = '#motore'; await w(600);
      click('[data-a="prof"][data-v="film"]'); await w(400);
      const box = document.getElementById('eProfSlot'); const hasBox = !!box;
      A.setPreset(a.id); if (box) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); } await w(200);
      click('[data-a="prof"][data-v="music"]'); await w(200); A.setPreset(b.id); await w(200);
      click('[data-a="prof"][data-v="film"]'); await w(300); const afterFilm = D.dsp.cur;
      const trimA = A.slotTrim();
      click('[data-a="prof"][data-v="music"]'); await w(300); const afterMusic = D.dsp.cur, trimB = A.slotTrim();
      D.dsp.on = false; const trimOff = A.slotTrim(); D.dsp.on = true;
      location.hash = '#rta'; await w(800);
      const det = document.querySelector('#rtaView details.zdet'); if (det) det.open = true; await w(100);
      const panel = /Pareggia il livello degli slot/.test(document.getElementById('rtaView')?.innerText || '');
      D.profSlotOn=false;a.calib={mode:'mix',target:'music'};b.calib={mode:'peq',target:'flat'};a.useFir=true;b.useFir=false;a.ch[0].gain=-2;a.ch[0].delay=3;a.ch[0].peq=[{on:true,type:'peaking',f:100,g:-3,q:1}];b.ch[0].gain=1;b.ch[0].delay=7;b.ch[0].peq=[];
      a.bassMimo=true;a.bassSup=[{ch:0,gainDb:-6,delayMs:2,inv:false}];a.bassCoord={on:true,set:'front',hp:40,mimo:true,mode:'sum',stereo:false,sides:{}};a.calChoice={target:'music',mode:'mix',art:a.bassCoord};
      b.bassMimo=false;b.bassSup=[];b.bassCoord={on:false,set:'front',hp:40,mimo:true,mode:'sum',stereo:false,sides:{}};b.calChoice={target:'flat',mode:'peq',art:b.bassCoord};
      a.upmix='auto';b.upmix='off';D.calib.target='flat';D.calib.mode='peq';delete D.calib.groups;D.calib.art={...b.bassCoord};A.setPreset(a.id);D.profile='music';D.vol=-12;D.balance=2;D.mute=true;D.loud=true;D.tone={film:{b:1,t:0,d:0},music:{b:4,t:2,d:0},night:{b:0,t:0,d:5}};D.calib.art.on=true;A.syncCalChoice();A.save();
      A.setPreset(b.id);const firstB={art:D.calib.art.on,target:D.calib.target,mode:D.calib.mode};D.profile='film';D.vol=-20;D.balance=-1;D.mute=false;D.loud=false;D.tone={film:{b:-2,t:1,d:3},music:{b:0,t:0,d:0},night:{b:0,t:0,d:3}};A.save();
      const seq=[];for(let i=0;i<3;i++){A.setPreset(a.id);seq.push(D.calib.art.on);A.setPreset(b.id);seq.push(D.calib.art.on)}A.setPreset(a.id);
      const backA={vol:D.vol,balance:D.balance,profile:D.profile,tone:D.tone.music.b,mute:D.mute,loud:D.loud,art:D.calib.art.on,target:D.calib.target,mode:D.calib.mode,mimo:a.bassMimo,upmix:a.upmix,gain:a.ch[0].gain,delay:a.ch[0].delay,peq:a.ch[0].peq.length,fir:a.useFir};
      A.setPreset(b.id);const backB={vol:D.vol,balance:D.balance,profile:D.profile,tone:D.tone.film.b,mute:D.mute,loud:D.loud,art:D.calib.art.on,target:D.calib.target,mode:D.calib.mode,mimo:b.bassMimo,upmix:b.upmix,gain:b.ch[0].gain,delay:b.ch[0].delay,peq:b.ch[0].peq.length,fir:b.useFir};
      return { hasBox, afterFilm, afterMusic, trimA, trimB, trimOff, panel, ida: a.id, idb: b.id, firstB, seq, backA, backB };
    });
    ok(r.hasBox, 'casella «Ogni profilo ricorda il suo slot» presente con 2 slot');
    ok(r.afterFilm === r.ida && r.afterMusic === r.idb, 'cambiando profilo si passa allo slot legato (' + r.afterFilm + ', ' + r.afterMusic + ')');
    ok(r.trimA === -2 && r.trimB === 1.5 && r.trimOff === 0, 'ritocco di livello dello slot applicato solo con «Dopo» (' + [r.trimA, r.trimB, r.trimOff] + ')');
    ok(r.panel, 'pagina RTA: riquadro «Pareggia il livello degli slot»');
    ok(!r.firstB.art&&r.firstB.target==='flat'&&r.firstB.mode==='peq'&&JSON.stringify(r.seq)==='[true,false,true,false,true,false]', '2 profili pronti: Bassi coordinati acceso nel primo, spento nel secondo, avanti/indietro 3 volte ' + JSON.stringify({firstB:r.firstB,seq:r.seq}));
    ok(r.backA.vol===-12&&r.backA.balance===2&&r.backA.profile==='music'&&r.backA.tone===4&&r.backA.mute&&r.backA.loud&&r.backA.art&&r.backA.target==='music'&&r.backA.mode==='mix'&&r.backA.mimo&&r.backA.upmix==='auto'&&r.backA.gain===-2&&r.backA.delay===3&&r.backA.peq===1&&r.backA.fir&&r.backB.vol===-20&&r.backB.balance===-1&&r.backB.profile==='film'&&r.backB.tone===-2&&!r.backB.mute&&!r.backB.loud&&!r.backB.art&&r.backB.target==='flat'&&r.backB.mode==='peq'&&!r.backB.mimo&&r.backB.upmix==='off'&&r.backB.gain===1&&r.backB.delay===7&&r.backB.peq===0&&!r.backB.fir, 'ogni profilo resta suo: Bassi coordinati, All Channels, Film/Musica/Notte, toni, volume, bilanciamento, muto, loudness, curva, FIR/PEQ, livelli e ritardi ' + JSON.stringify({backA:r.backA,backB:r.backB}));
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5g) Novità dopo un aggiornamento da una versione vecchia: finestra entro lo schermo e chiudibile');
  {
    const { pg, errs } = await open('it');
    await pg.setViewportSize({ width: 1280, height: 600 });
    const r = await pg.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      window.__app.news('3.7.7', '3.0.9'); await w(300);
      const m = document.getElementById('mbox'), b = m.querySelector('[data-a="news-ok"]'), rb = b.getBoundingClientRect();
      const n = m.querySelectorAll('.newsl li').length, inView = rb.bottom <= innerHeight && rb.top >= 0, fits = m.getBoundingClientRect().height <= innerHeight;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await w(100);
      return { n, inView, fits, closed: document.getElementById('modal').hidden };
    });
    ok(r.n <= 8 && r.fits && r.inView, 'novità: al massimo 8 voci, finestra dentro lo schermo, «Ho capito» visibile (' + JSON.stringify(r) + ')');
    ok(r.closed, 'novità: Esc chiude la finestra');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5h) Novità della 3.8.1 tradotte in italiano, inglese e tedesco');
  for (const [lang, expected] of [['it', 'Traduzione tedesca migliorata'], ['en', 'Improved German translation'], ['de', 'Deutsche Übersetzung überarbeitet']]) {
    const { pg, errs } = await open(lang);
    const text = await pg.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      window.__app.news('3.8.1', '3.8.0'); await w(300);
      return document.getElementById('mbox').innerText;
    });
    ok(text.includes(expected), 'novità 3.8.1 tradotte in ' + lang);
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5i) Novità della 3.8.2 tradotte in italiano, inglese e tedesco');
  for (const [lang, expected] of [['it', 'DSP attivo e spento ora si distinguono davvero'], ['en', 'DSP on/off now works as expected'], ['de', 'DSP-Ein/Aus arbeitet jetzt wie erwartet']]) {
    const { pg, errs } = await open(lang);
    const text = await pg.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      window.__app.news('3.8.2', '3.8.1'); await w(300);
      return document.getElementById('mbox').innerText;
    });
    ok(text.includes(expected), 'novità 3.8.2 tradotte in ' + lang);
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5k) DSP spento = bypass reale');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { window.__app.curPreset().ch[0].peq = [{ on: true, type: 'peaking', f: 100, g: -6, q: 1 }]; });
    await pg.locator('#bDsp').click(); await settle(pg);
    const off = await lastCfg(pg);
    await pg.locator('#bDsp').click(); await settle(pg);
    const active = await lastCfg(pg);
    ok(off.Bypass === true, 'il pulsante DSP in alto invia il bypass quando è spento');
    ok(active.Bypass === false && active.Ch[0].Peq.length === 1, 'il pulsante DSP in alto applica i filtri quando è acceso');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5h) Prima/Dopo: il clic sul testo funziona anche mentre lo stato si aggiorna');
  {
    const { pg, errs } = await open('it');
    const r = await pg.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), D = window.__app.D, on0 = D.dsp.on;
      const b = document.getElementById('bAB'), small = b.querySelector('small');
      const t = setInterval(() => window.__on && window.__on.engine && window.__on.engine({ ev: 'meters', inp: [0, 0], outp: [0, 0] }), 20);
      const rc = small.getBoundingClientRect(), x = rc.left + rc.width / 2, y = rc.top + rc.height / 2;
      const hit = document.elementFromPoint(x, y);
      hit.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: x, clientY: y })); await w(80);
      const hit2 = document.elementFromPoint(x, y);
      hit2.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: x, clientY: y }));
      hit2.click(); await w(200); clearInterval(t);
      return { same: hit === hit2, isBtn: hit === b, changed: D.dsp.on !== on0 };
    });
    ok(r.isBtn && r.same, 'Prima/Dopo: il clic sulla scritta piccola arriva al pulsante (' + JSON.stringify(r) + ')');
    ok(r.changed, 'Prima/Dopo: il clic cambia davvero');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5w) La strada in quattro passi: sempre in alto, un solo pulsante grande, una domanda alla volta');
  {
    const { pg, errs } = await open('it', true);
    await pg.setViewportSize({ width: 1280, height: 800 });
    const r = await pg.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), out = {}, q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)], see = e => !!(e && e.offsetParent);
      location.hash = '#calibrazione'; await w(900);
      out.bar = qa('#strada .stp button span').map(e => e.textContent); out.wzon = document.body.classList.contains('wzon');
      out.shell = getComputedStyle(q('.top')).display === 'none' && !!q('.side.shell #shNav') && location.hash === '#calibrazione';
      out.seen = [];
      for (const k of ['imp', 'mic', 'vol', 'dis', 'mis', 'fil', 'esp']) { window.__calGo(k); await w(500);
        const nx = q('#avanti .wznext'), b = nx && nx.getBoundingClientRect();
        out.seen.push({ k, passo: (q('#strada .cur span') || {}).textContent, riga: q('#strada .stw').textContent, n: qa('.wznext').filter(see).length, x: b && Math.round(innerWidth - b.right), y: b && Math.round(innerHeight - b.bottom), back: !!q('#avanti .wzback') }); }
      { const m = window.__calM(); m.positions = m.positions.slice(0, 1); await window.__calSetM(m); window.__app.D.calib.cur = 1; }
      window.__calGo('mis'); await w(400); out.fermo = q('#avanti .wznext').textContent;
      { const E = window.__app.E; E.st = { input: { name: 'CABLE', ch: 8, rate: 48000 }, output: { name: 'Scheda USB', ch: 8, rate: 48000 } }; E.running = true; } window.__app.renderStatus(); window.__calRefresh(); await w(500);
      out.misNow = q('#avanti .wznext').dataset.c === 'meas' && !q('#avanti .wznext').disabled;
      out.noMc = !q('[data-c="mccen"]') && !q('[data-c="zero"]') && !q('[data-c="nullt"]');
      const sq = q('#calView [data-c="sq"][data-v="mis"]'); if (sq) { sq.click(); await w(400); } out.timer = !!q('[data-v="wtimer"]');
      out.classic = !qa('button').some(b => b.offsetParent && /Avanzate/.test(b.textContent));
      location.hash = '#impostazioni'; await w(300); out.wzoff = !document.body.classList.contains('wzon');
      out.noAI = !q('a[href="#assistente"]') && !/Ollama/.test(document.body.innerText); out.reset = !!q('[data-a="cfg-reset"]');
      const t = q('#v-impostazioni').innerText; out.about = ['Alessandro Orlandini', 'Mauro Ottonello', 'Stefano Barucchi', 'cheekit56'].every(x => t.includes(x));
      return out;
    });
    ok(r.bar.join('|') === 'Collega|Misura|Ascolta|Salva' && r.wzon, 'la strada: quattro passi in alto (' + r.bar.join(', ') + ')');
    ok(r.seen.map(x => x.passo).join() === 'Collega,Collega,Misura,Misura,Misura,Ascolta,Salva', 'ogni schermata sta nel suo passo: ' + r.seen.map(x => x.passo).join());
    ok(r.seen.every(x => x.n === 1 && x.back), 'in ogni schermata un solo pulsante grande e «Indietro»: ' + JSON.stringify(r.seen.map(x => [x.k, x.n, x.back])));
    ok(new Set(r.seen.map(x => x.x + ',' + x.y)).size === 1, 'il pulsante grande è sempre nello stesso posto: ' + [...new Set(r.seen.map(x => x.x + ',' + x.y))].join(' '));
    ok(r.seen.every(x => /^Passo [1-4] di 4: ?\S/.test(x.riga)), 'la riga dice il passo e cosa manca: ' + r.seen.map(x => x.riga).join(' | '));
    ok(/audio/.test(r.fermo), 'Misura con l\'audio fermo: il pulsante grande sistema o avvia l\'audio (' + r.fermo + ')');
    ok(r.timer, 'Misura: c\'è il timer per allontanarsi');
    ok(r.shell, 'all\'avvio si apre la strada a tutto schermo con il pannello a sinistra');
    ok(r.noMc && r.misNow, 'Misura: niente zero, centratura e null test; si misura subito');
    ok(r.about, 'Opzioni > Informazioni: crediti Alessandro, Mauro, Stefano Barucchi, cheekit56');
    ok(r.classic, 'niente finestre Avanzate in Semplice');
    ok(r.wzoff, 'fuori dalla calibrazione la pagina torna normale');
    ok(r.noAI, 'assistente IA tolto dall\'interfaccia');
    ok(r.reset, 'Opzioni: c\'è «Ricomincia da capo»');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5k) Curva calcolata per la stanza: proposta, «Da dove viene», «Usala come base»');
  {
    const { pg, errs } = await open('it', true);
    await pg.evaluate(() => { location.hash = '#calibrazione'; }); await pg.waitForTimeout(800);
    await pg.evaluate(() => { const c = window.__app.D.calib; c.arr = 'chair'; c.mode = 'peq'; c.room = {}; window.__calGo('imp'); });
    await pg.waitForTimeout(900); await pg.evaluate(() => document.querySelector('[data-c="sq"][data-v="room"]').click()); await pg.waitForTimeout(600);
    ok(await pg.locator('[data-v="roomdist"]').count() === 1 && await pg.locator('[data-c="ddpick"][data-k="roomspk"]').count() === 9 && await pg.locator('[data-c="ddpick"][data-k="roomfurn"]').count() === 6, 'Impianto: dati della stanza facoltativi (dimensioni, distanza, 8 tipi di casse e 5 arredamenti, più «Non so»)');
    { const up = await pg.evaluate(() => { const b = document.querySelector('[data-c="ddopen"]'); b.click(); const l = b.parentElement.querySelector('.ddl'), r1 = l.getBoundingClientRect(), r0 = b.getBoundingClientRect(); const o = r1.bottom <= r0.top + 1 && getComputedStyle(l).display !== 'none'; document.body.click(); return o; });
      ok(up, 'Impianto: le tendine si aprono verso l\'alto'); }
    await pg.evaluate(() => { window.__app.D.calib.mics[0].deviceId = ''; window.__calGo('mic'); }); await pg.waitForTimeout(900);
    ok(await pg.locator('#avanti [data-c="hasmic"][data-v="0"]').count() === 1 || await pg.locator('#calView [data-c="hasmic"]').count() === 2, 'Microfono: si può dire che il microfono non c\'è');
    await pg.evaluate(() => document.querySelector('[data-c="hasmic"][data-v="0"]').click()); await pg.waitForTimeout(1500);
    ok(await pg.evaluate(() => window.__app.D.calib.step === 'geo' && !!document.querySelector('.geohead') && window.__app.D.calib.hasMic === false), '«No, non ce l\'ho» apre la pianta con casse trascinabili');
    await pg.evaluate(() => document.querySelector('.geohead button').click()); await pg.waitForTimeout(1200);
    ok(await pg.evaluate(() => ['imp', 'mic'].includes(window.__app.D.calib.step) && window.__app.D.calib.hasMic === true && !!document.querySelector('#strada .stp')), 'dalla pianta si torna alla strada con il microfono');
    await pg.evaluate(() => window.__calGo('fil')); await pg.waitForTimeout(5000);
    const before = await pg.evaluate(() => JSON.stringify(window.__app.D.calib.groups.fr.pts));
    await pg.evaluate(() => document.querySelector('[data-c="wroom"]').click()); await pg.waitForTimeout(2500);
    const t1 = await pg.evaluate(() => (document.querySelector('.wzroombox') || {}).innerText || '');
    ok(/Da dove viene/.test(t1) && /Affidabilità: bassa/.test(t1) && /Sotto \d+ Hz/.test(t1), 'senza dati la proposta c\'è lo stesso, con affidabilità bassa e la spiegazione');
    ok(JSON.stringify(await pg.evaluate(() => window.__app.D.calib.groups.fr.pts)) === before, 'la proposta non cambia la curva da sola');
    // dati della stanza inseriti: l'affidabilità sale
    await pg.evaluate(() => { const c = window.__app.D.calib; c.room = { l: 5.5, w: 4.2, h: 2.7, dist: 3, spk: 'dome', furn: 'furn' }; window.__calGo('imp'); });
    await pg.waitForTimeout(800); await pg.evaluate(() => window.__calGo('fil')); await pg.waitForTimeout(4000);
    if (!(await pg.locator('.wzroombox').count())) { await pg.evaluate(() => document.querySelector('[data-c="wroom"]').click()); await pg.waitForTimeout(1500); }
    const t2 = await pg.evaluate(() => (document.querySelector('.wzroombox') || {}).innerText || '');
    ok(/Affidabilità: (media|alta)/.test(t2) && /62 m³ · inserito/.test(t2) && /3 m · inserito/.test(t2), 'con i dati inseriti l\'affidabilità sale e il riquadro dice da dove viene ogni dato');
    await pg.evaluate(() => document.querySelector('[data-c="ruse"]').click()); await pg.waitForTimeout(4000);
    const g = await pg.evaluate(() => window.__app.D.calib.groups.fr);
    ok(g.base === 'custom' && g.pts.length > 6 && g.pts.some(p => p.f >= 8000 && p.db < -2), '«Usala come base»: la proposta diventa la curva con i punti trascinabili');
    ok(await pg.evaluate(() => !document.querySelector('.wzroombox')), 'dopo «Usala come base» il riquadro si chiude');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('6) Pagina DSP');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { localStorage.setItem('rc-theme', 'light'); location.reload(); }); await pg.waitForTimeout(1500); await pg.evaluate(() => { const m = document.getElementById('modal'); if (m) m.hidden = true; });   // qui si prova il tema chiaro
    await pg.evaluate(() => { location.hash = '#dsp'; }); await pg.waitForTimeout(1500);
    ok(await pg.locator('#hrNote').count() === 1 && await pg.locator('#lmA').count() === 1, 'c\'è il margine automatico con la sua nota');
    ok(/è calcolata/.test(await pg.locator('#dsNote').innerText()), 'grafico con le misure: dice che il risultato è un calcolo');
    await pg.evaluate(() => { window.__calData = () => null; window.__dspGraph(); }); await pg.waitForTimeout(100);
    ok(/solo la correzione applicata/.test(await pg.locator('#dsNote').innerText()), 'grafico senza misure: dice che c\'è solo la correzione');
    const gr = await pg.evaluate(async () => {   // misure e FIR inventati: un mezzo impulso abbassa tutto di 6 dB
      const A = window.__app, p = A.curPreset(), G = window.CinemaCal.GRID, w = ms => new Promise(r => setTimeout(r, ms)), note = () => document.getElementById('dsNote').innerText;
      window.__calData = () => ({ meas: G.map(f => 6 * Math.sin(Math.log2(f))), target: G.map(() => 0) }); p.useFir = true; p.ch.forEach(c => { c.peq = []; }); A.FIRS[p.id] = p.ch.map(() => Float32Array.of(0.5));
      window.__dspGraph(); await w(200);
      const cv = document.getElementById('dsGraph'), im = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height), dpr = window.devicePixelRatio || 1;
      const rows = (r, g, b) => { const c = {}; for (let y = 40 * dpr | 0; y < cv.height - 30 * dpr; y++) for (let x = 50 * dpr | 0; x < cv.width; x++) { const i = (y * cv.width + x) * 4; if (im.data[i + 3] > 200 && Math.abs(im.data[i] - r) + Math.abs(im.data[i + 1] - g) + Math.abs(im.data[i + 2] - b) < 40) c[y] = (c[y] || 0) + 1; } return c; };
      const n = o => Object.values(o).reduce((a, b) => a + b, 0), blu = rows(76, 155, 232), on = note(); A.D.dsp.firOff = true; window.__dspGraph(); await w(200); const off = note(); A.D.dsp.firOff = false;
      return { theme: window.RC_THEME, dark: n(rows(61, 71, 84)), blueRows: Object.keys(blu).length, blue: n(blu), on, off };
    });
    ok(gr.theme === 'light' && gr.dark > 60, 'tema chiaro: la curva misurata si vede sul bianco (' + gr.dark + ' punti scuri)');
    ok(gr.blue > 100 && gr.blueRows <= 6, 'FIR che abbassa tutto: correzione piatta su una riga sola (' + gr.blueRows + ')');
    ok(/comprende i filtri FIR/.test(gr.on) && /FIR sono spenti/.test(gr.off), 'il grafico dice se i FIR sono compresi o spenti');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }


  console.log('6b) 3.16.20: percorso uguale in Semplice ed Esperto, Input, Misura, Curva, Sinottico');
  {
    const names = {}, imp = {};
    for (const ui of ['simple', 'expert']) {
      const { pg, errs } = await open('it'); const L = ui === 'simple' ? 'Semplice' : 'Esperto';
      await pg.evaluate(u => { window.__app.D.ui = u; window.__app.D.guide.on = true; window.__app.save(); location.hash = '#calibrazione'; }, ui); await pg.waitForTimeout(900);
      await pg.setViewportSize({ width: 1280, height: 720 });
      const M0 = await pg.evaluate(() => JSON.stringify(window.__calM().positions.map(p => p && p.date + Object.keys(p.ch))));
      names[ui] = await pg.evaluate(() => [...document.querySelectorAll('#strada .stp span')].map(e => e.textContent).join('|'));
      const seen = []; await pg.evaluate(() => window.__calGo('imp')); await pg.waitForTimeout(400);
      for (const s of ['imp', 'mic', 'vol', 'dis', 'mis', 'fil', 'esp']) {
        await pg.evaluate(s => window.__calGo(s), s); await pg.waitForTimeout(500);
        seen.push(await pg.evaluate(s => { const vis = e => e && e.offsetParent && (r => r.top >= 0 && r.bottom <= innerHeight + 1)(e.getBoundingClientRect()), all = q => [...document.querySelectorAll(q)].filter(e => e.offsetParent), n = document.querySelector('#avanti .wznext'), t = document.querySelector('#avanti .wzback');
          return { s, cur: document.querySelector('#strada .cur span').textContent, h: (document.querySelector('#calView .wzhead h1') || {}).textContent || '', step: window.__app.D.calib.step, nav: all('#strada .stp').length, one: all('.wznext').length, tor: all('.wzback').length, back: vis(t) && !t.disabled, next: vis(n) }; }, s));
        if (s === 'imp') ok(/Alessandro Orlandini, Mauro Ottonello e Stefano Barucchi, con la collaborazione di cheekit56/.test(await pg.evaluate(() => document.body.innerText + document.querySelector('#v-impostazioni').textContent)), L + ': crediti completi');
      }
      ok(seen.every(x => x.step === x.s && x.nav === 1 && x.h), L + ': una sola strada in alto e un titolo in ogni schermata ' + JSON.stringify(seen.filter(x => x.step !== x.s || x.nav !== 1 || !x.h)));
      ok(seen.every(x => x.back && x.next && x.one === 1 && x.tor === 1), L + ': «Indietro» e un solo pulsante grande, in vista a 1280x720 in ogni schermata ' + JSON.stringify(seen.filter(x => !x.back || !x.next || x.one !== 1 || x.tor !== 1)));
      for (let j = 0; j < 6; j++) { await pg.click('#avanti .wzback'); await pg.waitForTimeout(300); }
      ok(await pg.evaluate(() => window.__app.D.calib.step) === 'imp', L + ': con Indietro si torna fino all\'impianto');
      ok(await pg.evaluate(() => JSON.stringify(window.__calM().positions.map(p => p && p.date + Object.keys(p.ch)))) === M0, L + ': cambiando passo le misure restano');
      // Misura: ordine dei punti (con l'audio acceso il pulsante grande misura)
      await pg.evaluate(() => { const E = window.__app.E; E.st = E.st || { input: { name: 'CABLE', ch: 8, rate: 48000 }, output: { name: 'Scheda USB', ch: 8, rate: 48000 } }; E.running = true; window.__calGo('mis'); }); await pg.waitForTimeout(400);
      const say = async (keep, cur) => pg.evaluate(async ([keep, cur]) => { const m = JSON.parse(JSON.stringify(window.__M9 || (window.__M9 = window.__calM()))); m.positions = m.positions.map((p, i) => keep.includes(i) ? p : null); await window.__calSetM(m); window.__app.D.calib.cur = cur; window.__calGo('imp'); window.__calGo('mis'); await new Promise(r => setTimeout(r, 600)); return { t: document.querySelector('.wznextpt, .misg .next').innerText, b: document.querySelector('#avanti [data-c="meas"]').textContent, cur: window.__app.D.calib.cur }; }, [keep, cur]);
      { const r = await say([0, 1, 2, 3, 4], 0); ok(/punto 6/.test(r.t) && /punto 6/.test(r.b) && r.cur === 5, L + ': 5 punti fatti su 9, tocca al 6 e non all\'1: ' + r.t.replace(/\n/g, ' ')); }
      { const r = await say([0, 2, 3], 1); ok(/punto 2/.test(r.b), L + ': un punto che manca in mezzo resta quello scelto'); }
      { const r = await say([0, 1, 2, 3, 4, 5, 6, 7, 8], 4); ok(/Tutti i 9 punti sono misurati/.test(r.t) && /non si ricomincia/.test(r.t) && /Rimisura il punto 1/.test(r.b), L + ': a punti finiti si va avanti, la rimisura è a parte e non obbligatoria'); }
      { const r = await say([], 3); ok(/punto 4/.test(r.b), L + ': senza misure resta il punto scelto dall\'utente'); }
      await say([0, 1, 2, 3, 4, 5, 6, 7, 8], 0);
      if (ui === 'simple') { await pg.click('#calView [data-c="sq"][data-v="mis"]'); await pg.waitForTimeout(400); }
      imp[ui] = await pg.evaluate(() => [...document.querySelectorAll('#calView .wzimp button')].filter(e => e.offsetParent).map(e => e.textContent).join('|'));
      await pg.click('#calView .wzimp [data-c="allmeas"]'); await pg.waitForTimeout(300); ok(await pg.isVisible('#mzBox canvas'), L + ': «Tutte le misure» apre il grafico'); await pg.click('#mzBox [data-mz="close"]');
      // Curva: la zona scritta è quella che il filtro corregge davvero
      const zr = await pg.evaluate(async () => { const c = window.__app.D.calib, out = []; for (const lim of [300, 500, 1000, 20000]) { c.limit = lim; c.mode = 'fir'; await window.__calSetM(window.__calM()); window.__calGo('imp'); window.__calGo('fil'); await new Promise(r => setTimeout(r, 900)); const R = window.__calR(), k = 0, G = window.CinemaCal.GRID, q = R.ch[k]; let top = 0; q.corr.forEach((v, i) => { if (Math.abs(v) > 0.05) top = G[i]; }); out.push({ lim, kept: !!q.kept, top, t: (document.querySelector('.rngh') || {}).textContent || '', z: (document.querySelector('#calView .leg').textContent.match(/zona corretta: [^–]*– ([\d.,]+ k?Hz)/) || [])[1] || '' }); } return out; });
      ok(zr.every(x => x.kept ? /già a posto/.test(x.t) && !x.z : x.lim >= 20000 ? /20 kHz/.test(x.z) : x.top <= x.lim * 1.25 && /non si tocca/.test(x.t) && x.z.replace(/[^\d]/g, '').startsWith(String(x.lim)[0])), L + ': fin dove corregge è scritto giusto ' + JSON.stringify(zr));
      // Input
      await pg.evaluate(() => { location.hash = '#motore'; window.__app.D.eng.kind = 'native'; window.__app.D.eng.mode = 'asio'; window.__app.D.eng.modeSet = true; window.__app.renderDevs(); }); await pg.waitForTimeout(400);
      const iv = await pg.evaluate(() => Object.fromEntries(['#eIn', '#eOut', '#bEng', '#eMode', '#asioMapBox', '#tBtns', '#refBox'].map(s => [s, !!(document.querySelector(s) && document.querySelector(s).checkVisibility({ contentVisibilityAuto: true, opacityProperty: false }) && !(d => d && !d.open)(document.querySelector(s).closest('details')) && document.querySelector(s).getBoundingClientRect().height > 0)])));
      if (ui === 'simple') {
        ok(iv['#eIn'] && iv['#eOut'] && iv['#bEng'] && !iv['#eMode'] && !iv['#asioMapBox'] && !iv['#tBtns'] && !iv['#refBox'], 'Input Semplice: in vista solo le quattro cose che servono ' + JSON.stringify(iv));
        for (const [p, x] of [['#asioMapPanel', '#asioMapBox'], ['#testPanel', '#tBtns'], ['#refPanel', '#refBox']]) { await pg.click(p + ' > h3'); await pg.waitForTimeout(150); ok(await pg.isVisible(x), 'Input Semplice: ' + p + ' si apre'); }
        await pg.click('#inMode > summary'); await pg.waitForTimeout(150); ok(await pg.isVisible('#eMode'), 'Input Semplice: il collegamento si apre');
        await pg.evaluate(() => window.__app.renderDevs()); ok(await pg.isVisible('#tBtns') && await pg.isVisible('#eMode'), 'Input Semplice: quello che apri resta aperto');
      } else ok(Object.values(iv).every(Boolean), 'Input Esperto: tutto in vista ' + JSON.stringify(iv));
      // Sinottico: le due colonne finiscono quasi insieme
      await pg.setViewportSize({ width: 1366, height: 900 }); await pg.evaluate(() => { location.hash = '#sinottico'; }); await pg.waitForTimeout(500);
      const sy = await pg.evaluate(() => { const c = [...document.querySelectorAll('.syncol')].map(e => e.getBoundingClientRect().height), ids = ['volRange', 'balRange', 'profRow', 'eAutoProf', 'tones', 'upOff', 'upAuto', 'bDsp', 'bVib', 'sumMain', 'eInfo']; return { c, miss: ids.filter(i => !document.querySelector('#v-sinottico #' + i)), met: document.querySelectorAll('#v-sinottico .met .ch').length }; });
      ok(!sy.miss.length && sy.met === 16 && Math.min(...sy.c) / Math.max(...sy.c) > 0.75 /* con i caratteri larghi di alcuni Linux qualche nota va a capo */, L + ': Sinottico con tutte le funzioni e colonne piene ' + JSON.stringify(sy));
      // 3.16.21: volume una volta sola, pagina corta, volume e muto funzionano
      const vo = await pg.evaluate(async () => { const W = ms => new Promise(r => setTimeout(r, ms)), q = s => [...document.querySelectorAll('#v-sinottico ' + s)].filter(e => e.offsetParent), n = ['[data-a="v-up"]', '[data-a="v-dn"]', '[data-a="mute"]', '#volRange'].map(s => q(s).length), A = window.__app, v0 = A.D.vol; document.activeElement && document.activeElement.blur(); q('[data-a="v-dn"]')[0].click(); await W(250); const v1 = A.D.vol, t1 = document.querySelector('#bigVol').textContent; q('[data-a="mute"]')[0].click(); await W(250); const m = A.D.mute, tm = document.querySelector('#bMute').textContent; q('[data-a="mute"]')[0].click(); await W(100); q('[data-a="v-up"]')[0].click(); await W(100); return { n, v0, v1, t1, m, tm, v2: A.D.vol, mu: A.D.mute, h: document.documentElement.scrollHeight }; });
      ok(vo.n.join() === '1,1,1,1' && vo.v1 < vo.v0 && vo.m && /Muto attivo/.test(vo.tm) && !vo.mu && Math.abs(vo.v2 - vo.v0) < 1e-9 && vo.t1.includes(vo.v1.toFixed(1)), L + ': volume e muto una volta sola nel Sinottico, e funzionano ' + JSON.stringify(vo));
      ok(vo.h <= (ui === 'simple' ? 960 : 1200), L + ': Sinottico corto (prima 1378 px): ' + vo.h);
      ok(errs.length === 0, L + ': nessun errore: ' + errs.slice(0, 2).join(' | ')); await pg.close();
    }
    ok(names.simple === names.expert && names.simple === 'Collega|Misura|Ascolta|Salva', 'stessi nomi dei passi in Semplice ed Esperto: ' + names.simple);
    ok(imp.simple === imp.expert && /\.mdat/.test(imp.simple) && /WAV/.test(imp.simple) && /Tutte le misure/.test(imp.simple), 'Misura: stessi import nelle due modalità: ' + imp.simple);
  }

  console.log('6c) 3.16.21: immagine di sfondo e tema, due scelte separate');
  {
    const { pg, errs } = await open('it'); const st = () => pg.evaluate(() => ({ bg: document.documentElement.classList.contains('withbg'), light: document.documentElement.classList.contains('light'), img: getComputedStyle(document.body, '::before').backgroundImage, pe: getComputedStyle(document.body, '::before').pointerEvents, z: getComputedStyle(document.body, '::before').zIndex, y: document.querySelector('#bgY').classList.contains('act'), save: JSON.stringify([window.__app.D.calib.slots, window.__app.D.dsp.presets, window.__app.D.tone]) }));
    const opz = async () => { await pg.evaluate(() => { const m = document.getElementById('modal'); if (m) m.hidden = true; location.hash = '#impostazioni'; }); await pg.waitForTimeout(500); };
    await opz(); const a = await st(); ok(a.bg && a.y && !a.light && /sfondo-scuro/.test(a.img) && a.pe === 'none' && a.z === '-1', 'di partenza: scuro con immagine; l\'immagine sta dietro e non prende i clic');
    await pg.click('#bgN'); await pg.waitForTimeout(200); const b = await st(); ok(!b.bg && !b.y && b.img === 'none' && !b.light, 'senza immagine il tema resta scuro');
    await pg.click('#thL'); await pg.waitForTimeout(1500); await opz(); const c = await st(); ok(!c.bg && c.light, 'tema chiaro: la scelta «senza immagine» resta');
    await pg.click('#bgY'); await pg.waitForTimeout(200); const d = await st(); ok(d.bg && d.light && /sfondo-chiaro/.test(d.img), 'chiaro con immagine'); ok(b.save === a.save && d.save === c.save, 'accendere e spegnere l\'immagine non cambia profili e slot');
    { const q = await pg.evaluate(async () => { localStorage.setItem('rc-theme', 'light'); localStorage.removeItem('rc-bg'); location.reload(); }); await pg.waitForTimeout(1500); const e = await st(); ok(e.light, 'chi aveva già scelto il chiaro tiene il chiaro'); }
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | ')); await pg.close();
  }

  console.log('7) 3.16.17: livelli con le casse vicine, sub dopo l\'EQ, DSP › Canali');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { location.hash = '#calibrazione'; }); await pg.waitForTimeout(800);
    const r = await pg.evaluate(async () => {
      const G = window.CinemaCal.GRID, A = window.__app, c = A.D.calib, W = ms => new Promise(r => setTimeout(r, ms)), T = G.map(f => window.CinemaCal.target('music', null, f));
      // disposizione «Sala · 17 punti»: 0 e 15 sono entro 35 cm dal punto 1; near = dB in più del surround dal suo lato
      const X = [0, -.5, .5, -1, 1, 0, -.5, .5, -1, 1, 0, -.5, .5, -1, 1, 0, 0];
      const mk = near => ({ v: 2, fs: 48000, layout: '5.1', arr: 'room', date: new Date().toISOString(), positions: X.map(x => ({ ch: Object.fromEntries([0, 1, 2, 3, 4, 5].map(k => { const up = k === 4 && x < 0 ? -x * near : k === 5 && x > 0 ? x * near : 0;
        const mag = G.map((f, i) => (k === 3 ? (f > 150 ? -40 : 0) + 9 * Math.exp(-Math.pow(Math.log2(f / 50) / .18, 2)) : T[i]) + up), am = mag.map(v => Math.pow(10, v / 20)); return [k, { mag, re: am, im: am.map(() => 0), arr: 0.01, snr: 60 }]; })) })) });
      const run = async near => { Object.assign(c, { arr: 'room', mode: 'fir', intensity: 'normal', subOffset: 10, bm: { on: true, xover: 80 }, same: true, linkLR: true }); A.D.dsp.layout = '5.1'; await window.__calSetM(mk(near)); const R = window.__calR(true), C = window.CinemaCal, s = R.ch[3]; return { t: [0, 1, 2, 4, 5].map(k => R.ch[k].trim), near: R.nearLvl, warn: R.warn.filter(x => /^Casse vicine/.test(x)).length, sub: s.trim + C.bandMean(C.smooth(s.meas, 3).map((v, i) => v + s.corr[i] - T[i]), 35, 80), ref: C.bandMean(R.ch[0].meas.map((v, i) => v - T[i]), 500, 2000) + R.ch[0].trim }; };
      const far = await run(1.5), nr = await run(18);
      return { far, nr };
    });
    const sp = v => Math.max(...v) - Math.min(...v);
    ok(!r.far.near && !r.far.warn, 'casse lontane: i livelli usano tutti i punti, nessun avviso (' + r.far.t.join(' ') + ')');
    ok(r.nr.near && r.nr.near.n === 2 && r.nr.warn === 1 && sp(r.nr.t) <= 0.3, 'casse vicine e punti larghi: livelli dai 2 punti entro 35 cm, con l\'avviso (' + r.nr.t.join(' ') + ')');
    for (const [n2, q] of [['lontane', r.far], ['vicine', r.nr]]) ok(Math.abs(q.sub - q.ref - 10) < 0.5, `casse ${n2}: sub dopo l'EQ a +${(q.sub - q.ref).toFixed(1)} dB (richiesto +10)`);
    // stesso slot calibrato due volte: il pannello mostra i valori nuovi e «Sovrascrivi» non li cambia
    const z = await pg.evaluate(async () => { const A = window.__app, W = ms => new Promise(r => setTimeout(r, ms)), save = async () => { window.__calGo('esp'); await W(700); document.querySelector('#avanti [data-c="toslot"], #calView [data-c="toslot"]').click(); await W(1800); };
      const show = async () => { location.hash = '#dsp'; await W(900); const o = {}; document.querySelectorAll('#dspView .dsct [data-f="gain"]').forEach(i => { o[i.dataset.ch] = +i.value; }); return o; }, slot = () => A.D.dsp.presets.find(p => p.id === A.D.dsp.cur).ch.slice(0, 6).map(c => c.gain);
      A.D.ui = 'expert'; await save(); await show(); const M = window.__calM(); M.positions.forEach(p => { p.ch[1].mag = p.ch[1].mag.map(v => v + 4); }); location.hash = '#calibrazione'; await W(600); await window.__calSetM(M); window.__calR(true); await save(); const s = slot(), v = await show(); location.hash = '#sinottico'; await W(700); return { s, v, canali: !!document.querySelector('#synCh'), vol: document.querySelectorAll('#v-sinottico #volRange, #v-sinottico [data-tone="l"]').length }; });
    ok(z.s[1] < z.s[0] - 3 && z.s.every((g, k) => Math.abs(g - z.v[k]) < 0.05), 'DSP › Canali: dopo la nuova calibrazione mostra i livelli nuovi (' + JSON.stringify(z.v) + ')');
    ok(!z.canali && z.vol === 1, 'Sinottico: niente scheda Canali e un solo volume');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  await browser.close(); srv.close();
  console.log(`\n${n - fail}/${n} prove dell'interfaccia superate`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('NO: ' + (e && e.stack || e)); process.exit(1); });
