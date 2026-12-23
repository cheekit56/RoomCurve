'use strict';
/* Ritardi veri con WASAPI esclusivo e ASIO. Le misure passano dal motore, che segue due orologi (scheda virtuale e scheda vera): il regolatore
   dell'ascolto cambia la velocità di 600-700 ppm nei primi secondi. Qui una misura intera (sweep L, R, ..., riferimento di tempo) di due casse
   alla STESSA distanza passa da quel regolatore e poi dal calcolo vero dei ritardi (trefFix e repCheck di calui.js).
   I numeri senza orologio fisso sono quelli visti nelle misure di Mauro Ottonello del 23-12-2026 (circa 3 ms, 630-660 ppm). */
const fs = require('fs'), path = require('path'), rd = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), CU = rd('app/calui.js'), EN = rd('engine/Engine.cs'), AP = rd('app/app.js'), DS = require('../app/dsp.js');
let bad = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? '  ok  ' : '  NO  ') + m); if (!c) bad++; };
const fn = k => { const i = CU.indexOf('function ' + k + '('); let d = 0; for (let j = CU.indexOf('{', CU.indexOf(')', i)); ; j++) { if (CU[j] === '{') d++; if (CU[j] === '}' && !--d) return CU.slice(i, j + 1); } };
const num = (k, t = CU) => +new RegExp(k + '\\s*=\\s*([\\d.e-]+)').exec(t)[1], K = ['TREF_MIN', 'TREF_PPM', 'REP_TOL', 'REP_TOL_SUB'];
const { trefFix, repCheck } = new Function(K.map(k => 'const ' + k + '=' + num(k) + ';').join('') + fn('trefFix') + fn('repCheck') + 'return{trefFix,repCheck}')();
// stesse costanti del motore, lette dal sorgente: se cambiano là, cambiano anche qui
const reg = EN.slice(EN.indexOf('public sealed class ClockReg'), EN.indexOf('public static bool SelfTest', EN.indexOf('public sealed class ClockReg')));
const KF = +/errF \+= ([\d.]+) \* \(err - errF\)/.exec(reg)[1], [, K1, K2] = /outRate \* 4 \? ([\de-]+) : ([\de-]+)/.exec(reg).map(Number), KP = +/errF \* ([\de-]+) \+ integ/.exec(reg)[1];
const hold = /if \(hold && avail > target \* 0\.25 && avail < target \* 3\) return Adj = 0;/.test(reg);
function slip({ fixed, ppm = 0, buf = 512, secs = 100, stall = 0, seed = 1 }) {   // quanto il tempo è scivolato a ogni istante, in secondi
  const T = 2880, B = 512, fI = 48000 * (1 + ppm * 1e-6), q = []; let s = seed, got = 0, rp = 63, on = false, integ = 0, e = 0, nb = 0, a = 0, d = 0, nx = 0; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let t = 0; t < secs; t += buf / 48000) { while (nx * 480 / fI + 0.004 * rnd() <= t) { got += 480; nx++; }
    if (stall && t > 3 && t < 3 + stall) continue;
    for (let i = 0; i < buf / B; i++) { const av = got - (rp | 0); if (!on) { if (av < T) continue; on = true; }
      if (fixed && av > T * 0.25 && av < T * 3) a = 0; else { const er = (av - T) / T; e += KF * (er - e); nb++; integ = Math.max(-.002, Math.min(.002, integ + e * (nb * B < 192000 ? K1 : K2))); a = Math.max(-.003, Math.min(.003, e * KP + integ)); }
      rp += (1 + a) * B; d -= a * B / 48000; }   // orologi: la parte vera (ppm) si aggiunge sotto
    q.push([t, d + t * ppm * 1e-6]); }
  return t => (q.find(x => x[0] >= t) || q[q.length - 1])[1];
}
function lr(o, p1) { const D = slip(o), at = t => D(t + 2.6), R = p1 ? 3 : 1, S = Array.from({ length: R }, (_, k) => [1 + k * 9.2, 5.6 + k * 9.2]), tR = 1 + R * 9.2, tr = trefFix(S[0], at(1), at(tR), tR), f = t => tr.ok ? tr.fix(t) : 0;
  if (!p1) return { d: (at(5.6) - f(5.6) - at(1) + f(1)) * 1000, ok: tr.ok, ppm: tr.ppm }; const r = repCheck(S.map(x => ({ 0: at(x[0]) - f(x[0]), 1: at(x[1]) - f(x[1]) })), [0, 1]); return { d: (r.arr[1] - r.arr[0]) * 1000, ok: tr.ok && r.ok, ppm: tr.ppm }; }
