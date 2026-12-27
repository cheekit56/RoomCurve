// RoomCurve - prove dell'interfaccia: spunte solo sui passi finiti, voto con il nome della calibrazione, quattro posti, grafico DSP dopo un salvataggio vero.
'use strict';
const { chromium } = require('playwright'), { fakeMeasurements, serve } = require('./ui-comune.js');
let n = 0, bad = 0, aperti = 0; const ok = (c, t) => { n++; if (!c) { bad++; console.log('  NO  ' + t); } };
(async () => {
  const srv = serve(fakeMeasurements()), br = await chromium.launch(), url = `http://127.0.0.1:${srv.address().port}/index.html`;
  for (const ui of ['expert']) {
    const pg = await br.newPage({ viewport: { width: 1912, height: 1000 } }), err = []; pg.on('pageerror', e => err.push(String(e)));
    await pg.addInitScript(ui => { localStorage.setItem('rc-lang', 'it'); window.__noWzBoot = true; window.__disk = { cfg: JSON.stringify({ ui, seenUi: true, news: '99.0.0', seenVer: '99.0.0', eng: { on: false, in: 'v', inName: 'CABLE Input', out: 'h', outName: 'HDMI', mode: 'exclusive', modeSet: true }, dsp: { layout: '5.1' }, calib: { step: 'esp', arr: 'chair', det: { x: 1, s: 1 }, seen: { imp: true }, mics: [{ deviceId: 'x', label: 'Mic', pts: [[20, 0], [20000, 0]] }] } }) }; }, ui);
    await pg.goto(url); await pg.waitForTimeout(1200);
    await pg.evaluate(() => { document.getElementById('modal').hidden = true; window.__on.engine({ ev: 'devices', render: [{ id: 'v', name: 'CABLE Input', ch: 8, rate: 48000, isDefault: true }, { id: 'h', name: 'HDMI', ch: 8, rate: 48000 }], asio: [] }); });
    const go = async s => { await pg.evaluate(s => { if (s[0] === '#') location.hash = s; else { location.hash = '#calibrazione'; window.__calGo(s); } }, s); await pg.waitForTimeout(700); };
    const spunte = () => pg.evaluate(() => [...document.querySelectorAll('.stp button')].map(b => b.classList.contains('ok') ? '✓' : b.classList.contains('cur') ? 'x' : '-').join(''));
    await go('fil'); ok(/nuova, non ancora salvata/.test(await pg.innerText('.votn')), ui + ': prima di salvare il voto è della calibrazione nuova');
    await go('esp'); await pg.click('[data-c="toslot"][data-i="0"]'); await pg.waitForFunction(() => window.__app.savedSlots().length === 1 && window.__app.curPreset().calib.hasData, null, { timeout: 60000 }); await pg.waitForTimeout(800);
    await pg.evaluate(() => { window.__app.E.running = false; window.__app.renderStatus(); });
    const S = await pg.evaluate(() => { const p = window.__app.curPreset(); return { a: p.calib.summary.scoreAfter, b: p.calib.summary.scoreBefore, n: window.__app.calNm(p.name) }; });
    await go(ui === 'expert' ? '#motore' : 'out'); ok(await spunte() === 'x---', ui + ': in Collega gli altri passi non sembrano fatti: ' + await spunte());
    await go('mis'); ok(await spunte() === '✓x--', ui + ': in Misura solo Collega è finito: ' + await spunte());
    await go('fil'); ok(await spunte() === '✓✓x-', ui + ': in Ascolta finiti Collega e Misura: ' + await spunte());
    const vA = await pg.innerText('.resmini'); ok(vA.includes(S.n) && vA.includes(`${S.b} → ${S.a}`), ui + ': voto e nome in Ascolta ' + vA.slice(0, 90));
    await go('esp'); const vS = await pg.innerText('#calView'); ok(vS.includes(S.n) && vS.includes(String(S.a)), ui + ': voto e nome in Salva');
    await go('#sinottico'); const vV = await pg.innerText('.scorebadge'); ok(vV.includes(S.n) && vV.includes(`da ${S.b} a ${S.a}`), ui + ': stesso voto e stesso nome in Volume ' + vV);
    ok(await pg.evaluate(() => [...document.querySelectorAll('#v-sinottico .met small')].every(e => parseFloat(getComputedStyle(e).fontSize) >= 14)), ui + ': lettere delle barre leggibili');
    if (ui === 'expert') {
      await pg.evaluate(() => { window.__app.D.eng.out = 'zz'; window.__app.D.eng.outName = 'Staccata'; }); await go('mis'); ok((await spunte())[0] === '-', 'scheda scollegata: Collega non è finito'); await pg.evaluate(() => { window.__app.D.eng.out = 'h'; window.__app.D.eng.outName = 'HDMI'; });
      await go('cas'); ok(!(await pg.innerText('.sbs')).includes('✓'), 'casse da vicino saltate: nessuna spunta');
      await go('mis'); const m = await pg.innerText('#calView'); ok(!await pg.isVisible('[data-v="express"]') && !await pg.isVisible('[data-v="segnale"]') && !/Express|60 dB\b.*60 dB/.test(m) && /sentito bene tutte/.test(m), 'Misura: in vista solo disegno, punto e pulsante, niente numeri uguali per tutte');
      ok(!await pg.isVisible('[data-c="clear"]'), 'Misura: cancella e importa stanno nei dettagli'); await pg.click('#misMore > summary'); ok(await pg.isVisible('[data-c="clear"]') && await pg.isVisible('[data-c="import"]') && await pg.isVisible('[data-v="wtimer"]') && /Veloce: finisco e salvo da solo/.test(await pg.innerText('#misMore')) && await pg.locator('[data-v="segnale"] option').count() === 2, 'Misura: i dettagli hanno tutto, con rumore rosa veloce e sweep');
      // ogni riquadro che si apre: aperto con un clic resta aperto quando la pagina si ridisegna, e chiuso resta chiuso
      const ridisegna = () => pg.evaluate(async () => { const s = window.__app.D.calib.step; if (location.hash === '#calibrazione') window.__calGo(s); else window.__renderDsp && window.__renderDsp(); if (window.__renderRta) window.__renderRta(); window.__app.renderDevs(); window.__app.renderStatus(); await new Promise(r => setTimeout(r, 500)); });
      for (const p of ['out', 'imp', 'mic', 'vol', 'dis', 'mis', 'fil', 'esp', '#motore', '#dsp', '#rta', '#sinottico', '#cassa', '#impostazioni', '#guida']) {
        await go(p); await pg.waitForTimeout(300);
        const L = await pg.evaluate(() => [...document.querySelectorAll('main .view.cur details')].filter(d => d.checkVisibility() && !d.open).map(d => (d.dataset.prova = Math.random(), window.RCAperti.key(d))));
        for (const k of L) {
          const at = () => pg.evaluate(k => { const d = [...document.querySelectorAll('main .view.cur details')].find(d => window.RCAperti.key(d) === k); return d ? d.open : null; }, k), tocca = () => pg.evaluate(k => { const d = [...document.querySelectorAll('main .view.cur details')].find(d => window.RCAperti.key(d) === k); d && d.querySelector('summary').click(); }, k);
          await tocca(); await pg.waitForTimeout(150); const a1 = await at(); await ridisegna(); const a2 = await at(); await tocca(); await pg.waitForTimeout(150); await ridisegna(); const a3 = await at(); aperti++;
          ok(a1 === true && a2 === true && a3 === false, `${p}: «${k.slice(0, 70)}» aperto resta aperto, chiuso resta chiuso (${a1}, ${a2}, ${a3})`);
        }
      }
      ok(aperti >= 8, 'riquadri provati: ' + aperti);
      await go('mis'); await pg.click('#ctlBox > summary'); await pg.waitForTimeout(500); const ct = await pg.innerText('#ctlBox');
      ok(await pg.isVisible('.ctl') && /Centrale: /.test(ct) && /Surround sinistro: /.test(ct) && /Subwoofer: /.test(ct) && !/\bB\b|\bC\b|polarità|300–3000/.test(ct) && await pg.locator('#ctlBox button').count() === 1, 'controlli: una riga per cassa in parole semplici, un solo Salta: ' + ct.slice(0, 300));
      await pg.click('#ctlBox button'); await pg.waitForTimeout(1500); ok(await pg.isVisible('#ctlBox .ctl') && /controllo saltato/.test(await pg.innerText('#ctlBox')) && /Riprendi i controlli/.test(await pg.innerText('#ctlBox')), 'Salta vale per tutto e il riquadro resta aperto'); await pg.click('#ctlBox button'); await pg.waitForTimeout(1500); ok(!await pg.evaluate(() => Object.keys(window.__app.D.calib.phSkip || {}).length), 'Riprendi rimette tutti i controlli');
      await go('esp'); ok(await pg.locator('.slotrow').count() === 4, 'Salva: quattro posti in vista');
      // «Dove correggere»: ogni scelta arriva ai filtri veri, anche con «Decisa»; sopra la zona resta il suono della cassa
      const zona = (int, same) => pg.evaluate(async ([int, same]) => {
        const c = window.__app.D.calib, W = ms => new Promise(r => setTimeout(r, ms)), G = window.CinemaCal.GRID, out = [], zero = c.limit; c.intensity = int; c.same = same; window.__calSetM(window.__calM()); window.__calGo('fil'); await W(1500);
        for (const v of ['300', '500', '0']) { document.querySelector(`[data-c="chi"][data-v="${v}"]`).click(); await W(1200); const o = window.__calR().ch[0], H = window.CinemaDSP.firResponse(Float32Array.from(o.fir), G, 48000), mx = (a, b) => Math.max(...G.map((f, i) => f >= a && f <= b ? Math.abs(H[i]) : 0)); out.push({ v, t: (document.querySelector('#calView').innerText.match(/zona corretta: [^\n]*/) || [''])[0], a: mx(380, 480), b: mx(650, 16000) }); }
        c.intensity = 'normal'; c.same = true; c.limit = zero; delete c.zs; for (const g of Object.values(c.groups)) delete g.zone; window.__calSetM(window.__calM()); return out;
      }, [int, same]);
      for (const [int, same] of [['normal', true], ['strong', true], ['normal', false]]) { const z = await zona(int, same); ok(z[0].a < 0.3 && z[0].b < 0.1 && z[1].b < 0.1 && z[2].b > 0.3 && new Set(z.map(x => x.t)).size === 3, `Dove correggere, ${int}${same ? '' : ', curve per gruppo'}: tre scelte, tre filtri diversi ` + JSON.stringify(z)); }
      await go('fil'); await pg.click('[data-c="ftab"][data-v="check"]'); await pg.waitForTimeout(600); const vis = () => pg.evaluate(() => [...document.querySelectorAll('.chkg canvas')].filter(e => e.offsetParent).map(e => e.id).join()); ok(await vis() === 'cfBA,cfBAc', 'Prima e dopo: un grafico per volta ' + await vis());
      await pg.click('[data-c="chkg"][data-v="2"]'); await pg.waitForTimeout(500); ok(await vis() === 'cfAll', 'si passa a Tutte le casse'); const h0 = await pg.evaluate(() => document.querySelector('#cfAll').clientHeight); await pg.click('#cfAll'); await pg.waitForTimeout(400); ok(await pg.evaluate(() => document.querySelector('#cfAll').clientHeight) > h0 && await pg.isVisible('.grande-x'), 'premuto si ingrandisce'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(300); ok(!await pg.locator('.panel.grande').count(), 'Esc lo richiude'); await pg.click('[data-c="chkg"][data-v="1"]');
      await go('#dsp'); await pg.waitForTimeout(800); ok(/Abbassa fino a|Alza fino a/.test(await pg.innerText('#dsSay')), 'DSP: una riga dice cosa alza e cosa abbassa');
      const chk = await pg.evaluate(() => { const b = document.querySelector('.dsct input[type=checkbox]').getBoundingClientRect(); return b.width >= 26 && b.height >= 26; }); ok(chk, 'DSP: caselline grandi');
      // le linee disegnate, lette dal vero filtro salvato
      const g = await pg.evaluate(async () => { const A = window.__app, p = A.curPreset(), F = await A.loadFir(p.id), G = window.CinemaCal.GRID, i = G.findIndex(f => f >= 45), r = window.CinemaDSP.firResponse(F[0], G, p.firFs || 48000), m = window.__calData(0); return { cor: r[i], prima: m.meas[i], nota: document.getElementById('dsNote').innerText }; });
      ok(g.cor < -8, 'DSP: sul picco a 45 Hz la correzione salvata taglia davvero: ' + g.cor.toFixed(1)); ok(!/resta a zero|altra calibrazione/.test(g.nota), 'DSP: nessun avviso con filtri veri: ' + g.nota);
      const dopo = async f => { await pg.evaluate(f); await go('#sinottico'); await go('#dsp'); return pg.innerText('#dsNote'); };
      ok(/altra calibrazione/.test(await dopo(() => { window.__app.curPreset().calib.meas = '2020-01-01'; })), 'DSP: misure di un\'altra calibrazione: lo dice');
      ok(/resta a zero/.test(await dopo(() => { const p = window.__app.curPreset(); delete p.calib.meas; p.useFir = false; p.ch.forEach(c => { c.peq = []; c.geq = null; }); })), 'DSP: calibrazione senza filtri: lo dice');
    }
    ok(!err.length, ui + ': errori ' + err.join(' ')); await pg.close();
  }
  // primo avvio: niente «Avvia l'audio» prima di aver scelto l'impianto
  const pg = await br.newPage({ viewport: { width: 1366, height: 768 } }); await pg.addInitScript(() => { window.__disk = { cfg: '{"news":"99.0.0","seenVer":"99.0.0","eng":{"outName":""}}', blobs: { 'misure.json': 'null' } }; }); await pg.goto(url); await pg.waitForTimeout(1500);
  ok(await pg.isVisible('.laycard') && !await pg.isVisible('#bEng'), 'primo avvio: prima l\'impianto, poi l\'audio'); await pg.click('.laycard[data-v="5.1"]'); await pg.waitForTimeout(900); ok(await pg.evaluate(() => document.getElementById('shState').innerText.length > 0), 'dopo la scelta lo stato dell\'audio torna');
  console.log(`Passi, voto e DSP: ${n - bad}/${n} prove superate`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
