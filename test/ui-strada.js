// RoomCurve - prove della strada in quattro passi (3.19.0): Collega, Misura, Ascolta, Salva. Apre il vero programma in un browser senza finestra
// e lo usa come un utente, in Semplice e in Esperto: un solo pulsante grande, parole di tutti i giorni, prima il risultato, ascolto prima di
// salvare che non lascia tracce, curve anche per chi calibra in Semplice, schede e spiegazioni in Esperto, errori con cosa fare.
// Uso: node test/ui-strada.js
const { chromium } = require('playwright');
const { fakeMeasurements, serve } = require('./ui-comune.js'), AIU = require('../app/aiuti.js');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('  NO  ' + m); } };
const ST = { input: { name: 'CABLE Output', ch: 8, rate: 48000 }, output: { name: 'Scheda USB', ch: 8, rate: 48000 } };
(async () => {
  const srv = serve(fakeMeasurements()), base = `http://127.0.0.1:${srv.address().port}/index.html`;
  const arg = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
  const br = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: arg } : { args: arg });
  const open = async (ui, lang, size) => {
    const pg = await br.newPage({ viewport: size || { width: 1912, height: 1000 } }), errs = [];
    pg.on('pageerror', e => errs.push(String(e.stack || e))); pg.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text()); });
    await pg.route(u => !u.href.startsWith(base.replace('index.html', '')), r => r.fulfill({ status: 404, body: '{}' }));
    await pg.addInitScript(({ l, ui }) => { try { localStorage.setItem('rc-lang', l); } catch (e) {} window.__wz = true; window.__disk = { cfg: JSON.stringify({ eng: { outName: 'Scheda USB' }, dsp: { layout: '5.1' }, calib: { step: 'imp', arr: 'chair', bm: { on: true, xover: 80 }, mics: [{ deviceId: 'm1', label: 'Microfono di misura', pts: [[20, 0], [20000, 0]], file: 'mic.txt' }] }, ui, seenUi: true, news: '99.0.0' }) }; }, { l: lang || 'it', ui });
    await pg.goto(base); await pg.waitForTimeout(1300);
    await pg.evaluate(st => { document.getElementById('modal').hidden = true; const E = window.__app.E; E.st = st; E.running = true; location.hash = '#calibrazione'; window.__app.renderStatus(); }, ST); await pg.waitForTimeout(500);
    return { pg, errs, w: ms => pg.waitForTimeout(ms), to: async k => { await pg.evaluate(k => window.__calGo(k), k); await pg.waitForTimeout(k === 'fil' ? 3500 : 700); } };
  };
  const cfg = pg => pg.evaluate(() => JSON.stringify(window.__cmds.filter(x => x.cmd === 'config').pop().cfg));
  const words = pg => pg.evaluate(() => { const o = [], w = document.createTreeWalker(document.body, 4); let t; while ((t = w.nextNode())) { const e = t.parentElement; if (!e.checkVisibility() || /^(SCRIPT|STYLE)$/.test(e.nodeName)) continue; const v = t.nodeValue.trim(); if (v) o.push(v); } return o; });

  for (const [lang, bad] of [['it', /\b(FIR|slot|Sinottico|PEQ|EQ|DSP|taps|crossover|preset|bypass|dBFS)\b/i], ['en', /\b(FIR|slot|PEQ|EQ|DSP|taps|crossover|preset|bypass|dBFS)\b/i], ['de', /\b(FIR|Slot|PEQ|EQ|DSP|Taps|Crossover|Preset|Bypass|dBFS)\b/]]) {
    console.log(`${lang}: parole di tutti i giorni nei passi principali, tutto in vista`);
    const { pg, errs, to } = await open('expert', lang); const seen = [];
    for (const k of ['out', 'imp', 'mic', 'vol', 'dis', 'mis', 'fil', 'esp']) { await to(k);
      if (['out', 'mic', 'mis'].includes(k)) { const t = (await words(pg)).filter(x => bad.test(x) && x !== 'DSP'); ok(!t.length, `${lang} ${k}: parole tecniche: ${t.join(' | ')}`); }
      seen.push(await pg.evaluate(k => ({ k, one: [...document.querySelectorAll('.wznext')].filter(e => e.offsetParent).length, why: !!document.querySelector('[data-why]'), tabs: document.querySelectorAll('.xtabs').length, y: document.documentElement.scrollHeight - innerHeight }), k)); }
    ok(seen.every(x => x.one === 1), lang + ': un solo pulsante grande ' + JSON.stringify(seen.filter(x => x.one !== 1)));
    ok(!await pg.evaluate(() => document.querySelector('[data-a="ui"],#swS,#swE')), lang + ': una modalità sola, niente scelta Semplice/Esperto'); ok(seen.every(x => x.y <= 1), lang + ': niente barre di scorrimento a 1912×1000 ' + JSON.stringify(seen.filter(x => x.y > 1)));
    ok(!errs.length, lang + ': ' + errs.slice(0, 2).join(' | ')); await pg.close();
  }

  console.log('Schermo piccolo: niente resta coperto dalla barra in basso');
  { const { pg, to } = await open('expert', 'it', { width: 1280, height: 720 }); await to('mis'); 
    ok(await pg.evaluate(async () => { scrollTo(0, 99999); await new Promise(r => setTimeout(r, 200)); const a = document.getElementById('avanti').getBoundingClientRect().top; return [...document.querySelectorAll('#calView button')].filter(e => e.checkVisibility()).every(e => e.getBoundingClientRect().bottom <= a + 1); }), 'in fondo alla pagina tutti i pulsanti stanno sopra la barra'); await pg.close(); }

  console.log('Ascolta: prima il risultato; quello che si sente prima di salvare non lascia tracce');
  { const { pg, errs, to, w } = await open('expert');
    await to('esp'); await to('fil');
    ok(await pg.evaluate(() => document.querySelectorAll('.resb').length === 2 && !!document.querySelector('#calView .babig #cfBA') && /\d dB|quasi piatta|già vicina/.test(document.querySelector('.bahow').textContent) && !!document.querySelector('.resd')), 'in vista Prima, Dopo, il grafico prima e dopo con la frase, e «Vedi i dettagli»');
    await pg.evaluate(() => window.__app.applyDSP()); await w(400);
    const a = await cfg(pg), keep = () => pg.evaluate(() => JSON.stringify([window.__app.D.dsp, window.__app.D.calib.slots, Object.keys(window.__blobs)]));
    const k0 = await keep(); await pg.click('.resb.dopo'); await w(4000); const b = await cfg(pg);
    ok(b !== a && /"Fir":"/.test(b), '«Ascolta dopo» manda al motore la correzione nuova');
    ok(await pg.evaluate(() => !!window.__app.trial && !window.__app.savedSlots().length), 'è una prova: niente è salvato');
    ok(/non ancora salvata/i.test(await pg.innerText('body')), 'lo dice: non ancora salvata');
    await pg.click('[data-c="abset"][data-v="0"]'); await w(1500); ok(JSON.parse(await cfg(pg)).Bypass === true, '«Ascolta prima»: senza correzione');
    await pg.evaluate(() => { location.hash = '#impostazioni'; }); await w(1500);
    ok(await cfg(pg) === a, 'uscendo il motore torna esattamente com\'era'); { const k1 = JSON.parse(await keep()), k = JSON.parse(k0); delete k1[0].prev; delete k[0].prev; ok(JSON.stringify(k1) === JSON.stringify(k), 'preset, posti e file come prima della prova'); }
    // salvare dà la stessa cosa che si è sentita in prova
    await pg.evaluate(() => { location.hash = '#calibrazione'; }); await to('fil'); await pg.click('.resb.dopo'); await w(4000); const t = JSON.parse(await cfg(pg)); await pg.click('#avanti .wznext'); await w(900); ok(/^Salva/.test(await pg.innerText('#avanti .wznext')), 'il pulsante grande salva');
    await pg.click('#avanti .wznext'); await w(4000); const s = JSON.parse(await cfg(pg));
    ok(await pg.evaluate(() => window.__app.savedSlots().length === 1 && !window.__app.trial), 'salvata, la prova è finita'); ok(JSON.stringify(t) === JSON.stringify(s), 'salvata suona come la prova: stessi dati al motore');
    ok(/fatto/i.test(await pg.innerText('#strada .stw')), 'dopo il salvataggio la riga in alto dice che è fatto');

    console.log('Curve di ascolto anche per chi calibra in Semplice (filtri FIR)');
    await pg.evaluate(() => { location.hash = '#sinottico'; }); await w(800);
    ok(await pg.locator('[data-a="slot-target"]').count() === 5, 'cinque scelte in vista'); const before = JSON.stringify(s), outs = new Set();
    for (const k of ['flat', 'harman', 'home', 'saved']) { await pg.click(`[data-a="slot-target"][data-v="${k}"]`); await pg.waitForFunction(k => window.__app.curPreset().slotCurve?.key === k, k, { timeout: 30000 }); await w(1200); const c = JSON.parse(await cfg(pg)); if (k !== 'saved') outs.add(JSON.stringify(c.Ch)); else ok(JSON.stringify(c) === before, '«Salvata» torna identica: stessi dati al motore'); }
    ok(outs.size === 3, 'curve diverse arrivano al motore');
    // un ritardo ritoccato a mano vale anche per le altre curve
    { const g = () => pg.evaluate(() => window.__app.curPreset().ch[2].delay), pick = async k => { await pg.click(`[data-a="slot-target"][data-v="${k}"]`); await pg.waitForFunction(k => window.__app.curPreset().slotCurve?.key === k, k, { timeout: 30000 }); await w(300); };
      const d0 = await g(); await pick('home'); const h0 = await g(); await pick('saved'); await pg.evaluate(() => { const p = window.__app.curPreset(); p.ch[2].delay += 0.7; window.__app.save(); }); await pick('home'); const h1 = await g(); await pick('music'); const m1 = await g(); await pick('saved'); const d1 = await g();
      ok(Math.abs(d1 - d0 - 0.7) < 1e-6 && Math.abs(h1 - h0 - 0.7) < 0.002 && Number.isFinite(m1), `ritardo del centrale ritoccato di 0,7 ms: resta e passa alle altre curve (${[d0, d1, h0, h1, m1].map(x => x.toFixed(2)).join(' ')})`); }
    ok(!errs.length, errs.slice(0, 2).join(' | ')); await pg.close(); }

  console.log('Esperto: tutto raggruppato in schede, nessun riquadro perso, spiegazioni accese e spente');
  { const { pg, errs, to, w } = await open('expert'); await to('esp'); await pg.click('#avanti .wznext'); await w(3500);
    for (const [name, go] of [['motore', () => pg.evaluate(() => { location.hash = '#motore'; })], ['imp', () => to('imp')], ['esp', () => to('esp')], ['dsp', () => pg.evaluate(() => { location.hash = '#dsp'; })], ['rta', () => pg.evaluate(() => { location.hash = '#rta'; })], ['impostazioni', () => pg.evaluate(() => { location.hash = '#impostazioni'; })]]) {
      if (/imp$|esp/.test(name)) { await pg.evaluate(() => { location.hash = '#calibrazione'; }); await w(300); } await go(); await w(900);
      const r = await pg.evaluate(async () => { const b = () => [...document.querySelectorAll('.xtabs [data-xt]')], out = { n: b().length, never: [], y: 0 }, at = document.querySelector('.xtabs')?.nextElementSibling; if (!at) return out; const ps = [...at.querySelectorAll('[data-s]')], see = new Set();
        for (let i = 0; i < out.n; i++) { b()[i].click(); await new Promise(r => setTimeout(r, 350)); [...document.querySelector('.xtabs').nextElementSibling.querySelectorAll('[data-s]')].forEach((p, j) => { if (p.offsetHeight > 0) see.add(j); }); out.y = Math.max(out.y, document.documentElement.scrollHeight - innerHeight); }
        ps.forEach((p, j) => { if (!see.has(j) && !p.hidden && p.childElementCount && getComputedStyle(p).display !== 'none') out.never.push((p.querySelector('h3') || p).textContent.slice(0, 40)); }); b()[0].click(); return out; });
      ok(r.n >= 2, name + ': ci sono le schede (' + r.n + ')'); ok(!r.never.length, name + ': ogni riquadro si vede in una scheda: ' + r.never.join(' | ')); ok(r.y <= 1, name + ': nessuna scheda con la barra di scorrimento a 1912×1000 (' + r.y + ' px)'); }
    await pg.evaluate(() => { location.hash = '#calibrazione'; window.__app.D.calib.step = 'out'; window.__calRefresh(); }); await w(700); ok(await pg.evaluate(() => location.hash === '#motore' && document.querySelector('#v-motore').classList.contains('cur')), 'Esperto, primo passo: si apre la pagina delle schede audio e non un\'altra');
    ok(await pg.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#shMenu button')).fontSize)) >= 15, 'menu in alto leggibili');
    await pg.evaluate(() => { location.hash = '#calibrazione'; }); await to('imp');
    const nt = () => pg.evaluate(() => [...document.querySelectorAll('#calView .note')].filter(e => e.offsetParent).length), a = await nt(); await pg.click('[data-why]'); await w(500); const b = await nt(); await pg.click('[data-why]'); await w(500);
    ok(b > a && await nt() === a, `«? Spiegazioni» accende e spegne i testi (${a} → ${b})`); ok(!errs.length, errs.slice(0, 2).join(' | ')); await pg.close(); }

  console.log('Errori: cosa fare e il pulsante giusto');
  { const { pg, errs, to, w } = await open('expert');
    for (const [m, a] of [['Prima avvia l\'audio (passo Collega)', 'start'], ['il microfono non sente il rumore rosa (L)', 'mic'], ['Prima fai la calibrazione', 'mis'], ['Scegli l\'uscita', 'out'], ['File di calibrazione non riconosciuto', 'retry'], ['Errore strano 42', 'pack']]) { const h = AIU.of(m); ok(h && h.f && h.a === a && h.b, `«${m}» → ${a}: ` + JSON.stringify(h)); }
    ok(!AIU.of('Copiato') && !AIU.of('misura annullata'), 'i messaggi normali restano com\'erano');
    await to('dis'); await pg.evaluate(() => window.__app.toast('Scegli l\'uscita')); await w(300); ok(await pg.locator('#toast [data-aiu="out"]').isVisible(), 'l\'avviso ha il pulsante'); await pg.click('#toast [data-aiu="out"]'); await w(700);
    ok(await pg.evaluate(() => window.__app.D.calib.step) === 'out', 'e il pulsante porta al posto giusto'); ok(!errs.length, errs.slice(0, 2).join(' | ')); await pg.close(); }

  console.log('Ogni cosa una volta sola (25 dicembre): passi in alto, pagine a sinistra, audio in un posto solo');
  for (const ui of ['expert']) { const { pg, errs, to, w } = await open(ui); await to('esp'); await pg.click('#avanti .wznext'); await w(3500);
    const see = q => pg.evaluate(q => [...document.querySelectorAll(q)].filter(e => e.checkVisibility()).length, q), txt = () => pg.evaluate(() => document.body.innerText);
    const bad = [];
    for (const k of ['out', 'imp', 'mic', 'vol', 'dis', 'mis', 'fil', 'esp', '#sinottico', '#rta', '#dsp', '#cassa', '#impostazioni']) { if (ui === 'simple' && (k === '#dsp' || k === '#cassa')) continue;
      if (k[0] === '#') { await pg.evaluate(h => { location.hash = h; }, k); await w(900); } else { await pg.evaluate(() => { location.hash = '#calibrazione'; }); await to(k); }
      const n = { ferma: await see('[data-a="eng-start"]'), ab: await see('[data-a="ab"],[data-c="ab"]'), passo: /Passo \d di 4/.test(await txt()), passiSin: await see('.side [data-a="wzs"]'), strada: await see('#strada .stp'), sub: await see('#strada [data-a="wzs"]') };
      const ok1 = n.ferma === 1 && n.ab === (k === 'fil' ? 0 : 1) && !n.passo && !n.passiSin && n.strada === 1 && n.sub === (ui === 'simple' || !['out', 'imp', 'mic', 'vol', 'dis', 'mis', '#cassa'].includes(k) ? 0 : ['out', 'imp', 'mic'].includes(k) ? 3 : 4); if (!ok1) bad.push(k + JSON.stringify(n)); }
    ok(!bad.length, ui + ': niente doppioni in nessuna pagina ' + bad.join(' '));
    const nav = await pg.evaluate(() => [...document.querySelectorAll('#shMenu [data-mn]')].map(e => e.textContent).join('|') + ' ' + (document.querySelector('.stvol') || {}).textContent); ok(nav === 'File|Configura|Strumenti|Info Volume', ui + ': in alto i quattro menu e Volume accanto ai passi: ' + nav);
    await pg.evaluate(() => { location.hash = '#sinottico'; }); await w(700); ok(await see('#bigVol') && await see('#balRange') && await see('#profRow button') === 3 && await see('.crb') === 4 && await see('.crb.crsu') === 1 && await see('#crGraph') && /dB|piatta/.test(await pg.innerText('#crSay')), ui + ' Volume: quattro banchi, grafico di ingresso e uscita, volume, bilanciamento e profilo');
    ok(await see('#tones') === 0 && await pg.evaluate(() => document.documentElement.scrollHeight - innerHeight) <= 1, ui + ' Volume: un gruppo di comandi per volta, tutto in una schermata');
    await pg.click('[data-xt="2"]'); await w(300); ok(await see('#tones input[data-tone]') === 3 && await see('#upAuto') && await see('#eLoud'), ui + ' Volume: la scheda Toni ha tutto');
    await pg.click('#upAuto'); await w(500); await pg.click('[data-xt="1"]'); await w(200); ok(/All Channels/.test(await pg.innerText('#volRegN .on')), ui + ' Volume: la prima scheda dice cosa è acceso nelle altre');
    // menu: si aprono, chiudono e portano al posto giusto; da tastiera anche
    await pg.click('[data-mn="str"]'); ok(await see('.mnl') === 1 && await see('.mnl [role]') >= 9, 'menu Strumenti aperto'); await pg.keyboard.press('Escape'); ok(await see('.mnl') === 0, 'Esc chiude il menu');
    for (const [m, t, h] of [['str', 'DSP', '#dsp'], ['str', 'Analizzatore', '#rta'], ['str', 'Correzione della cassa', '#cassa'], ['conf', 'Opzioni', '#impostazioni'], ['conf', 'Schede audio', '#motore'], ['file', 'Nuova misura', '#calibrazione'], ['conf', 'Microfono', '#calibrazione']]) { await pg.click(`[data-mn="${m}"]`); await pg.click(`.mnl:not([hidden]) button:has-text("${t}")`); await w(500); ok(await pg.evaluate(() => location.hash) === h && await see('.mnl') === 0, `menu › ${t}: ${h}`); }
    ok(await pg.evaluate(() => window.__app.D.calib.step) === 'mic', 'menu Configura › Microfono: passo giusto'); await pg.keyboard.press('Control+d'); await w(500); ok(await pg.evaluate(() => location.hash) === '#dsp', 'Ctrl+D apre il DSP'); await pg.keyboard.press('F1'); await w(300); ok(await pg.isVisible('#aiuto'), 'F1 apre l\'Aiuto'); await pg.keyboard.press('Escape'); await pg.keyboard.press('Control+s'); await w(600); ok(await pg.evaluate(() => window.__app.D.calib.step) === 'esp', 'Ctrl+S porta a Salva');
    { const f0 = await pg.evaluate(() => !!window.__app.D.dsp.firOff); await pg.click('[data-mn="str"]'); const c = pg.locator('.mnl:not([hidden]) button:has-text("Filtri FIR")'); if (await c.isEnabled()) { await c.click(); await w(400); ok(await pg.evaluate(() => !!window.__app.D.dsp.firOff) !== f0, 'menu: i filtri FIR si spengono e si riaccendono'); await pg.click('[data-mn="str"]'); await c.click(); await w(300); } else await pg.keyboard.press('Escape'); }
    await pg.click('.stvol'); await w(700); await pg.evaluate(() => window.RCSchede.go('sinottico', 1)); await w(300);
    ok(await see('#slotSel') === 0 && await see('[data-a="slot-target"]') === 5, ui + ' Volume: la calibrazione si sceglie dai banchi, la curva nella barra in alto');
    await pg.evaluate(() => { location.hash = '#calibrazione'; }); await to('fil'); if (!await see('#cfGraph')) { await pg.click('[data-c="det"]'); await w(900); }
    if (ui === 'simple') { ok(await see('#cfGraph') && await see('[data-c="wbase"]') === 4 && !await see('[data-c="wint"],[data-v="wlim"],[data-c="lrsep"],[data-c="allmeas"],[data-c="wba"]'), 'Semplice: dettagli della curva leggeri'); await pg.click('[data-c="wroom"]'); await w(700); ok(await see('.wzroombox [data-c="ruse"]') && !await see('.wzroombox .rbing'), 'Semplice: curva per la stanza in poche righe'); }
    else { const has = await pg.evaluate(() => ['wroom', 'lrsep', 'allmeas'].filter(c => !document.querySelector('#calView [data-c="' + c + '"]'))); ok(!has.length, 'Esperto: ci sono anche le funzioni che erano solo in Semplice ' + has.join()); await pg.evaluate(() => document.querySelector('[data-c="wroom"]').click()); await w(700); const corto = await see('.wzroombox .rbing') === 0; await pg.click('.wzroombox .rball > summary'); await w(200); ok(corto && await see('.wzroombox .rbing'), 'Esperto: curva per la stanza corta, completa sotto «Perché»'); }
    ok(!errs.length, ui + ': nessun errore ' + errs.slice(0, 2).join(' | ')); await pg.close(); }

  { const { pg, errs, w } = await open('expert'); await pg.evaluate(() => { location.hash = '#calibrazione'; }); await w(500); await pg.addInitScript(() => { let c; Object.defineProperty(window, 'cabina', { get: () => c, set: v => { const l = v.loadCfg; v.loadCfg = async () => { await new Promise(r => setTimeout(r, 600)); return l(); }; c = v; } }); const t = setInterval(() => window.dispatchEvent(new Event('resize')), 2); setTimeout(() => clearInterval(t), 1500); }); await pg.reload(); await w(2500);
    ok(!errs.length, 'riaperto sul passo Calibrazione mentre la finestra cambia misura: nessun errore ' + errs.slice(0, 2).join(' | ')); await pg.close(); }

  { const { pg, errs, to, w } = await open('expert'); await pg.setViewportSize({ width: 1912, height: 1000 });
    const see = q => pg.evaluate(q => [...document.querySelectorAll(q)].filter(e => e.checkVisibility()).length, q);
    await to('mis'); await w(400); await pg.evaluate(() => { document.getElementById('misMore').open = true; }); await w(200); ok(await see('#calView .wzimp') === 1 && await see('#calView [data-c="fromrewmdat"]') === 0, 'Misura Esperto: un solo «Importa da REW»');
    await pg.click('.rewdd [data-c="ddopen"]'); await w(200); ok(await see('.rewdd [data-c="fromrewmdat"],.rewdd [data-c="fromrewwav"],.rewdd [data-c="fromrewapi"]') === 3, 'si apre e ci sono tutti e tre i modi');
    ok(await pg.evaluate(() => [...document.querySelectorAll('.rewdd .ddl button')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0; })), 'il menu sta nello schermo'); await pg.mouse.click(900, 300);
    await w(200); ok(await see('[data-c="fromrewmdat"]') === 0, 'e si chiude toccando fuori');
    await to('vol'); await w(300); const nome = await pg.evaluate(async () => { const c = window.__app.D.calib; c.mics[0] = { ...(c.mics[0] || {}), label: 'Microfono di misura USB, nome lungo (2752:0007)' }; window.__calGo('imp'); window.__calGo('vol'); await new Promise(r => setTimeout(r, 500)); return [...document.querySelectorAll('.mst small')].pop().textContent; }); ok(nome === 'Microfono di misura USB, nome lungo (2752:0007)', 'Livelli: il nome del microfono è intero: ' + nome);
    for (const k of ['imp', 'mic', '#motore', '#impostazioni', '#cassa']) { if (k[0] === '#') await pg.evaluate(h => { location.hash = h; }, k); else { await pg.evaluate(() => { location.hash = '#calibrazione'; }); await to(k); } await w(700);
      const r = await pg.evaluate(() => ({ h: document.documentElement.scrollHeight - innerHeight, w: document.documentElement.scrollWidth - innerWidth, cut: [...document.querySelectorAll('main .view.cur .selfull')].filter(e => e.checkVisibility()).length })); ok(r.h <= 1 && r.w <= 1 && !r.cut, k + ': ingrandita, niente barre di scorrimento né testi tagliati ' + JSON.stringify(r)); }
    await pg.evaluate(() => { const A = window.__app; A.E.running = true; A.E.m = null; A.E.st = { input: { name: 'CABLE', ch: 8, rate: 48000 }, output: { name: 'USB', ch: 8, rate: 48000, mode: 'asio' } }; A.renderStatus(); }); const t = await pg.evaluate(() => [...document.querySelectorAll('#eInfo dd')].map(e => e.textContent)); ok(t.length >= 3 && !t.includes('—'), 'Volume Esperto: niente righe vuote in Stato ' + t.join('|'));
    ok(!errs.length, 'ritocchi del 25 dicembre: nessun errore ' + errs.slice(0, 2).join(' | ')); await pg.close(); }

  console.log('Mai silenzio: ogni azione che lavora lo fa vedere e dice com\'è finita (richiesta di ManCaveAudio)');
  { const { pg, errs, to, w } = await open('expert'); await to('esp'); await pg.click('#avanti .wznext'); await w(3500);
    ok(/correzione salvata nel banco 1/i.test(await pg.innerText('#lavoro')), 'salvataggio: «Fatto», dove e cosa fare dopo: ' + (await pg.innerText('#lavoro')).replace(/\n+/g, ' | '));
    { const vis = () => pg.evaluate(() => !document.getElementById('lavoro').hidden), su = () => pg.evaluate(() => window.RCLavoro.esito({ t: 'Fatto: prova', x: ['riga'], noreg: true }));
      await su(); await pg.click('#lavoro .lvt'); const a = await vis(); await su(); await pg.click('#calView .panel:not(.xoff) > h3'); const b = await vis(); await w(1600); await pg.click('#calView .panel:not(.xoff) > h3'); const c = await vis();
      ok(await pg.evaluate(() => { try { window.RCLavoro.mostra(null); return document.getElementById('lavoro').hidden; } catch (e) { return false; } }), 'il riquadro si chiude da programma senza errori'); await pg.mouse.move(5, 5); await su(); await w(7000); const via = !(await vis()); await pg.evaluate(() => window.RCLavoro.mostra({ k: 'err', t: 'Errore: resta' })); await w(7000); ok(via && await vis(), '«Fatto» se ne va da solo dopo pochi secondi, un errore resta');
      await pg.evaluate(() => window.RCLavoro.mostra({ k: 'err', t: 'Errore: prova' })); await w(1600); await pg.click('#calView .panel:not(.xoff) > h3'); const d = await vis(); await pg.click('#lavoro [data-lv="x"]');
      ok(!a && b && !c && d && !await vis(), '«Fatto» si toglie toccandolo o facendo altro, l\'errore resta finché non lo chiudi: ' + [a, b, c, d].join()); }
    const go = (k, a, mode) => pg.evaluate(async ([k, a, mode]) => { const X = window.cabina, L = window.RCLavoro, W = ms => new Promise(r => setTimeout(r, ms)), yes = mode === 'ok';
      const bad = async () => { throw new Error('disco pieno'); }, out = v => mode === 'err' ? bad : async () => yes ? v : null;
      X.saveText = out('C:/x'); X.saveBundle = out('C:/x'); X.saveImage = out(true); X.copyImage = out(true); X.openText = out({ name: 'a.txt', text: 'niente di buono' }); X.openWavs = out([]); X.openMdat = out({ name: 'finto.mdat', data: new Uint8Array(300) }); X.rewReq = async () => ({ ok: false }); X.readLogs = async () => [];
      const host = document.querySelector({ c: '#calView', a: 'main .view.cur', d: '#dspView', s: '#spkView' }[k]), b = document.createElement('button'); b.dataset[k] = a; b.dataset.i = '0'; b.dataset.ok = '1'; b.textContent = 'x'; host.appendChild(b);
      const m0 = document.getElementById('lavoro'); if (m0) m0.hidden = true; const seen = new Set(), t = setInterval(() => { const e = document.getElementById('lavoro'); if (e && !e.hidden) seen.add(e.className); }, 5);
      b.click(); const e1 = document.getElementById('lavoro'); if (e1 && !e1.hidden) seen.add(e1.className); for (let i = 0; i < 400 && (L.attivo || i < 6); i++) await W(25); await W(60); clearInterval(t); b.remove(); const e = document.getElementById('lavoro'), mo = document.getElementById('modal'), dlg = !mo.hidden || !!document.querySelector('dialog[open],.rewdlg'); mo.hidden = true;
      return { on: seen.has('on'), end: e && !e.hidden ? e.className : '', txt: e && !e.hidden ? e.innerText.replace(/\n+/g, ' | ').slice(0, 160) : '', dlg }; }, [k, a, mode]);
    const T = await pg.evaluate(() => window.RCLavoro.W), skip = { c: ['geosave', 'calfile', 'toslot', 'bkrest', 'copyimg'], a: ['pr-exp-go', 'ady-go', 'cfg-imp'], s: ['save', 'mic', 'exp'] }, zitti = [];
    for (const [k, page] of [['c', () => to('esp')], ['a', null], ['d', () => pg.evaluate(() => { location.hash = '#dsp'; })], ['s', () => pg.evaluate(() => { location.hash = '#cassa'; })]]) { if (page) { if (k === 'c') await pg.evaluate(() => { location.hash = '#calibrazione'; }); await page(); await w(700); }
      for (const a of Object.keys(T[k])) { if ((skip[k] || []).includes(a)) continue; for (const mode of ['ok', 'no', 'err']) { if (k === 'c') await pg.evaluate(() => { if (window.__app.D.calib.step !== 'esp') window.__calGo('esp'); }); const r = await go(k, a, mode); if (!r.on || !(r.end || r.dlg)) zitti.push([k, a, mode, JSON.stringify(r)].join(' ')); if (mode === 'err' && r.end === 'ok' && a !== 'reopen') zitti.push('errore detto come riuscito: ' + a + ' ' + r.txt); } } }
    ok(!zitti.length, 'azioni rimaste in silenzio: ' + zitti.join(' || '));
    const reg = await pg.evaluate(() => { window.RCLavoro.registro(); const t = document.getElementById('mbox').innerText; document.getElementById('modal').hidden = true; return { n: window.RCLavoro.voci.length, t }; });
    ok(reg.n > 5 && /correzione salvata nel banco 1/i.test(reg.t) && /disco pieno/.test(reg.t), 'il registro ricorda cose riuscite ed errori (' + reg.n + ')'); await pg.close(); void errs; }

  console.log('Misure di REW: cosa sta leggendo, cosa ha letto, cosa manca, dove andare');
  { const { pg, errs, to, w } = await open('expert'); await pg.evaluate(() => window.__calSetM(null)); await to('mis');
    await pg.evaluate(() => { const m = document.getElementById('misMore'); if (m) m.open = true; }); await w(200); ok(/Importa da REW/.test(await pg.innerText('#calView')), 'in Misura, nei dettagli, si vede dove caricarle');
    await pg.evaluate(() => { const E = window.RCRew.wavEncode, b = u => { let s = ''; for (const v of new Uint8Array(u)) s += String.fromCharCode(v); return btoa(s); }, fs = 48000, ir = (d, g) => { const x = new Float32Array(24000); x[960 + d] = g; for (let i = 961 + d; i < x.length; i++) x[i] += g * 0.02 * Math.exp(-(i - 960) / 900) * Math.sin(i * 0.31); return x; }, f = [];
      for (const [k, n] of ['L', 'R', 'C', 'SL', 'SUB'].entries()) for (let p = 1; p <= 3; p++) { if (n === 'SL' && p === 2) continue; f.push({ name: `${n} P0${p}.wav`, b64: b(E([ir(k * 7 + p, 0.5)], fs)) }); } window.cabina.openWavs = async () => f; });
    await pg.evaluate(() => document.querySelector('#calView [data-c="fromrewwav"]').click()); await pg.waitForSelector('#rewGo'); const d = await pg.innerText('.rewbox'); ok(/Ho riconosciuto 4 casse e 1 sub/.test(d) && /Punti: 3/.test(d), 'prima un riassunto: ' + d.split('\n').slice(0, 6).join(' | ')); ok(await pg.evaluate(() => !document.querySelector('.rewdet').open), 'l\'elenco lungo sta dietro «Vedi i dettagli»');
    await pg.click('#rewGo'); await pg.waitForFunction(() => !window.RCLavoro.attivo); await w(300); const r = (await pg.innerText('#lavoro')).replace(/\n+/g, ' | ');
    ok(/Fatto: 4 casse e 1 sub/.test(r) && /Punti letti: 3 su 9/.test(r) && /Nessuna misura per: [^|]*Rs/.test(r) && /manca nei punti 2/.test(r) && /Avanti: ascolta/.test(r), 'dice cosa c\'è, cosa manca e dove andare: ' + r);
    ok(await pg.evaluate(() => window.__app.D.calib.step) === 'mis' && /Avanti: ascolta/.test(await pg.innerText('#avanti .wznext')), 'si resta su Misura e il pulsante grande va avanti'); ok(!/microfono sul punto giallo|Tempo per allontanarti/.test(await pg.innerText('#calView')), 'niente istruzioni per il microfono a chi arriva da REW');
    await pg.click('#avanti .wznext'); await w(60); ok(await pg.evaluate(() => { const e = document.getElementById('lavoro'); return !e.hidden && /Sto calcolando|correzione calcolata/.test(e.innerText); }), 'il calcolo si vede'); await pg.waitForFunction(() => !window.RCLavoro.attivo, null, { timeout: 60000 }); await w(300); ok(/correzione calcolata/.test(await pg.innerText('#lavoro')), 'e poi dice che ha finito');
    ok(!errs.length, errs.slice(0, 2).join(' | ')); await pg.close(); }

  await br.close(); srv.close(); console.log(`\nla strada in quattro passi: ${n - fail}/${n} prove superate`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('NO: ' + (e && e.stack || e)); process.exit(1); });
