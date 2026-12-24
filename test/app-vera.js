// Prova del programma VERO (Electron, non solo le pagine nel browser): si apre, ogni pagina, i pulsanti innocui, appunti, finestra, icona, secondo avvio.
// Uso: node test/app-vera.js <eseguibile> [argomenti…]     ATTESO=45 controlla la versione di Electron, FOTO=cartella salva le schermate
const { chromium } = require('playwright'), { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const exe = process.argv[2], extra = process.argv.slice(3), PORT = 9333, foto = process.env.FOTO || '';
const wait = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, tot = 0; const chk = (c, t, x) => { tot++; if (c) ok++; console.log((c ? '  OK ' : '  NO ') + t + (x !== undefined ? '  ' + x : '')); };
const env = { ...process.env }; delete env.NODE_OPTIONS;
const run = more => { const p = spawn(exe, [...extra, ...more], { stdio: ['ignore', 'pipe', 'pipe'], env }); p.out = ''; for (const s of [p.stdout, p.stderr]) s.on('data', d => { p.out += d; }); return p; };
(async () => {
  const p = run(['--remote-debugging-port=' + PORT]); let b = null, exited = null; p.on('exit', c => { exited = c; });
  for (let i = 0; i < 60 && !b && exited === null; i++) { await wait(1000); b = await chromium.connectOverCDP('http://127.0.0.1:' + PORT).catch(() => null); }
  if (!b) { console.log(p.out.slice(-3000)); throw new Error('il programma non si apre (uscita ' + exited + ')'); }
  let pg = null; for (let i = 0; i < 30 && !pg; i++) { pg = b.contexts().flatMap(c => c.pages()).find(x => /index\.html/.test(x.url())); if (!pg) await wait(500); }
  // la rete che manca (controllo aggiornamenti) e CamillaDSP non installato sulla macchina di prova non sono errori del programma
  const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/^Failed to load resource|WebSocket connection to 'ws:\/\/127\.0\.0\.1:\d+\/' failed/.test(m.text())) errs.push(m.text()); });
  await wait(4000);
  const ua = await pg.evaluate(() => navigator.userAgent), info = await pg.evaluate(() => window.cabina.appInfo());
  console.log('Electron ' + (/Electron\/(\S+)/.exec(ua) || [])[1] + ' su ' + info.platform + ' ' + info.arch + ', RoomCurve ' + info.version);
  if (process.env.ATTESO) chk(ua.includes('Electron/' + process.env.ATTESO + '.'), 'la versione di Electron è la ' + process.env.ATTESO);
  if (process.env.PROVA) chk(info.prova === true && /RoomCurve Prova/.test(info.data), 'versione di prova: dati separati da quelli del programma installato', info.data);
  if (process.platform === 'win32') { chk(info.engine, 'il motore audio è installato'); const log = await pg.evaluate(() => window.cabina.readLogs(1)); chk(/\[motore\] \{/.test(log.map(x => x.text).join('')), 'il motore audio risponde al programma'); }
  // guida e novità del primo avvio: si chiudono come farebbe una persona
  const close = () => pg.evaluate(() => { for (const e of document.querySelectorAll('[data-a="news-x"],[data-a="g-skip"],[data-a="star-no"],[data-a="ui-first"][data-v="simple"],.modal .x')) if (e.offsetParent) e.click(); });
  for (const [lang, mode] of [['it', 'simple'], ['it', 'expert'], ['en', 'expert']]) {
    await pg.evaluate(l => { window.cabina.setLang(l); try { localStorage.setItem('rc-lang', l); } catch (e) {} }, lang); await pg.reload(); await wait(3000);
await close(); const b0 = mode === 'expert' ? '#swE' : '#swS'; await pg.evaluate(q => { document.querySelector(q).click(); }, b0); await wait(700); await close(); chk(await pg.evaluate(() => document.body.classList.contains('simple')) === (mode === 'simple'), lang + ': si passa in ' + (mode === 'simple' ? 'Semplice' : 'Esperto'));
    // uno slot salvato finto (solo in memoria): su Windows Sinottico e Analizzatore si aprono dopo la prima calibrazione
    await pg.evaluate(() => { const D = window.__app.D, p = D.dsp.presets[0], date = new Date().toISOString(); p.calib = p.calib || { date, mode: 'peq', target: 'music', positions: 1, eqLevel: 0 }; D.calib.slots[0] = D.calib.slots[0] || { id: p.id, name: 'Prova', date }; });
    let n = 0, vuote = [];
    for (const v of ['motore', 'calibrazione', 'sinottico', 'cassa', 'rta', 'guida', 'impostazioni']) {
      await close(); await pg.evaluate(h => { location.hash = '#' + h; if (h === 'calibrazione') window.__calGo('imp'); /* dalla 3.19.0 in Esperto il passo «Schede audio» è la pagina #motore */ }, v); await wait(900);
      const t = await pg.evaluate(h => { const e = document.getElementById('v-' + h); return e && e.offsetParent !== null ? e.innerText : ''; }, v);
      if (t.length < 40) vuote.push(v);
      if (/\b(NaN|undefined|\[object)\b/.test(t)) errs.push(v + ': testo strano');
      if (foto) { fs.mkdirSync(foto, { recursive: true }); await pg.screenshot({ path: path.join(foto, [process.platform, lang, mode, v].join('-') + '.png') }).catch(() => 0); }
      // tutti i pulsanti visibili della pagina, tranne quelli che aprono finestre di sistema o siti, cambiano le uscite, suonano, cancellano o escono
      n += await pg.evaluate(async h => {
        const NO = /^(url|vbcable|quit|cfg-|cam-|pr-|upd|logs|help-pack|cpl|eng-start|dsp-on|slot-use|g-|go-|ui|theme|bg|geo-save|rem-|fix|tch|tcyc|tstop|syn-|vlc-|p-|ady-|calfile|cvimp|mdat|wav|mic$|open|save|imp|exp|file|play|start|rec|del|rew|sound)/;
        const r = document.getElementById('v-' + h), seen = new Set(); let k = 0; if (!r || r.offsetParent === null) return 0;
        for (let giro = 0; giro < 60; giro++) {
          const e = [...r.querySelectorAll('summary,button')].find(e => { const d = e.dataset, id = (d.a || d.d || d.c || d.k || '') + '|' + (d.v || '') + '|' + e.textContent.trim().slice(0, 30); if (seen.has(id) || e.disabled || !e.offsetParent) return false; seen.add(id); return !NO.test(d.a || d.d || d.c || d.k || '') && !/carica|cambia|esporta|importa|salva|cancella|elimina|apri|misura|scarica|suona|prova|avvia|load|change|export|import|save|delete|open|measure|download|play|test|start/i.test(e.textContent); });
          if (!e) break; e.click(); k++; await new Promise(r => setTimeout(r, 60)); if (location.hash !== '#' + h) { location.hash = '#' + h; await new Promise(r => setTimeout(r, 200)); }
        }
        return k; }, v);
    }
    if (mode === 'simple') vuote = vuote.filter(v => !['cassa', 'rta'].includes(v));   // in Semplice possono non esserci
    chk(!vuote.length, lang + ' ' + mode + ': tutte le pagine si aprono, premuti ' + n + ' pulsanti', vuote.join(' '));
  }
  // appunti: testo (con accenti) e immagine
  const T = 'RoomCurve è pronto – prova ' + Date.now();
  chk(await pg.evaluate(async t => { await window.cabina.clipboardWriteText(t); return (await window.cabina.clipboardReadText()) === t; }, T), 'appunti: il testo copiato torna uguale');
  chk(await pg.evaluate(async () => { const c = document.createElement('canvas'); c.width = 40; c.height = 20; c.getContext('2d').fillRect(0, 0, 40, 20); return window.cabina.copyImage(c.toDataURL('image/png')); }) === true, 'appunti: «copia immagine» riesce');
  chk((await pg.evaluate(() => window.cabina.clipboardReadText().catch(e => 'ERRORE ' + e.message))).indexOf('ERRORE') < 0, 'appunti: leggere il testo quando c\'è un\'immagine non dà errore');
  // audio del browser: contesto a 48 kHz e finestra che lavora anche in secondo piano
  chk(await pg.evaluate(async () => { const c = new AudioContext({ sampleRate: 48000 }); const r = c.sampleRate; await c.close(); return r === 48000; }), 'contesto audio a 48 kHz');
  chk(await pg.evaluate(() => navigator.mediaDevices.enumerateDevices().then(d => Array.isArray(d), () => false)), 'elenco dei microfoni e delle uscite leggibile');
  // salva e rilegge le impostazioni
  chk(await pg.evaluate(async () => { await window.cabina.saveBlob('prova-app.json', '{"a":1}'); return (await window.cabina.loadBlob('prova-app.json')) === '{"a":1}'; }), 'i dati si salvano e si rileggono');
  // avvio insieme al computer
  if (process.platform === 'win32') chk(await pg.evaluate(async () => { await window.cabina.setLogin(true); const a = await window.cabina.getLogin(); await window.cabina.setLogin(false); return a === true && (await window.cabina.getLogin()) === false; }), 'avvio con Windows: si accende e si spegne');
  // chiudere la finestra non chiude il programma; un secondo avvio la riapre
  await pg.evaluate(() => window.close()).catch(() => 0); await wait(1500); chk(exited === null, 'chiusa la finestra, il programma resta attivo');
  const p2 = run([]); let e2 = null; p2.on('exit', c => { e2 = c; }); for (let i = 0; i < 15 && e2 === null; i++) await wait(1000);
  chk(e2 !== null && exited === null, 'il secondo avvio non apre un doppione'); if (e2 === null) p2.kill();
  chk(await pg.evaluate(() => document.visibilityState).catch(() => '') === 'visible', 'il secondo avvio riporta la finestra davanti');
  chk(!errs.length, 'nessun errore nel programma', [...new Set(errs)].slice(0, 6).join(' | '));
  await pg.evaluate(() => window.cabina.quit()).catch(() => 0); for (let i = 0; i < 15 && exited === null; i++) await wait(1000);
  chk(exited !== null, '«Esci» chiude davvero il programma'); if (exited === null) p.kill();
  console.log('\n' + ok + '/' + tot + ' prove del programma vero superate'); process.exit(ok === tot ? 0 : 1);
})().catch(e => { console.error('NO: ' + e.message); process.exit(1); });