console.log('Ritardo L/R trovato con due casse alla stessa distanza (deve essere 0)');
ok(hold && /SetHold\(Config != null && Config\.Measuring\)/.test(EN) && /ClockReg\.SelfTest/.test(rd('engine/Program.cs')), 'motore: durante la misura la velocità è fissa');
{ const a = lr({}, false), b = lr({}, true); ok(Math.abs(a.d) > 2 && !a.ok && !b.ok, `senza orologio fisso il ritardo era falso: ${a.d.toFixed(2)} ms ai punti (${a.ppm} ppm), ${b.d.toFixed(2)} ms al punto 1`); }
for (const ppm of [0, 50, 100, -100, 250, -250]) for (const buf of [512, 2048]) { const a = lr({ fixed: true, ppm, buf }, true), b = lr({ fixed: true, ppm, buf }, false); ok(Math.abs(a.d) < 0.03 && Math.abs(b.d) < 0.03 && a.ok && b.ok, `orologi diversi di ${ppm} ppm, buffer ${buf}: ${a.d.toFixed(3)} ms al punto 1, ${b.d.toFixed(3)} agli altri`); }
{ const c = o => DS.engineConfig(DS.defPreset(), { layout: '2.0', fs: 48000, ...o }); ok(c({ measuring: true }).Measuring === true && !('Measuring' in c({})), 'la configurazione dice al motore quando si misura, e in ascolto resta identica a prima'); }
ok(/measuring:\(E\.measuring&&viaVirt\(\)\)\|\|!!E\.verPure/.test(AP) && (CU.match(/await openMics\(\);await clockHold\(\);/g) || []).length === 2 && /if\(A\.viaVirt\(\)\)\{await A\.applyDSP\(\);await sleep\(700\)\}/.test(fn('clockHold')), 'misura, controllo dei collegamenti, verifica e misura da vicino aspettano il motore');
console.log('Avviso «Ritardi non sicuri»');
{ const mk = (M, arr = 'chair') => new Function('M', 'ARR', 'C', fn('timeBad') + 'return timeBad()')(M, { chair: { pts: [[0, 0, 0], [-.3, 0, 0], [.3, 0, 0], [0, -.3, 0]] } }, () => ({ arr })), P = (d, x = {}) => ({ ch: { 0: { arr: .1, fp: 'v2|a|b|' + (x.mode || 'shared') + '||m' }, 1: { arr: .1 + d / 1000 } }, ...x });
  ok(mk({ arr: 'chair', positions: [P(-5.02), P(7.9), P(-2.9), P(-3.04)] }) === 'points', 'le misure di Mauro del 23-12: l\'avviso compare');
  ok(mk({ arr: 'chair', positions: [P(.4), P(-.9), P(1.6), P(.4)] }) === '', 'misure normali: nessun avviso'); ok(mk({ arr: 'chair', positions: [P(0, { tref: { ok: false } })] }) === 'jump', 'tempo saltato al punto 1: avviso');
  ok(mk({ arr: 'chair', positions: [P(0, { mode: 'asio' })] }) === 'old' && mk({ arr: 'chair', positions: [P(0, { mode: 'exclusive' })] }) === 'old', 'misure ASIO o esclusive di prima, senza controllo: avviso'); ok(mk({ arr: 'chair', positions: [P(0, { mode: 'asio', clk: 1, tref: { ok: true }, rep: { ok: true } })] }) === '' && mk({ arr: 'chair', src: 'REW', positions: [P(9)] }) === '', 'misure nuove in ASIO e misure di REW: nessun avviso');
  // rimisurato solo il punto 1: gli altri, vecchi, contano ancora nella fase corretta e nell'allineamento del sub
  const nuovo = { mode: 'asio', clk: 1, tref: { ok: true }, rep: { ok: true } };
  ok(mk({ arr: 'chair', positions: [P(0, nuovo), P(3, { mode: 'asio' }), P(3, { mode: 'asio' })] }) === 'old', 'punto 1 rimisurato e gli altri vecchi in ASIO: l\'avviso resta');
  ok(mk({ arr: 'chair', positions: [P(0, nuovo), P(.2, nuovo), null] }) === '' && mk({ arr: 'chair', positions: [P(0, nuovo), P(.2, { mode: 'asio', tref: { ok: true } })] }) === '', 'tutti i punti rimisurati, o vecchi ma con il tempo controllato: nessun avviso'); }
console.log(`\n${n - bad}/${n} controlli superati`); process.exit(bad ? 1 : 0);
