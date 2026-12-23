// RoomCurve - controlli della «Correzione della cassa»: calcolo, motore, CamillaDSP, slot e pagina.
// Uso: node test/speakerfir.js
'use strict';
let fail = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fail++; console.log('  NO  ' + msg); } };
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, `${msg}: ${(+a).toFixed(4)} invece di ${b} (±${tol})`);

console.log('Correzione della cassa: il calcolo');
{
  const SF = require('../app/speakerfir.js'), REF = require('./speakerfir-ref.js');
  near(SF.floorDelay(0.95, 1, 1) * 1000, REF.floorMs, 1e-4, 'cassa: ritardo del rimbalzo sul pavimento (ms)');
  const gainAt = (h, f, fs) => { let re = 0, im = 0; for (let n = 0; n < h.length; n++) { re += h[n] * Math.cos(2 * Math.PI * f * n / fs); im -= h[n] * Math.sin(2 * Math.PI * f * n / fs); } return 10 * Math.log10(re * re + im * im); };
  const O = { delay: REF.delay, upper: REF.upper, maxBoost: REF.maxBoost };
  for (const c of REF.cases) {
    const r = SF.design(REF.signal(c.fs), c.fs, { ...O, cal: c.cal ? REF.cal : null }), nm = `cassa a ${c.fs} Hz${c.cal ? ' con microfono' : ''}`;
    ok(r.fir instanceof Float32Array && r.fir.length === c.taps && r.fs === c.fs && r.cal === c.cal, nm + ': lunghezza, frequenza e microfono dichiarati');
    near(r.range[0], c.lo, 1e-6, nm + ': vale da (Hz)'); ok(r.range[1] === REF.upper, nm + ': vale fino al limite chiesto');
    REF.F.forEach((f, i) => near(gainAt(r.fir, f, c.fs), c.db[i], 0.002, `${nm}: guadagno a ${f} Hz`));
    ok(c.h.every((v, i) => Math.abs(v - r.fir[i]) < 1e-5), nm + ': stessi coefficienti dell\'altra implementazione');
    ok(r.maxErr < 0.01, nm + ': il filtro fa quello che si è chiesto (entro 0,01 dB)');
    ok(r.peakDb >= Math.max(...c.db) - 0.05 && r.peakDb <= REF.maxBoost + 0.05, nm + ': aumento massimo dichiarato giusto e mai oltre il limite');
  }
  // sotto la frequenza affidabile il filtro non tocca niente: fondamentale, là la misura vicina non dice nulla
  const r = SF.design(REF.signal(48000), 48000, O);
  for (const f of [20, 50, 100, 250, 490]) near(gainAt(r.fir, f, 48000), 0, 0.002, `cassa: a ${f} Hz non tocca niente`);
  ok(SF.GRID.every((f, i) => f > r.range[0] || Math.abs(r.corr[i]) < 0.002), 'cassa: anche nel grafico sotto la zona valida la correzione è zero');
  { const i = SF.GRID.findIndex(f => f >= 2000); near(r.pred[i], r.meas[i] + r.corr[i], 1e-9, 'cassa: previsto = prima + correzione'); ok(Math.abs(r.pred[i]) < Math.abs(r.meas[i]) / 4, 'cassa: il picco a 2 kHz quasi sparisce nel previsto'); }
  // fase minima: niente suono prima del colpo
  { let e = 0, t = 0; r.fir.forEach((v, i) => { t += v * v; if (i < 48) e += v * v; }); ok(e / t > 0.9 && Math.abs(r.fir[0]) === Math.max(...r.fir.map(Math.abs)), 'cassa: fase minima, il colpo è il primo campione'); }
  // il rimbalzo (dopo il taglio) non deve cambiare il filtro
  { const x = REF.signal(48000), p = Math.floor(x.length / 10), y = Float64Array.from(x); for (let i = p + 210; i < y.length; i++) y[i] = 0.9 * Math.sin(i); const q = SF.design(y, 48000, O); ok(q.fir.every((v, i) => Math.abs(v - r.fir[i]) < 1e-6), 'cassa: quello che arriva dopo il taglio non conta'); }
  { const q = SF.design(REF.signal(48000).map(v => v * 0.01), 48000, O); ok(q.fir.every((v, i) => Math.abs(v - r.fir[i]) < 1e-6), 'cassa: il volume della misura non conta'); }
  { const q = SF.design(REF.signal(48000).map(v => -v), 48000, O); ok(q.fir.every((v, i) => Math.abs(v - r.fir[i]) < 1e-6), 'cassa: polarità invertita, stesso filtro'); }
  // errori detti in chiaro, mai un filtro inventato
  const err = (x, o, re, m) => { let e = ''; try { SF.design(x, 48000, { ...O, ...o }); } catch (q) { e = q.message; } ok(re.test(e), `${m} (messaggio: ${e || 'nessuno'})`); };
  const s48 = REF.signal(48000);
  err(new Float64Array(4800), {}, /vuota/, 'cassa: misura vuota rifiutata');
  err(s48.map((v, i) => i === 9 ? NaN : v), {}, /non validi/, 'cassa: misura con numeri non validi rifiutata');
  err(s48, { delay: 0 }, /rimbalzo/, 'cassa: tempo del rimbalzo zero rifiutato');
  err(s48, { delay: NaN }, /rimbalzo/, 'cassa: tempo del rimbalzo mancante rifiutato');
  err(s48, { delay: 0.0002 }, /10000 Hz/, 'cassa: rimbalzo troppo vicino, dice da che frequenza vale');
  err(s48.slice(0, 500), {}, /non arriva/, 'cassa: misura più corta del rimbalzo rifiutata');
  err(s48, { cal: [[1000, 0], [20000, 1]] }, /calibrazione/, 'cassa: file del microfono che non copre la banda rifiutato');
  err(s48, { upper: 30000 }, /24000 Hz/, 'cassa: limite alto oltre metà frequenza rifiutato');
  { let e = ''; try { SF.floorDelay(0, 1, 1); } catch (q) { e = q.message; } ok(/positive/.test(e), 'cassa: altezze e distanza devono essere positive'); }
  // picco sul primo campione (misura tagliata da altri): non deve rompersi
  { const q = SF.design(s48.slice(480), 48000, O); ok(q.fir.every(isFinite) && Math.abs(gainAt(q.fir, 2000, 48000) - gainAt(r.fir, 2000, 48000)) < 0.01, 'cassa: funziona anche se la misura parte dal picco'); }
  // disegno nel tempo: il livello del rimbalzo si vede dove deve
  { const v = SF.envelope(REF.signal(48000), 48000, 10), at = t => Math.max(...v.filter(p => Math.abs(p.t - t) < 0.15).map(p => p.db)); near(at(0), 0, 0.01, 'cassa: nel disegno il suono diretto è 0 dB'); near(at(4.5), 20 * Math.log10(0.5), 0.3, 'cassa: nel disegno il rimbalzo è a 4,5 ms'); ok(v.every(p => isFinite(p.db) && p.t <= 10.01), 'cassa: disegno senza buchi'); }
}

