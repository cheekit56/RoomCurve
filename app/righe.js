/* RoomCurve - misura sperimentale con rumore rosa a righe alterne: tutte le casse suonano insieme, ognuna sulle sue righe di frequenza.
   L'idea (rumore rosa periodico, righe di frequenza alterne tra sinistra e destra, correzione della differenza tra i due orologi confrontando
   due periodi) è di Mauro Ottonello, dal suo programma StanzaEQ 2.3, usata con il suo consenso. Qui è riscritta e allargata fino a 8 casse:
   con periodi più lunghi basta una serie sola, senza scambiare le righe, e la risposta di ogni cassa resta intera (almeno 340 ms).
   Interleaved pink noise measurement. Original idea: Mauro Ottonello, StanzaEQ 2.3, used with his permission. */
(function (root, make) { const m = make(root.CinemaCal || (typeof require === 'function' ? require('./calmath.js') : null)); if (typeof module === 'object' && module.exports) module.exports = m; else root.RCRighe = m; })(typeof window !== 'undefined' ? window : globalThis, function (CAL) {
  'use strict';
  const fft = CAL.fft, F1 = 18, F2 = 21000, RMS = 0.25, SETTLE = 1, USE = 2;   // un periodo di assestamento, due che si usano
  const period = n => n <= 2 ? 65536 : n <= 6 ? 131072 : 262144;
  // segnale di ogni cassa: righe k con k mod n = posto della cassa, ampiezza rosa, picchi abbassati
  function make(fs, n) {
    const P = period(n), lo = Math.max(2, Math.ceil(F1 * P / fs)), hi = Math.min(P / 2 - 1, Math.floor(Math.min(F2, fs * 0.46) * P / fs)); let seed = 1234;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, sig = [], sr = [], si = [];
    for (let c = 0; c < n; c++) {
      const re = new Float64Array(P), im = new Float64Array(P), ph = new Float64Array(P / 2); for (let k = lo; k <= hi; k++) if (k % n === c) ph[k] = 2 * Math.PI * rnd();
      const spec = g => { re.fill(0); im.fill(0); for (let k = lo; k <= hi; k++) if (k % n === c) { const a = g / Math.sqrt(k), x = a * Math.cos(ph[k]), y = a * Math.sin(ph[k]); re[k] = x; im[k] = y; re[P - k] = x; im[P - k] = -y; } };
      let rms = 1; for (let it = 0; it < 5; it++) {
        spec(1); fft(re, im, true); let s = 0; for (const v of re) s += v * v; rms = Math.sqrt(s / P); if (it === 4) break;
        const L = 2.5 * rms; for (let i = 0; i < P; i++) { re[i] = Math.max(-L, Math.min(L, re[i])); im[i] = 0; } fft(re, im); for (let k = lo; k <= hi; k++) if (k % n === c) ph[k] = Math.atan2(im[k], re[k]);
      }
      const g = RMS / rms, x = Float32Array.from(re, v => v * g); spec(g); sig.push(x); sr.push(re.slice(0, P / 2 + 1)); si.push(im.slice(0, P / 2 + 1));
    }
    return { fs, n, P, lo, hi, sig, sr, si, secs: (SETTLE + USE) * P / fs };
  }
  // da suonare: i periodi uno dopo l'altro, con inizio e fine morbidi. Un pezzo in più in coda copre il ritardo delle schede
  function render(S, c, tail = 0.5) {
    const n = (SETTLE + USE) * S.P + Math.round(tail * S.fs), y = new Float32Array(n), x = S.sig[c]; for (let i = 0; i < n; i++) y[i] = x[i % S.P];
    const r = Math.round(S.fs * 0.05); for (let i = 0; i < r; i++) { const w = i / r; y[i] *= w; y[n - 1 - i] *= w; } return y;
  }
  const H = 24;   // interpolatore a sinc: pos in campioni, anche con la virgola
  function resample(x, start, step, n) {
    const y = new Float64Array(n), PH = 256; if (!resample.t) { const t = resample.t = new Float64Array((PH + 1) * 2 * H); for (let p = 0; p <= PH; p++) for (let j = 0; j < 2 * H; j++) { const d = p / PH + H - 1 - j, s = Math.abs(d) < 1e-12 ? 1 : Math.sin(Math.PI * d) / (Math.PI * d), w = 0.42 + 0.5 * Math.cos(Math.PI * d / H) + 0.08 * Math.cos(2 * Math.PI * d / H); t[p * 2 * H + j] = s * w; } }
    const t = resample.t; for (let i = 0; i < n; i++) { const q = start + i * step, i0 = Math.floor(q), f = (q - i0) * PH, p = Math.min(PH - 1, f | 0), u = f - p, a = p * 2 * H, b = a + 2 * H; let s = 0; for (let j = 0; j < 2 * H; j++) { const k = i0 - H + 1 + j; if (k >= 0 && k < x.length) s += x[k] * (t[a + j] * (1 - u) + t[b + j] * u); } y[i] = s; }
    return y;
  }
  const spec = (x, a, P) => { const re = Float64Array.from({ length: P }, (_, i) => x[a + i] || 0), im = new Float64Array(P); fft(re, im); return { re, im }; };
  // di quanti campioni il secondo periodo è in ritardo sul primo: 0 se i due orologi sono uguali
  function lag(A, B, S) {
    const { P, lo, hi } = S, pr = new Float64Array(P), pi = new Float64Array(P); for (let k = lo; k <= hi; k++) { const r = B.re[k] * A.re[k] + B.im[k] * A.im[k], m = B.im[k] * A.re[k] - B.re[k] * A.im[k]; pr[k] = r; pi[k] = m; pr[P - k] = r; pi[P - k] = -m; }
    const cr = Float64Array.from(pr), ci = Float64Array.from(pi); fft(cr, ci, true); let d = 0; for (let q = -400; q <= 400; q++) if (cr[(q + P) % P] > cr[(d + P) % P]) d = q;
    for (let it = 0; it < 3; it++) { let nu = 0, de = 0; for (let k = lo; k <= hi; k++) { const a = 2 * Math.PI * k * d / P, c = Math.cos(a), s = Math.sin(a), w = Math.hypot(pr[k], pi[k]), e = Math.atan2(pr[k] * s + pi[k] * c, pr[k] * c - pi[k] * s); if (Math.abs(e) > 1.5) continue; nu += w * k * e; de += w * k * k; } if (!(de > 0)) break; d -= nu / de * P / (2 * Math.PI); }
    return d;
  }
  /* rec: registrazione; sf: campione in cui è partito il suono. Per ogni cassa: risposta all'impulso (ir), da quanti campioni dopo la partenza
     comincia (off), rapporto segnale/rumore. In più: differenza tra gli orologi (ppm) e se la misura è stabile */
  function analyze(rec, sf, S) {
    const { fs, n, P, lo, hi } = S, need = sf + (SETTLE + USE) * P; if (need > rec.length + P * 0.02) return { bad: 'corta' };
    // quanto ci mette il suono ad arrivare: il primo pezzo, prima c'è silenzio, si confronta con quello mandato
    const W = Math.min(32768, P / 2), Q = 131072, a = new Float64Array(Q), b = new Float64Array(Q), c = new Float64Array(Q), d = new Float64Array(Q); for (let i = 0; i < Q / 2; i++) a[i] = rec[sf + i] || 0; for (let k = 0; k < n; k++) for (let i = 0; i < W; i++) c[i] += S.sig[k][i];
    fft(a, b); fft(c, d); for (let i = 0; i < Q; i++) { const w = i < Q / 2 ? i : Q - i, g = w * fs / Q < 100 ? 0 : w; const r = (a[i] * c[i] + b[i] * d[i]) * g, m = (b[i] * c[i] - a[i] * d[i]) * g; a[i] = r; b[i] = m; } fft(a, b, true);
    // il segnale di ogni cassa si somiglia ogni P/n campioni: l'arrivo vero è il primo, quindi si cerca solo lì
    let top = 0, L0 = 0; for (let i = 0; i < Math.min(Q / 2 - W, Math.floor(P / n)); i++) { const v = Math.hypot(a[i], 0); if (v > top) { top = v; L0 = i; } }
    // orologi diversi: si riporta la registrazione alla velocità giusta
    let step = 1, y = null, last = 0; for (let it = 0; it < 4; it++) { y = resample(rec, sf + SETTLE * P * step, step, USE * P); last = lag(spec(y, 0, P), spec(y, P, P), S); if (Math.abs(last) < 0.001) break; step *= 1 + last / P; if (Math.abs(step - 1) > 0.002) return { bad: 'orologio', ppm: Math.round((step - 1) * 1e6) }; }
    const A = spec(y, 0, P), B = spec(y, P, P), len = Math.floor(P / n), s0 = Math.max(0, L0 - Math.round(fs * 0.1)), out = [];
    let sg = 0, no = 0;
    for (let k = 0; k < n; k++) {
      const R = [new Float64Array(P), new Float64Array(P)], N2 = [new Float64Array(P), new Float64Array(P)];
      for (let q = lo; q <= hi; q++) { if (q % n !== k) continue; const xr = S.sr[k][q], xi = S.si[k][q], p = xr * xr + xi * xi, f = q * fs / P, w = n * Math.min(1, Math.max(0, Math.log2(f / F1) * 6), Math.max(0, Math.log2(hi * fs / P / f) * 24));
        for (const [T, r, m] of [[R, (A.re[q] + B.re[q]) / 2, (A.im[q] + B.im[q]) / 2], [N2, (A.re[q] - B.re[q]) / 2, (A.im[q] - B.im[q]) / 2]]) { const hr = (r * xr + m * xi) / p * w, hi2 = (m * xr - r * xi) / p * w; T[0][q] = hr; T[1][q] = hi2; T[0][P - q] = hr; T[1][P - q] = -hi2; } }
      fft(R[0], R[1], true); fft(N2[0], N2[1], true); const ir = new Float32Array(len); let pk = 0, e = 0; for (let i = 0; i < len; i++) { ir[i] = R[0][(s0 + i) % P]; pk = Math.max(pk, Math.abs(ir[i])); e += N2[0][(s0 + i) % P] ** 2; }
      const fo = Math.round(len * 0.08); for (let i = 0; i < fo; i++) ir[len - 1 - i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / fo);
      out.push({ ir, off: s0, snr: 20 * Math.log10(pk / Math.sqrt(e / len + 1e-30)) }); sg += pk; no += Math.sqrt(e / len);
    }
    return { ch: out, ppm: Math.round((step - 1) * 1e7) / 10, left: last };
  }
  return { make, render, analyze, secs: n => (SETTLE + USE) * period(n), period, SETTLE, USE };
});
