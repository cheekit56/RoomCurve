// RoomCurve - prove del grafico «Equalizzatore» della pagina DSP: legenda, colori nel tema chiaro e filtri FIR nel conto.
// Esegue il vero app/dspui.js con una pagina finta, senza browser. Uso: node test/dspgraph.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const DSP = require('../app/dsp.js'), CAL = require('../app/calmath.js'), G = CAL.GRID, app = f => fs.readFileSync(path.join(__dirname, '../app', f), 'utf8');
let fail = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fail++; console.log('  NO  ' + msg); } };
const maxDiff = (a, b, lo = 20, hi = 20000) => a && b ? Math.max(...G.map((f, i) => f >= lo && f <= hi ? Math.abs(a[i] - b[i]) : 0)) : Infinity;

/* pagina finta: registra ogni linea disegnata (colore, tratteggio, spessore, punti) e ogni scritta */
function page({ preset, firs = {}, meas = null, firOff = false, width = 1000, tr = null, loadFir = null, light = false }) {
  const lines = [], texts = []; let cur = null, st = { dash: [] };
  const ctx = {
    setTransform() { }, clearRect() { }, fillRect() { }, save() { }, restore() { }, measureText: t => ({ width: String(t).length * 7 }),
    setLineDash(d) { st.dash = d; }, beginPath() { cur = []; }, moveTo(x, y) { cur.push([x, y]); }, lineTo(x, y) { cur.push([x, y]); },
    stroke() { lines.push({ color: this.strokeStyle, dash: [...st.dash], width: this.lineWidth, pts: cur }); }, fillText(t, x, y) { texts.push({ t: String(t), x, y }); }
  };
  const els = {}, el = s => els[s] = els[s] || { innerHTML: '', textContent: '', style: {}, clientWidth: width, clientHeight: 260, isConnected: true, getContext: () => ctx, addEventListener() { }, querySelector: () => null, querySelectorAll: () => [], classList: { toggle() { }, add() { }, remove() { } } };
  const D = { ui: 'expert', dsp: { on: true, layout: '2.0', presets: [preset], cur: preset.id, firOff } };
  const A = {
    D, $: el, $$: () => [], esc: s => String(s), uid: () => 'x', clamp: (v, a, b) => Math.max(a, Math.min(b, v)), curPreset: () => preset, LBL: ['L', 'R'], AC: { sampleRate: 48000 }, toast() { }, save() { }, applyDSP() { }, HR: 0, camMode: () => false,
    loadFir: loadFir || (async id => firs[id] || null), chList: () => [0, 1]
  };
  const win = { RC_THEME: light ? 'light' : 'dark', __app: A, CinemaDSP: DSP, CinemaCal: CAL, addEventListener() { }, __calData: () => meas, devicePixelRatio: 1, RC_tr: tr || undefined };
  const sb = { window: win, document: { addEventListener() { }, body: {}, querySelector: el, getElementById: el }, location: { hash: '#dsp' }, getComputedStyle: () => ({ getPropertyValue: v => v }), console, setTimeout, clearTimeout, Math, Object, Array, Number, String, Promise };
  if (!win.RCLavoro) win.RCLavoro = { su: (k, f) => f };   // il riquadro «cosa sto facendo» ha le sue prove in ui-strada
  vm.runInNewContext(app('grafici.js'), sb, { filename: 'grafici.js' });
  vm.runInNewContext(app('dspui.js'), sb, { filename: 'dspui.js' });
  const draw = async () => { lines.length = 0; texts.length = 0; await win.__dspGraph(); await new Promise(r => setTimeout(r, 5)); return view(); };
  const view = () => {
    const curves = lines.filter(l => l.pts.length === G.length), marks = lines.filter(l => l.pts.length === 2 && l.pts[0][1] === l.pts[1][1] && l.pts[1][0] - l.pts[0][0] < 60);
    return { curves, marks, texts, note: els['#dsNote'] ? els['#dsNote'].innerHTML : '', lines };
  };
  return { draw, view, D, A, els };
}
/* da pixel a dB, con le tacche dell'asse a sinistra */
const toDb = (v, c) => {  const t = v.texts.filter(q => q.x === 44 && /^[+-]?\d+$/.test(q.t)).map(q => [+q.t, q.y - 5]), [a, b] = [t[0], t[t.length - 1]]; return c.pts.map(p => a[0] + (p[1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); };
const byColor = (v, c) => v.curves.find(q => q.color === c);
const MEAS = '#a9b8c8', GOAL = '#ffcf5c', AFTER = '#3fcf8e', CORR = '#ff9f4a';
const mk = o => ({ id: 'p1', name: 'Slot 1', calib: { fs: 48000 }, ch: [{ gain: 0, delay: 0, peq: [], ...o.ch }, { gain: 0, delay: 0, peq: [] }], ...o.p });
const meas = { meas: G.map(f => -4 + 6 * Math.exp(-(Math.log2(f / 60) ** 2) * 4) + 3 * Math.exp(-(Math.log2(f / 3000) ** 2) * 2)), target: G.map(() => -4) };
const PEQ = [{ on: true, type: 'peaking', f: 60, g: -6, q: 2 }];

(async () => {
  console.log('1) Risposta di un FIR');
  if (typeof DSP.firResponse !== 'function') ok(false, 'manca DSP.firResponse');
  else {
    const R = (h, f, fs = 48000) => DSP.firResponse(Float32Array.from(h), f, fs);
    ok(R([0, 0, 0.5], [20, 1000, 19000]).every(v => Math.abs(v + 6.0206) < 1e-4), 'mezzo impulso ritardato: −6,02 dB a tutte le frequenze');
    ok(Math.abs(R([0.5, 0.5], [12000])[0] - 20 * Math.log10(Math.cos(Math.PI / 4))) < 1e-6, 'media di due campioni: |cos(πf/fs)|');
    ok(Math.abs(R([0.5, 0.5], [12000], 96000)[0] - 20 * Math.log10(Math.cos(Math.PI / 8))) < 1e-6, 'conta la frequenza di campionamento');
    ok(Number.isFinite(R([0, 0, 0], [100])[0]), 'filtro tutto a zero: nessun infinito');
    const L = 65536, h = new Float32Array(L);
    // stesso conto fatto a mano, con seni e coseni, su un filtro lungo e rumoroso
    let s = 1; for (let i = 0; i < L; i++) { s = s * 16807 % 2147483647; h[i] = (s / 2147483647 - 0.5) * Math.exp(-i / 6000) * 0.05; } h[8000] += 1;
    const F = [20, 63.7, 1000, 15000], hand = F.map(f => { let re = 0, im = 0; const w = 2 * Math.PI * f / 48000; for (let i = 0; i < L; i++) { re += h[i] * Math.cos(w * i); im -= h[i] * Math.sin(w * i); } return 10 * Math.log10(re * re + im * im); });
    ok(DSP.firResponse(h, F, 48000).every((v, i) => Math.abs(v - hand[i]) < 1e-6), 'filtro da 65536 campioni: uguale al conto fatto a mano');
  }

  console.log('2) Legenda: solo le linee disegnate, con lo stesso segno');
  {
    const v = await page({ preset: mk({ ch: { peq: PEQ } }) }).draw();
    ok(v.curves.length === 1 && byColor(v, CORR), 'senza misure: una sola linea, la correzione');
    ok(v.marks.length === 1 && v.texts.filter(q => q.t === 'Correzione applicata').length === 1 && !v.texts.some(q => q.t === 'Obiettivo'), 'senza misure: una sola voce di legenda');
    ok(/solo la correzione applicata/.test(v.note), 'senza misure: lo dice');
  }
  {
    const v = await page({ preset: mk({ ch: { peq: PEQ } }), meas }).draw();
    ok(v.curves.length === 4 && [MEAS, GOAL, AFTER, CORR].every(c => byColor(v, c)), 'con le misure: quattro linee');
    ok(v.marks.length === 4 && v.marks.every(m => { const c = byColor(v, m.color); return c && String(c.dash) === String(m.dash) && c.width === m.width; }), 'ogni segno della legenda ha colore, tratteggio e spessore della sua linea');
    ok(new Set(v.curves.map(c => String(c.dash))).size === 4, 'le quattro linee si distinguono anche senza colori');
    const low = Math.max(...v.marks.map(m => m.pts[0][1])), top = Math.min(...v.lines.filter(l => !v.marks.includes(l)).flatMap(l => l.pts.map(p => p[1])));
    ok(v.marks.length === 4 && low < top, 'la legenda sta sopra il grafico e non copre le curve');
    ok(/calcolat/.test(v.note), 'dice che «Dopo la correzione» è un calcolo');
    ok(maxDiff(toDb(v, byColor(v, AFTER)), meas.meas.map((m, i) => 4 + m + DSP.peqResponse(PEQ, G, 48000)[i])) < 0.01, 'filtri parametrici: dopo = misura + correzione');
  }
  {
    const tr = s => ({ 'Curva misurata (prima)': 'Gemessene Kurve (vorher) sehr lang', 'Obiettivo': 'Ziel' })[s] || s;
    for (const [w, t] of [[330, null], [560, tr], [1000, tr]]) {
      const v = await page({ preset: mk({}), meas, width: w, tr: t }).draw(), names = v.marks.map(m => v.texts.find(q => Math.abs(q.y - 5 - m.pts[0][1]) < 1 && q.x > m.pts[1][0] && q.x < m.pts[1][0] + 12));
      const box = names.map((q, i) => q && [v.marks[i].pts[0][0], q.x + q.t.length * 7, q.y]);
      ok(box.length === 4 && box.every(b => b && b[1] <= w), `legenda larga ${w}: nessuna voce esce dal riquadro`);
      ok(box.length === 4 && box.every((b, i) => box.every((c, j) => i === j || !b || !c || b[2] !== c[2] || b[1] < c[0] || c[1] < b[0])), `legenda larga ${w}: nessuna voce sopra l'altra`);
    }
  }

  console.log('3) Tema chiaro: ogni curva si vede sul bianco');
  {
    const m = app('theme.js').match(/const MAP = (\{[\s\S]*?\n  \});/), MAP = vm.runInNewContext('(' + m[1] + ')'), v = await page({ preset: mk({}), meas, light: true }).draw();
    const lum = c => { const h = /^#(..)(..)(..)$/.exec(MAP[c] || c); if (!h) return 1; const [r, g, b] = h.slice(1).map(x => { const s = parseInt(x, 16) / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ct = c => 1.05 / (lum(c) + 0.05);
    ok(v.curves.length === 4 && ct(v.curves[0].color) > 4.5, 'curva misurata: contrasto col bianco ' + ct(v.curves[0].color).toFixed(1));
    ok(v.curves.every(c => ct(c.color) > 1.9), 'nessuna curva quasi bianca: ' + v.curves.map(c => ct(c.color).toFixed(1)).join(' '));
  }

  console.log('4) I filtri FIR contano nel grafico');
  {
    const opt = { fmin: 30, fmax: 16000, fixedRange: true, maxBoost: 4, maxCut: 12, fs: 48000 };
    const f = CAL.designFIR(meas.meas, { ...opt, target: 'flat', taps: 16384 }), v = await page({ preset: mk({ p: { useFir: true } }), firs: { p1: [f.fir, null] }, meas }).draw();
    const c = byColor(v, CORR), a = byColor(v, AFTER);
    ok(Math.max(...f.correction.map(Math.abs)) > 3, 'la correzione di prova non è piatta');
    ok(c && maxDiff(toDb(v, c), f.correction, 40, 15000) < 0.3, 'correzione applicata = quella chiesta al FIR, scarto ' + (c ? maxDiff(toDb(v, c), f.correction, 40, 15000).toFixed(2) : '?') + ' dB');
    ok(a && maxDiff(toDb(v, a), meas.meas.map((m, i) => 4 + m + f.correction[i]), 40, 15000) < 0.3, 'dopo la correzione = misura + FIR');
    ok(/comprende i filtri FIR/.test(v.note), 'dice che i FIR sono compresi');
    const two = await page({ preset: mk({ p: { useFir: true }, ch: { peq: PEQ } }), firs: { p1: [f.fir, null] }, meas }).draw(), pq = DSP.peqResponse(PEQ, G, 48000);
    ok(maxDiff(toDb(two, byColor(two, CORR)), f.correction.map((x, i) => Math.max(-24, x + pq[i])), 40, 15000) < 0.35, 'FIR e filtri parametrici si sommano');
    const hr = await page({ preset: mk({ p: { useFir: true, calib: { fs: 96000 } } }), firs: { p1: [Float32Array.of(0.5, 0.5), null] } }).draw();
    ok(maxDiff(toDb(hr, byColor(hr, CORR)), G.map(x => 20 * Math.log10(Math.cos(Math.PI * x / 96000)))) < 0.01, 'FIR calcolato a 96 kHz: usa la sua frequenza, non quella della scheda');
  }
  {
    const h = Float32Array.of(0.5), flat = v => byColor(v, CORR) && Math.max(...toDb(v, byColor(v, CORR)).map(Math.abs)) < 0.01;
    const off = await page({ preset: mk({ p: { useFir: true } }), firs: { p1: [h, h] }, firOff: true }).draw();
    ok(flat(off) && /FIR sono spenti/.test(off.note) && !/comprende/.test(off.note), 'FIR spenti dal pulsante: fuori dal conto, e lo dice');
    const no = await page({ preset: mk({ p: { useFir: true } }) }).draw();
    ok(flat(no) && /non si trovano/.test(no.note), 'file dei FIR mancante: lo dice invece di mostrare una correzione piatta come vera');
    const peq = await page({ preset: mk({ ch: { peq: PEQ } }), firs: { p1: [h, h] } }).draw();
    ok(maxDiff(toDb(peq, byColor(peq, CORR)), DSP.peqResponse(PEQ, G, 48000)) < 0.01 && !/FIR/.test(peq.note), 'slot senza FIR: tutto come prima');
    const lone = await page({ preset: mk({ p: { useFir: true } }), firs: { p1: [null, h] } }).draw();
    ok(flat(lone) && !/comprende/.test(lone.note), 'canale senza il suo FIR: non dice che è compreso');
  }
  {
    // due disegni ravvicinati, il primo aspetta il file: vince sempre l'ultimo
    let go; const wait = new Promise(r => go = r), slow = mk({ p: { useFir: true } });
    const pg = page({ preset: slow, loadFir: () => wait }), first = pg.draw(); slow.useFir = false; slow.ch[0].peq = PEQ; await pg.draw(); go([Float32Array.of(0.1), null]); await first; const v = pg.view();
    ok(v.curves.length === 1 && maxDiff(toDb(v, v.curves[v.curves.length - 1]), DSP.peqResponse(PEQ, G, 48000)) < 0.01, 'un file FIR arrivato tardi non copre il disegno nuovo');
  }

  console.log('5) Testi e traduzioni');
  {
    const U = app('dspui.js'), X = app('i18n-extra.js');
    ok(!/Tratteggiata chiara/.test(U + X), 'via la vecchia riga che elencava sempre quattro linee');
    const T = vm.runInNewContext(U.match(/const DSN=(\{[\s\S]*?\n\});/) ? '(' + U.match(/const DSN=(\{[\s\S]*?\n\});/)[1] + ')' : '({})');
    ok(Object.keys(T).length >= 5, 'testi della nota raccolti in un posto solo');
    for (const s of [...Object.values(T), 'Curva misurata (prima)', 'Obiettivo', 'Dopo la correzione', 'Correzione applicata']) { const k = (app('i18n.js') + app('i18n-de.js') + X).split(JSON.stringify(s) + ':').length - 1 + 2 * (app('i18n-strada.js').split('[' + JSON.stringify(s) + ', "').length - 1); ok(k >= 2, `tradotto in inglese e tedesco: «${s.slice(0, 50)}» (${k})`); }
    ok(/case'fir-tog':[^\n]*__dspGraph/.test(app('app.js')), 'il pulsante FIR acceso/spento ridisegna il grafico');
  }
  console.log(`\n${n - fail}/${n} controlli superati`); process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