console.log('Correzione della cassa: motore di Windows e CamillaDSP');
{
  const DSP = require('../app/dsp.js'), CC = require('../app/camilla.js');
  const P = { upmix: 'off', bm: { on: true, xover: 80, subGain: 0, lfeLpf: 120 }, ch: [{ gain: -2 }, { delay: 1 }, {}, {}, {}, {}, {}, {}] };
  const eng = o => DSP.engineConfig(P, { layout: '5.1', fs: 48000, ...o }), S = ['AAAA', 'BBBB'];
  // spenta: la configurazione deve essere identica a quella di sempre, non solo equivalente
  for (const v of [undefined, null, [], [null, null]]) ok(JSON.stringify(eng({ spkB64: v })) === JSON.stringify(eng({})), `cassa spenta (${JSON.stringify(v)}): configurazione identica a prima`);
  const on = eng({ spkB64: S });
  ok(on.Ch[0].Spk === 'AAAA' && on.Ch[1].Spk === 'BBBB' && on.Ch.slice(2).every(c => !('Spk' in c)), 'cassa: il filtro va solo alle sue casse');
  { const a = JSON.parse(JSON.stringify(on)); a.Ch.forEach(c => delete c.Spk); ok(JSON.stringify(a) === JSON.stringify(eng({})), 'cassa accesa: non cambia nient\'altro'); }
  const by = eng({ spkB64: S, bypass: true }); ok(by.Bypass && by.Ch[0].Spk === 'AAAA', 'cassa: resta anche in misura e in «Prima»');
  ok(!('Spk' in eng({ spkB64: ['A', 'B', 'C', 'D'] }).Ch[3]), 'cassa: il subwoofer non ha mai il filtro della cassa');
  ok(!('Spk' in DSP.engineConfig(P, { layout: '2.0', fs: 48000, spkB64: [null, null, 'C'] }).Ch[2]), 'cassa: niente filtro su una cassa che l\'impianto non ha');

  const dev = { samplerate: 48000, capture: { type: 'Pulse', channels: 8 }, playback: { type: 'Pulse', channels: 8 }, inOrder: 'wav', outOrder: 'wav' };
  const cam = (c, o) => CC.build(c, { ...dev, spkFirPath: k => c.Ch[k] && c.Ch[k].Spk ? `/x/cassa-${k}.wav` : null, ...o });
  const seq = conf => conf.pipeline.flatMap(s => s.type === 'Filter' ? s.names.map(n => ({ n, ch: s.channels })) : [{ n: s.name, ch: null }]), pos = (q, n) => q.findIndex(x => x.n === n);
  const strip = c => { const x = JSON.parse(JSON.stringify(c)); return JSON.stringify(x); };
  ok(strip(cam(eng({}))) === strip(CC.build(eng({}), dev)), 'CamillaDSP, cassa spenta: identica a prima');
  { const q = seq(cam(by)), a = pos(q, 'rc_L_cassa'), b = pos(q, 'rc_uscita');
    ok(a > pos(q, 'rc_ingresso') && a < b && q[a].ch.join() === '0' && q[pos(q, 'rc_R_cassa')].ch.join() === '1', 'CamillaDSP: il filtro c\'è anche in misura, sul canale giusto'); }
  { const c = DSP.engineConfig({ ...P, night: true, limiter: { on: true, ceil: -1 }, bassSup: [{ ch: 0, gainDb: -6, delayMs: 0, hp: 40 }] }, { layout: '5.1', fs: 48000, spkB64: S }), conf = cam(c), q = seq(conf), a = pos(q, 'rc_L_cassa');
    ok(a > pos(q, 'rc_L_livello') && a > pos(q, 'rc_supporto_somma') && a < pos(q, 'rc_notte') && a < pos(q, 'rc_limitatore'), 'CamillaDSP: dopo la stanza e i bassi aggiunti, prima di Notte e limitatore');
    ok(conf.filters.rc_L_cassa.type === 'Conv' && conf.filters.rc_L_cassa.parameters.filename === '/x/cassa-0.wav', 'CamillaDSP: usa il file del filtro della cassa'); }
  // se il file non è stato scritto deve dirlo, non suonare senza filtro facendo finta di niente
  { let e = ''; try { CC.build(on, dev); } catch (q) { e = q.message; } ok(/cassa/.test(e), 'CamillaDSP: filtro della cassa mancante = errore chiaro'); }
  const src = require('fs').readFileSync(require('path').join(__dirname, '../app/camengine.js'), 'utf8');
  ok(/spkFirPath = await firPaths\(c, 'Spk', 'cassa-'\)/.test(src), 'CamillaDSP: i file dei filtri della cassa si scrivono come gli altri');
}

