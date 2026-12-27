/* RoomCurve - «Correzione della cassa»: filtro FIR a fase minima di una singola cassa, da una misura fatta da vicino (circa 1 m).
   Usa solo il suono che arriva prima del primo rimbalzo (di solito il pavimento). Con una finestra lunga T la misura vale sopra 2/T:
   sotto, il filtro non tocca niente (0 dB). È separato dal FIR della stanza e viene dopo tutto il resto della catena.
   Speaker correction: minimum-phase FIR from a close measurement gated at the first reflection; untouched below 2/T. */
(function (root) {
  const CAL = typeof module !== 'undefined' && module.exports ? require('./calmath.js') : root.CinemaCal;
  const { fft, pow2, GRID } = CAL;
  // «scelta nostra» = non viene da un libro
  const C = {
    SOUND: 343,          // m/s a circa 20 °C
    VALID: 2,            // la finestra di T secondi vale da 2/T (1/T è la risoluzione, il doppio è la soglia prudente)
    PRE_S: 0.001,        // parte tenuta prima del picco, in salita (scelta nostra)
    TAIL: 0.25,          // ultimo quarto della finestra in discesa, per non troncare di netto (scelta nostra)
    SMOOTH_OCT: 1 / 6,   // lisciatura prima di correggere: segue i difetti larghi, non i buchi stretti (scelta nostra)
    FADE_OCT: 0.5,       // passaggio graduale tra «non tocco» e «correggo» (scelta nostra)
    MAX_CUT: 15,         // taglio massimo in dB (scelta nostra)
    MAX_BOOST: 3,        // aumento massimo proposto in dB (scelta nostra)
    UPPER: 16000,        // sopra, la posizione del microfono conta troppo (scelta nostra)
    FIR_S: 8192 / 48000, // durata del filtro: 8192 coefficienti a 48 kHz
    CEIL: 2.7,           // altezza del soffitto proposta, in m: la stessa usata in Calibrazione quando manca quella della stanza
    MIN_FFT: 32768, FLOOR: 1e-12
  };
  const lg = Math.log2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // ritardo del rimbalzo sul pavimento rispetto al suono diretto, in secondi (altezze e distanza in metri).
  // hSpk = l'altoparlante più basso che suona nella zona da correggere: il suo rimbalzo arriva prima di quello del tweeter
  function floorDelay(hSpk, hMic, dist) {
    if (!(hSpk > 0 && hMic > 0 && dist > 0)) throw new Error('Altezze e distanza devono essere positive.');
    return (Math.hypot(dist, hSpk + hMic) - Math.hypot(dist, hSpk - hMic)) / C.SOUND;
  }

  // primo rimbalzo fra pavimento e soffitto: { t: secondi, from }. Con una cassa in alto il soffitto arriva molto prima del pavimento.
  // hs = l'altoparlante più basso (il più vicino al pavimento), ht = il più alto (il più vicino al soffitto; se manca, lo stesso),
  // ceil = altezza del soffitto in metri; se manca conta solo il pavimento
  function firstBounce({ dist, hs, ht, hm, ceil }) {
    const top = ht ?? hs, t = floorDelay(hs, hm, dist); if (top < hs) throw new Error('L\'altoparlante più alto non può stare sotto quello più basso.');
    if (!(ceil > 0)) return { t, from: 'pavimento' };
    if (!(ceil > top && ceil > hm)) throw new Error('Il soffitto deve essere più alto della cassa e del microfono.');
    const c = floorDelay(ceil - top, ceil - hm, dist); return c < t ? { t: c, from: 'soffitto' } : { t, from: 'pavimento' };
  }
  // filtri da salvare: quelli già salvati, meno le casse tolte, più quelli nuovi
  function merge(saved, fresh, drop) { const r = {}; for (const [k, x] of Object.entries(saved || {})) if (!drop[k]) r[k] = x; return Object.assign(r, fresh); }

  function direct(ir, fs, delay) {
    const peak = CAL.peakIndex(ir).k, stop = peak + Math.round(delay * fs);
    if (stop > ir.length) throw new Error('La misura non arriva fino al primo rimbalzo indicato: controlla il tempo.');
    const start = Math.max(0, peak - Math.round(C.PRE_S * fs)), up = peak - start, x = Float64Array.from(ir.slice(start, stop));
    for (let i = 0; i < up; i++) x[i] *= up > 1 ? 0.5 - 0.5 * Math.cos(Math.PI * i / (up - 1)) : 1;
    fadeOut(x, Math.max(2, Math.round((stop - peak) * C.TAIL)));
    return x;
  }
  function fadeOut(x, n) { for (let i = 0; i < n; i++) x[x.length - n + i] *= 0.5 + 0.5 * Math.cos(Math.PI * i / (n - 1)); }

  // media di potenza su una banda di `oct` ottave attorno a ogni frequenza; p[k] sta a k*df, p[0] copia p[1]
  function smoothPower(p, oct) {
    const n = p.length, h = oct / 2, w = Math.pow(2, h), out = new Float64Array(n), E = new Float64Array(n + 1);
    for (let k = 1; k <= n; k++) E[k] = lg(k - 0.5);   // bordo basso della casella k, in ottave
    for (let k = 1; k < n; k++) {
      const c = lg(k), a = Math.max(1, Math.ceil(k / w - 0.5)), b = Math.min(n - 1, Math.floor(k * w + 0.5)); let s = 0, t = 0;
      for (let j = a; j <= b; j++) { const g = Math.min(E[j + 1] - c, h) - Math.max(E[j] - c, -h); if (g > 0) { s += g * p[j]; t += g; } }
      out[k] = t > 0 ? s / t : p[k];
    }
    out[0] = out[1]; return out;
  }

  // dal guadagno in dB (0..N/2) ai coefficienti a fase minima
  function minPhase(gDb, taps) {
    const H = gDb.length - 1, N = 2 * H, re = new Float64Array(N), im = new Float64Array(N), K = Math.LN10 / 20;
    for (let k = 0; k <= H; k++) { re[k] = gDb[k] * K; if (k && k < H) re[N - k] = re[k]; }
    fft(re, im, true);
    for (let i = 1; i < H; i++) { re[i] *= 2; re[N - i] = 0; }
    im.fill(0); fft(re, im);
    for (let k = 0; k < N; k++) { const m = Math.exp(re[k]), a = im[k]; re[k] = m * Math.cos(a); im[k] = m * Math.sin(a); }
    fft(re, im, true);
    const h = Float64Array.from(re.subarray(0, taps)); fadeOut(h, Math.max(2, Math.round(taps * C.TAIL))); return h;
  }

  /* ir: risposta all'impulso; o: { delay: secondi tra suono diretto e primo rimbalzo, upper, maxBoost, maxCut, cal: [[Hz, dB]…] o null }.
     Rende il filtro e le curve sulla griglia di RoomCurve: meas = la cassa prima (0 = livello medio), corr = il filtro, pred = il risultato previsto. */
  function design(ir, fs, o) {
    const { delay, cal } = o, upper = o.upper ?? C.UPPER, boost = o.maxBoost ?? C.MAX_BOOST, cut = o.maxCut ?? C.MAX_CUT;
    let any = false; for (let i = 0; i < ir.length; i++) { if (!isFinite(ir[i])) throw new Error('La misura contiene numeri non validi.'); if (ir[i]) any = true; }
    if (!any) throw new Error('La misura è vuota.');
    if (!(delay > 0)) throw new Error('Il tempo del primo rimbalzo deve essere maggiore di zero.');
    if (!(boost >= 0 && cut >= 0)) throw new Error('Aumento e taglio massimi non possono essere negativi.');
    if (upper > fs / 2) throw new Error(`Il limite alto supera i ${Math.round(fs / 2)} Hz che questa misura può contenere.`);
    const low = C.VALID / delay, taps = pow2(Math.round(C.FIR_S * fs));
    if (low * Math.pow(2, 2 * C.FADE_OCT) >= upper) throw new Error(`Con il rimbalzo dopo ${(delay * 1000).toFixed(2)} ms la misura vale solo da ${Math.round(low)} Hz: non resta niente da correggere.`);
    const mic = cal && cal.length ? cal : null;
    if (mic && (mic[0][0] > low || mic[mic.length - 1][0] < upper)) throw new Error(`Il file di calibrazione del microfono copre ${Math.round(mic[0][0])}-${Math.round(mic[mic.length - 1][0])} Hz, non tutta la zona da correggere (${Math.round(low)}-${Math.round(upper)} Hz).`);

    const x = direct(ir, fs, delay), N = pow2(Math.max(C.MIN_FFT, 2 * taps, 2 * x.length)), H = N / 2, df = fs / N;
    const re = new Float64Array(N), im = new Float64Array(N); re.set(x); fft(re, im);
    const p = new Float64Array(H + 1);
    for (let k = 0; k <= H; k++) p[k] = (re[k] * re[k] + im[k] * im[k]) * (mic ? Math.pow(10, -CAL.interpLog(mic, k * df) / 10) : 1);
    const s = smoothPower(p, C.SMOOTH_OCT); let top = 0; for (const v of s) top = Math.max(top, v);
    const lev = s.map(v => 10 * Math.log10(Math.max(v, top * C.FLOOR))), wt = new Float64Array(H + 1); let sum = 0, tot = 0;
    for (let k = 1; k <= H; k++) {
      const f = k * df, up = clamp(lg(f / low) / C.FADE_OCT, 0, 1), dn = clamp(lg(upper / f) / C.FADE_OCT, 0, 1);
      wt[k] = 0.25 * (1 - Math.cos(Math.PI * up)) * (1 - Math.cos(Math.PI * dn));
      sum += lev[k] * wt[k] / f; tot += wt[k] / f;   // 1/f: ogni ottava pesa uguale
    }
    const mean = sum / tot, want = lev.map((v, k) => wt[k] ? wt[k] * clamp(mean - v, -cut, boost) : 0);
    const fir = Float32Array.from(minPhase(want, taps));

    re.fill(0); im.fill(0); re.set(fir); fft(re, im);
    const got = new Float64Array(H + 1); let maxErr = 0, peakDb = 0;
    for (let k = 0; k <= H; k++) { got[k] = 10 * Math.log10(re[k] * re[k] + im[k] * im[k] + 1e-24); maxErr = Math.max(maxErr, Math.abs(got[k] - want[k])); peakDb = Math.max(peakDb, got[k]); }
    const at = v => GRID.map(f => { const q = Math.min(H - 1e-9, f / df), i = Math.floor(q); return v[i] + (v[i + 1] - v[i]) * (q - i); });
    const meas = at(lev).map(v => v - mean), corr = at(got);
    return { fir, fs, range: [low, upper], cal: !!mic, meas, corr, pred: meas.map((v, i) => v + corr[i]), maxErr, peakDb };
  }

  // livello nel tempo dopo il suono diretto (0 dB), per vedere dove arriva il primo rimbalzo; t in ms
  function envelope(ir, fs, ms, preMs = 1, stepMs = 0.05) {
    const { k, m } = CAL.peakIndex(ir), out = []; if (!(m > 0)) return out;
    for (let t = -preMs; t <= ms + 1e-9; t += stepMs) {
      const a = k + Math.round((t - stepMs / 2) * fs / 1000), b = Math.max(a + 1, k + Math.round((t + stepMs / 2) * fs / 1000)); let v = 0;
      for (let i = Math.max(0, a); i < b && i < ir.length; i++) v = Math.max(v, Math.abs(ir[i]));
      out.push({ t, db: Math.max(-80, 20 * Math.log10(v / m + 1e-12)) });
    }
    return out;
  }

  /* ---------- acceso/spento e slot ----------
     spk = { on, id, … } nelle impostazioni; ogni misura della stanza e ogni banco ricordano con quale filtro (id) sono stati fatti, '' = senza */
  const keyOf = spk => spk && spk.on && spk.id ? spk.id : '';
  function measKey(M) {
    const k = [...new Set(((M && M.positions) || []).filter(Boolean).map(p => p.spk || ''))];
    return k.length ? (k.length > 1 ? 'misto' : k[0]) : null;
  }
  // null = tutto come alla misura; 'acceso' = misurato senza, ora acceso; 'spento' = il contrario; 'altro' = misurato con un filtro diverso
  function mismatch(p, spk) {
    if (!p || !p.calib || p.geo) return null;
    const was = p.spk || '', now = keyOf(spk); if (was === now) return null;
    return was === '' ? 'acceso' : spk && was === spk.id ? 'spento' : 'altro';
  }
  // di quanto abbassare il volume di tutte le casse perché l'aumento del filtro non saturi, a passi di 0,1 dB
  const headroom = r => Math.ceil(Math.max(0, ...Object.values(r).map(x => +x.peakDb || 0)) * 10 - 1e-6) / 10;
  // filtri e curve in un solo file di testo; b64/unb64: Float32Array <-> base64
  function pack(id, r, b64) {
    const r2 = a => a.map(v => Math.round(v * 100) / 100), ch = {};
    for (const [k, x] of Object.entries(r)) ch[k] = { fs: x.fs, range: x.range, cal: !!x.cal, peakDb: x.peakDb, meas: r2(x.meas), corr: r2(x.corr), b64: b64(x.fir) };
    return JSON.stringify({ v: 1, id, ch });
  }
  function unpack(text, id, unb64) {
    let o; try { o = JSON.parse(text); } catch (e) { return null; }
    if (!o || o.id !== id || !o.ch || !Object.keys(o.ch).length) return null;
    const r = {};
    for (const [k, x] of Object.entries(o.ch)) {
      if (!x.b64 || !(x.fs > 0)) return null;
      const { b64, ...rest } = x; r[k] = { ...rest, fir: unb64(b64), pred: x.meas.map((v, i) => v + x.corr[i]) };
    }
    return r;
  }

  const api = { C, GRID, floorDelay, firstBounce, merge, design, envelope, keyOf, measKey, mismatch, headroom, pack, unpack };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RCSpeakerFir = api;
})(typeof window !== 'undefined' ? window : globalThis);
