// RoomCurve - prova: i tre accorciamenti (passate corte al punto 1, punto dopo che parte da solo, «Rifai con le stesse scelte») e il ritardo L/R dalla fase.
// L'uscita del browser torna al microfono finto con sinistra e destra su ritardi diversi: le misure sono vere, non inventate. Uso: node test/ui-veloce.js
const { chromium } = require('playwright'), { fakeMeasurements, serve } = require('./ui-comune.js');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) fail++; console.log((c ? '  ok  ' : '  NO  ') + m); };
(async () => {
  const srv = serve(fakeMeasurements()), base = `http://127.0.0.1:${srv.address().port}/index.html`, arg = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
  const br = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: arg } : { args: arg });
  const run = async ui => { const pg = await br.newPage({ viewport: { width: 1360, height: 900 } }), errs = []; pg.on('pageerror', e => errs.push(String(e.stack || e)));
    await pg.addInitScript(ui => { localStorage.setItem('rc-lang', 'it'); window.__noWzBoot = true; window.__startView = 'sinottico'; window.__disk = window.__disk || { cfg: JSON.stringify({ eng: { outName: 'Scheda USB', inName: 'CABLE Input', mode: 'exclusive', modeSet: true }, dsp: { layout: '2.0', on: true }, calib: { step: 'mis', arr: 'desk', intensity: 'strong', firStep: 1, autoPt: 10, level: -15, mics: [{ deviceId: 'finto', label: 'finto' }] }, ui, seenUi: true, starAsked: true, news: '99.0.0', seenVer: '99.0.0' }), blobs: { 'misure.json': 'null' } }; }, ui);
    await pg.goto(base); await pg.waitForTimeout(1200);
    await pg.evaluate(async () => { const A = window.__app, C0 = AudioNode.prototype.connect, E = A.E; E.st = { input: { name: 'CABLE Output', ch: 8, rate: 48000 }, output: { name: 'Scheda USB', ch: 2, rate: 48000 } }; E.running = true; E.ready = true;
      let dst = null; window.__freq = []; AudioNode.prototype.connect = function (t, a, b) { if (this instanceof OscillatorNode) window.__freq.push(this.frequency.value);
        if (A.AC && t === A.AC.destination && dst) { if (!(this instanceof ChannelMergerNode)) return C0.call(this, t); const sp = A.AC.createChannelSplitter(this.numberOfInputs); C0.call(this, sp); [[0, .5, .0095], [1, .5, .0099]].forEach(([i, g, d]) => { const G = A.AC.createGain(), D = A.AC.createDelay(1); G.gain.value = g; D.delayTime.value = d; C0.call(sp, G, i); C0.call(G, D); C0.call(D, dst); }); return t; }
        return a == null ? C0.call(this, t) : b == null ? C0.call(this, t, a) : C0.call(this, t, a, b); };
      A.audio(); await A.AC.resume(); dst = A.AC.createMediaStreamDestination(); dst.channelCount = 1;
      { const s = A.AC.createBufferSource(), b = A.AC.createBuffer(1, 96000, 48000), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 2e-4; s.buffer = b; s.loop = true; C0.call(s, dst); s.start(); }
      navigator.mediaDevices.getUserMedia = async () => dst.stream; location.hash = '#calibrazione'; await new Promise(r => setTimeout(r, 300)); window.__calGo('mis'); });
    const w = ms => pg.waitForTimeout(ms), big = () => pg.innerText('#avanti .wznext'), pts = () => pg.evaluate(() => ((window.__calM() || {}).positions || []).filter(Boolean).length), cd = () => pg.evaluate(() => (document.getElementById('cdN') || {}).textContent || '');
    const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return Date.now() - t; await w(100); } return null; };
    await w(700); ok(/Misura il punto 1/.test(await big()), `${ui}: si parte dal punto 1`); const T = Date.now(); await pg.click('#avanti .wznext'); await until(async () => await pts() === 1, 60000); const s1 = (Date.now() - T) / 1000;
    ok(s1 > 19 && s1 < 27, `${ui}: punto 1 stereo in ${s1.toFixed(1)} s (prima circa 32)`);
    const m = await pg.evaluate(() => { const M = window.__calM(), p = M.positions[0]; return { lp: M.lp, rep: p.rep, tref: p.tref, d: (p.ch[1].arr - p.ch[0].arr) * 1000 }; });
    ok(m.lp === 1, `${ui}: misura nuova, ritardo dalla fase`); ok(m.rep && m.rep.n === 3 && m.rep.v[0].length === 3 && m.rep.v[0].every(v => v != null), `${ui}: tre passate lette tutte ${JSON.stringify(m.rep && m.rep.v)}`);
    // il computer carico può perdere audio: in quel caso il programma avvisa e non deve partire da solo
    if (!(m.rep.ok && m.tref.ok)) { console.log('   audio interrotto dal computer: ripeto'); ok(!(await cd()), `${ui}: con un avviso non parte da solo`); await pg.close(); return false; }
    ok(Math.abs(m.d - 0.4) < 0.03, `${ui}: differenza vera 0,400 ms, letta ${m.d.toFixed(3)}`);
    ok(await until(async () => +(await cd()) > 0, 3000) != null && /Parti subito/.test(await big()) && /Metti il microfono al punto 2/.test(await pg.innerText('#calView')), `${ui}: parte il conto per il punto 2`); if (process.env.FOTO) await pg.screenshot({ path: `${process.env.FOTO}/conto-${ui}.png` });
    await pg.keyboard.press('Escape'); await w(400); ok(!(await cd()) && /Misura il punto 2/.test(await big()) && await pts() === 1, `${ui}: Esc ferma il conto`); await w(11000); ok(await pts() === 1 && /Misura il punto 2/.test(await big()), `${ui}: fermato resta fermo`);
    await pg.click('#avanti .wznext'); await until(async () => await pts() === 2, 40000); await until(async () => +(await cd()) > 0, 3000); await w(500); const q = Date.now(); await pg.click('#avanti .wznext'); await w(500); ok(/Misuro/.test(await big()), `${ui}: «Parti subito» misura subito`); await until(async () => await pts() === 3, 40000);
    await until(async () => +(await cd()) > 0, 3000); await pg.click('#avanti [data-c="cdstop"]'); await w(300); ok(!(await cd()) && /Misura il punto 4/.test(await big()), `${ui}: «Ferma il conto» lo ferma`);
    await pg.click('#avanti .wznext'); await until(async () => await pts() === 4, 40000); await pg.evaluate(() => { window.__freq.length = 0; }); await until(async () => +(await cd()) > 0, 3000); const dt = await until(async () => /Misuro/.test(await big()), 14000); ok(dt > 8000 && dt < 12000, `${ui}: senza toccare niente parte dopo ${(dt / 1000).toFixed(1)} s`); ok(await pg.evaluate(() => window.__freq.filter(f => f === 880).length) === 3, `${ui}: tre bip prima di partire`);
    await until(async () => await pts() === 5, 40000); await until(async () => +(await cd()) > 0, 3000); await pg.evaluate(() => { location.hash = '#sinottico'; }); await w(12000); ok(await pts() === 5 && !(await pg.evaluate(() => window.__app.E.measuring)), `${ui}: cambiando pagina il conto si ferma`);
    // calcolo: sinistra e destra in fase, sul campione giusto
    await pg.evaluate(() => { location.hash = '#calibrazione'; }); await w(400); await pg.evaluate(() => window.__calGo('esp')); await w(2500); await pg.click('#avanti .wznext[data-c="toslot"]'); await until(() => pg.evaluate(() => window.__app.D.dsp.presets.some(p => p.calib)), 30000); await w(1500);
    const c = await pg.evaluate(() => { const p = window.__app.curPreset(); return { d: p.ch[0].delay - p.ch[1].delay, id: p.id }; }); ok(Math.abs(c.d - 0.4) < 0.012, `${ui}: ritardo messo ${c.d.toFixed(2)} ms`);
    // rifai con le stesse scelte
    const st = () => pg.evaluate(() => { const c = window.__app.D.calib; return JSON.stringify([c.arr, c.intensity, c.mode, c.level, c.groups, c.slots, window.__app.D.dsp.presets, c.mics[0].deviceId]); }); const a = await st(); ok(/Rifai con le stesse scelte/.test(await pg.innerText('#avanti')), `${ui}: in Salva c'è «Rifai con le stesse scelte»`); if (process.env.FOTO) await pg.screenshot({ path: `${process.env.FOTO}/rifai-${ui}.png` });
    await pg.click('#avanti [data-c="rifai"]'); await w(1200); ok(await pts() === 0 && /Misura il punto 1/.test(await big()), `${ui}: va dritto a Misura, punto 1`); ok(await st() === a, `${ui}: scelte e calibrazione salvata uguali`);
    await pg.evaluate(() => { location.hash = '#sinottico'; }); await w(500); ok(/Rifai con le stesse scelte/.test(await pg.innerText('#avanti')) || !(await pg.evaluate(() => window.__strada().end)), `${ui}: c'è anche in Volume`);
    ok(!errs.length, `${ui}: nessun errore ${errs[0] || ''}`); await pg.close(); return true; };
  for (const ui of ['simple', 'expert']) for (let i = 0; i < 3; i++) if (await run(ui)) break;
  await br.close(); srv.close(); console.log(`\naccorciamenti: ${n - fail}/${n} prove superate`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('NO: ' + (e && e.stack || e)); process.exit(1); });