console.log('Correzione della cassa: ogni slot ricorda con che cosa è stato misurato');
{
  const SF = require('../app/speakerfir.js'), on = { on: true, id: 'c1' }, off = { on: false, id: 'c1' };
  ok(SF.keyOf(on) === 'c1' && SF.keyOf(off) === '' && SF.keyOf({ on: true }) === '' && SF.keyOf(null) === '', 'slot: la chiave è il filtro acceso, vuota se spento');
  const M = (...k) => ({ positions: k.map(x => x === null ? null : x === undefined ? { ch: {} } : { ch: {}, spk: x }) });
  ok(SF.measKey(null) === null && SF.measKey(M()) === null && SF.measKey(M(null, null)) === null, 'slot: senza misure non si sa');
  ok(SF.measKey(M('c1', null, 'c1')) === 'c1' && SF.measKey(M('', '')) === '', 'slot: tutte le misure uguali');
  ok(SF.measKey(M(undefined, '')) === '', 'slot: le misure fatte prima di questa funzione valgono come «senza»');
  ok(SF.measKey(M('c1', '')) === 'misto' && SF.measKey(M('c1', undefined)) === 'misto', 'slot: misure fatte in modi diversi riconosciute');
  const S = (spk, x) => ({ calib: { date: 'x' }, spk, ...x }), mm = (p, s) => SF.mismatch(p, s);
  ok(mm(S(''), off) === null && mm(S('c1'), on) === null && mm(S(undefined), off) === null, 'slot: niente avviso quando è tutto come alla misura');
  ok(mm(S(''), on) === 'acceso' && mm(S(undefined), on) === 'acceso', 'slot: misurato senza, ora acceso');
  ok(mm(S('c1'), off) === 'spento', 'slot: misurato con, ora spento');
  ok(mm(S('c0'), on) === 'altro' && mm(S('c0'), off) === 'altro' && mm(S('misto'), on) === 'altro' && mm(S('misto'), off) === 'altro', 'slot: misurato con un filtro diverso o in modi diversi');
  ok(mm({ ch: [] }, on) === null && mm(null, on) === null && mm(S('', { geo: true }), on) === null, 'slot: senza calibrazione, o fatto senza microfono, niente avviso');
  // salvataggio: il filtro torna uguale, e un file di un altro filtro non si usa
  const f = Float32Array.from([1, -0.5, 0.25]), pk = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64'), un = s => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  const t = SF.pack('c1', { 0: { fir: f, fs: 44100, meas: SF.GRID.map(() => 1.23456), corr: SF.GRID.map(() => -1), range: [500, 16000], cal: true, peakDb: 2.5 } }, pk), u = SF.unpack(t, 'c1', un);
  ok(u && u[0].fir.join() === f.join() && u[0].fs === 44100 && u[0].range[0] === 500 && u[0].cal === true && Math.abs(u[0].meas[3] - 1.23) < 1e-9 && Math.abs(u[0].pred[3] - 0.23) < 1e-9, 'slot: filtro e curve tornano uguali dopo il salvataggio');
  for (const [x, m] of [[t, 'c2'], ['{rotto', 'c1'], [null, 'c1'], ['', 'c1'], ['{}', 'c1'], [t.replace(/"b64":"[^"]*"/, '"b64":""'), 'c1']]) ok(SF.unpack(x, m, un) === null, `slot: file del filtro mancante, rovinato o di un altro filtro = nessun filtro (${String(x).slice(0, 12)})`);
  near(SF.headroom({ 0: { peakDb: 2.41 }, 1: { peakDb: 1 } }), 2.5, 1e-9, 'cassa: il volume scende di quanto il filtro alza al massimo'); near(SF.headroom({ 0: { peakDb: 0 } }), 0, 1e-9, 'cassa: se non alza niente il volume non scende'); near(SF.headroom({ 0: { peakDb: 2.5 } }), 2.5, 1e-9, 'cassa: margine senza arrotondare oltre');
}

{
  // il vero camilladsp: un impulso attraverso la configurazione di RoomCurve deve uscire come il filtro (lo lancia la CI: camilladsp test/out/cassa.yml, poi node test/speakerfir.js uscita)
  const SF = require('../app/speakerfir.js'), DSP = require('../app/dsp.js'), CC = require('../app/camilla.js'), REF = require('./speakerfir-ref.js'), fs = require('fs'), path = require('path');
  const out = path.join(__dirname, 'out'), FS = 48000, N = 16384, f = i => path.join(out, i); fs.mkdirSync(path.join(out, 'check'), { recursive: true });
  const fir = SF.design(REF.signal(FS), FS, { delay: 0.004 }).fir, b64 = Buffer.from(fir.buffer, fir.byteOffset, fir.byteLength).toString('base64');
  if (process.argv[2] === 'uscita') {
    console.log('Correzione della cassa attraverso il vero camilladsp');
    const g = new Float32Array(fs.readFileSync(f('cassa-uscita.raw')).buffer.slice(0)); fs.unlinkSync(f('cassa-uscita.raw'));   // ogni confronto vuole un'uscita nuova
    let e = 0, o = 0; const a = g[1];   // la destra non ha filtro: è il riferimento (il livello comune, per esempio 0,707 nel 2.0, è lo stesso)
    for (let i = 0; i < N; i++) { e = Math.max(e, Math.abs(g[i * 2] - a * (fir[i] || 0))); o = Math.max(o, Math.abs(g[i * 2 + 1] - (i ? 0 : a))); }
    ok(a > 0.1, 'camilladsp: l\'impulso è passato'); ok(e < 1e-6, `camilladsp: la sinistra esce col filtro (errore ${e.toExponential(1)})`); ok(o < 1e-6, `camilladsp: la destra non cambia (errore ${o.toExponential(1)})`);
  } else {
    fs.writeFileSync(f('cassa-L.wav'), Buffer.from(CC.wavF32(fir, FS))); const imp = new Float32Array(N * 2); imp[0] = imp[1] = 0.25; fs.writeFileSync(f('cassa-impulso.raw'), Buffer.from(imp.buffer));
    const base = { capture: { type: 'Pulse', device: 'RoomCurve.monitor', channels: 2 }, playback: { type: 'Pulse', device: 'x', channels: 2 }, fs: FS, rate: FS, chunk: 1024, spkFirPath: k => k === 0 ? f('cassa-L.wav') : null };
    for (const [n, byp] of [['cassa', false], ['cassa-passante', true]]) {
      const c = CC.build(DSP.engineConfig(DSP.defPreset(), { layout: '2.0', fs: FS, dspOn: true, bypass: byp, vol: 0, spkB64: { 0: b64 } }), base); fs.writeFileSync(f(`check/${n}.yml`), CC.toYaml(c, n));
      c.devices = { samplerate: FS, chunksize: 1024, capture: { type: 'RawFile', filename: f('cassa-impulso.raw'), channels: 2, format: 'F32_LE' }, playback: { type: 'File', filename: f('cassa-uscita.raw'), channels: 2, format: 'F32_LE' } };
      fs.writeFileSync(f(n + '.yml'), CC.toYaml(c, n)); }
    ok(/rc_L_cassa/.test(fs.readFileSync(f('cassa.yml'), 'utf8')) && /rc_L_cassa/.test(fs.readFileSync(f('cassa-passante.yml'), 'utf8')), 'camilladsp: configurazioni di prova con il filtro');
  }
}

{
  console.log('Correzione della cassa: due vie, il rimbalzo del woofer arriva prima di quello del tweeter');
  // tweeter a 1 m, woofer a 0,6 m, microfono a 1 m di altezza e 1 m di distanza, incrocio LR4 a 2 kHz, pavimento 0,8 (sorgente immagine)
  const SF = require('../app/speakerfir.js'), CAL = require('../app/calmath.js'), FS = 48000, N = 32768, HT = 1, HW = 0.6, HM = 1, D = 1;
  const make = floor => {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let k = 1; k < N / 2; k++) {
      const f = k * FS / N, u = f / 2000, d1 = 1 - u * u, d2 = Math.SQRT2 * u, q = d1 * d1 + d2 * d2, r = (d1 * d1 - d2 * d2) / (q * q), i = -2 * d1 * d2 / (q * q); let a = 0, b = 0;   // r + j i = 1/(1 + √2 s + s²)²
      for (const [h, g] of [[HW, 1], [HT, u ** 4]]) for (const [m, z] of [[1, h - HM], ...(floor ? [[0.8, h + HM]] : [])]) {
        const l = Math.hypot(D, z), p = -2 * Math.PI * f * ((l - D) / SF.C.SOUND + 0.01), c = Math.cos(p) * g * m / l, s = Math.sin(p) * g * m / l; a += r * c - i * s; b += r * s + i * c; }
      re[k] = re[N - k] = a; im[k] = b; im[N - k] = -b; }
    CAL.fft(re, im, true); return re; };
  const room = make(true), free = make(false), worst = h => { const delay = SF.floorDelay(h, HM, D), a = SF.design(room, FS, { delay }), b = SF.design(free, FS, { delay }); return Math.max(...SF.GRID.map((f, i) => f > a.range[0] && f < 16000 ? Math.abs(a.corr[i] - b.corr[i]) : 0)); };
  const lowest = worst(HW), tweeter = worst(HT);
  ok(lowest < 0.1, `con l'altezza dell'altoparlante più basso il pavimento non entra nel filtro (${lowest.toFixed(2)} dB)`);
  ok(tweeter > 1, `con quella del tweeter entrerebbe: per questo la pagina chiede il più basso (${tweeter.toFixed(2)} dB)`);
}

{
  console.log('Correzione della cassa: casse alte, il soffitto arriva prima del pavimento');
  const SF = require('../app/speakerfir.js'), FS = 48000, c = 343, H = 2.7;
  { const b = SF.firstBounce({ dist: 1, hs: 0.95, hm: 1, ceil: H }); ok(b.from === 'pavimento', 'rimbalzo: cassa in basso, vince il pavimento'); near(b.t * 1000, 3.470004, 1e-4, 'rimbalzo: uguale al conto di prima (ms)'); }
  { const b = SF.firstBounce({ dist: 1, hs: 2.2, hm: 2.2, ceil: H }); ok(b.from === 'soffitto', 'rimbalzo: surround alta, vince il soffitto'); near(b.t * 1000, (Math.SQRT2 - 1) / c * 1000, 1e-6, 'rimbalzo: soffitto a 50 cm da cassa e microfono (ms)'); }
  for (const x of [0, null, undefined, NaN]) ok(SF.firstBounce({ dist: 1, hs: 2.2, hm: 2.2, ceil: x }).from === 'pavimento', `rimbalzo: soffitto non indicato (${x}), conta il pavimento come prima`);
  for (const g of [{ hs: 2.8, hm: 1 }, { hs: 1, hm: 2.8 }]) { let e = ''; try { SF.firstBounce({ dist: 1, ceil: H, ...g }); } catch (q) { e = q.message; } ok(/soffitto/.test(e), 'rimbalzo: cassa o microfono più alti del soffitto, lo dice'); }
  // woofer in basso e tweeter in alto: conta il primo dei quattro rimbalzi (sorgenti immagine calcolate qui, a parte)
  { let worst = 0, k = 0; const img = (h, m, p) => (Math.hypot(1, 2 * p - h - m) - Math.hypot(1, h - m)) / c; for (const hs of [0.4, 0.95, 1.2, 1.8, 2.1]) for (const ht of [hs, hs + 0.2, hs + 0.5]) for (const hm of [1, 1.5, 2.2]) { if (ht >= H) continue; k++; const b = SF.firstBounce({ dist: 1, hs, ht, hm, ceil: H }), all = [img(hs, hm, 0), img(ht, hm, 0), img(hs, hm, H), img(ht, hm, H)]; worst = Math.max(worst, Math.abs(b.t - Math.min(...all))); }
    ok(k > 35 && worst < 1e-12, `rimbalzo: due altoparlanti, conta sempre il primo dei quattro (${k} casi)`); }
  { let e = ''; try { SF.firstBounce({ dist: 1, hs: 1.2, ht: 1, hm: 1, ceil: H }); } catch (q) { e = q.message; } ok(/più alto non può/.test(e), 'rimbalzo: altoparlante più alto scritto sotto quello più basso, lo dice'); }
  { let e = ''; try { SF.firstBounce({ dist: 1, hs: 2.5, ht: 2.75, hm: 1, ceil: H }); } catch (q) { e = q.message; } ok(/soffitto/.test(e), 'rimbalzo: tweeter sopra il soffitto, lo dice'); }
  // cassa inventata a 2,2 m con pavimento e soffitto: il filtro giusto è quello della cassa da sola
  const spk = Float64Array.from({ length: 4096 }, (_, m) => { const t = m / FS; return (m ? 0 : 1) + 0.10 * Math.exp(-t / 0.00125) * Math.cos(2 * Math.PI * 2000 * t) + 0.06 * Math.exp(-t / 0.0006) * Math.cos(2 * Math.PI * 6000 * t + 0.7); });
  const add = (x, at, a) => { const i0 = Math.floor(at), r = at - i0; spk.forEach((v, i) => { if (i0 + i + 1 < x.length) { x[i0 + i] += a * (1 - r) * v; x[i0 + i + 1] += a * r * v; } }); };
  const alone = new Float64Array(9600), room = new Float64Array(9600); add(alone, 960, 1); add(room, 960, 1);
  for (const d of [2.2, H - 2.2]) { const extra = Math.hypot(1, 2 * d) - 1; add(room, 960 + extra / c * FS, 0.9 / (1 + extra)); }
  const off = delay => { const a = SF.design(room, FS, { delay }), b = SF.design(alone, FS, { delay }); return Math.max(...SF.GRID.map((f, i) => f > a.range[0] * 1.42 && f < 11000 ? Math.abs(a.corr[i] - b.corr[i]) : 0)); };
  const eF = off(SF.floorDelay(2.2, 2.2, 1)), eC = off(SF.firstBounce({ dist: 1, hs: 2.2, hm: 2.2, ceil: H }).t);
  ok(eF > 3, `cassa alta: contando solo il pavimento il soffitto entra nel filtro (errore ${eF.toFixed(1)} dB)`); ok(eC < 0.05, `cassa alta: contando il soffitto il filtro è quello della cassa da sola (errore ${eC.toFixed(3)} dB)`);
}

{
  console.log('Correzione della cassa: salvare una cassa non toglie le altre');
  const SF = require('../app/speakerfir.js'), A = { peakDb: 1 }, B = { peakDb: 2 }, X = { peakDb: 3 }, eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m);
  eq(SF.merge({ 0: A, 1: B }, { 2: X }, {}), { 0: A, 1: B, 2: X }, 'salva: le casse già salvate restano'); eq(SF.merge({ 0: A, 1: B }, { 1: X }, {}), { 0: A, 1: X }, 'salva: la misura nuova prende il posto della vecchia');
  eq(SF.merge({ 0: A, 1: B }, { 0: X }, { 1: true }), { 0: X }, 'salva: una cassa saltata o «Non corretta» perde il filtro, le altre no'); eq(SF.merge(null, { 0: X }, {}), { 0: X }, 'salva: la prima volta ci sono solo i filtri nuovi');
  { const a = { 0: A }; SF.merge(a, { 0: X }, {}); ok(a[0] === A, 'salva: i filtri in uso non cambiano finché non si salva'); }
}

console.log(`\n${n - fail}/${n} controlli superati`);
process.exit(fail ? 1 : 0);
