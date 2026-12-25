// RoomCurve - prove dell'interfaccia: spunte solo sui passi finiti, voto con il nome della calibrazione, quattro posti, grafico DSP dopo un salvataggio vero.
'use strict';
const { chromium } = require('playwright'), { fakeMeasurements, serve } = require('./ui-comune.js');
let n = 0, bad = 0; const ok = (c, t) => { n++; if (!c) { bad++; console.log('  NO  ' + t); } };
(async () => {
  const srv = serve(fakeMeasurements()), br = await chromium.launch(), url = `http://127.0.0.1:${srv.address().port}/index.html`;
  for (const ui of ['expert', 'simple']) {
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
      await go('mis'); const m = await pg.innerText('#calView'); ok(/Veloce: finisco e salvo da solo/.test(m) && !/Express|60 dB\b.*60 dB/.test(m) && /sentito bene tutte/.test(m), 'Misura: «Veloce», niente numeri uguali per tutte');
      ok(!await pg.isVisible('[data-c="clear"]'), 'Misura: cancella e importa stanno nei dettagli'); await pg.click('#misMore > summary'); ok(await pg.isVisible('[data-c="clear"]') && await pg.isVisible('[data-c="import"]') && await pg.isVisible('[data-v="sig"]'), 'Misura: i dettagli hanno tutto');
      await go('esp'); ok(await pg.locator('.slotrow').count() === 4, 'Salva: quattro posti in vista');
      await go('#dsp'); await pg.waitForTimeout(800);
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
