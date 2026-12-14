/* RoomCurve - centratura del microfono con un solo microfono (tempo di arrivo sinistra/destra).
   Metodo dallo strumento "Mic Centering 1.1" (licenza MIT, vedi THIRD-PARTY.txt): impulsi brevi in ordine
   S-D-D-S, correlazione con l'impulso, primo arrivo valido, media delle due coppie simmetriche per annullare
   la deriva lineare dell'orologio. L'impulso qui è generato dal programma (chirp breve), non copiato. */
(function (root) {
  const SIDES = [0, 1, 1, 0];

  function make(fs) {
    const GAP = Math.round(0.3 * fs), LEAD = Math.round(0.05 * fs), GROUP = 4 * GAP;
    // impulso: chirp logaritmico 300 Hz - 12 kHz in 12 ms, bordi addolciti, picco 1
    const n = Math.round(0.012 * fs), f0 = 300, f1 = Math.min(12000, fs * 0.42), T = n / fs, K = Math.log(f1 / f0), fade = Math.round(0.0015 * fs);
    const pulse = new Float32Array(n); let pk = 0;
    for (let i = 0; i < n; i++) {
      const t = i / fs; let v = Math.sin(2 * Math.PI * f0 * T / K * (Math.exp(t / T * K) - 1));
      if (i < fade) v *= 0.5 - 0.5 * Math.cos(Math.PI * i / fade); else if (i >= n - fade) v *= 0.5 - 0.5 * Math.cos(Math.PI * (n - 1 - i) / fade);
      pulse[i] = v; pk = Math.max(pk, Math.abs(v));
    }
    for (let i = 0; i < n; i++) pulse[i] /= pk;
    const tpl = Float64Array.from(pulse); let m = 0; for (const v of tpl) m += v; m /= n; let E = 0; for (let i = 0; i < n; i++) { tpl[i] -= m; E += tpl[i] * tpl[i]; }
    return { fs, GAP, LEAD, GROUP, pulse, tpl, E };
  }

  // una traccia per lato (0 = sinistra, 1 = destra): il gruppo di 4 impulsi S-D-D-S
  function track(P, side) {
    const b = new Float32Array(P.GROUP);
    SIDES.forEach((s, i) => { if (s === side) b.set(P.pulse, i * P.GAP + P.LEAD); });
    return b;
  }

  // primo arrivo che somiglia all'impulso, in campioni rispetto all'istante previsto (get(i) = campione assoluto i)
  function arrival(P, get, ev) {
    const fs = P.fs, lo = ev - Math.round(0.025 * fs), hi = ev + Math.round(0.26 * fs), n = P.tpl.length, len = hi - lo + n - 1;
    const a = new Float64Array(len); let mx = 0;
    for (let i = 0; i < len; i++) { const v = get(lo + i); if (!Number.isFinite(v)) return null; a[i] = v; mx = Math.max(mx, Math.abs(v)); }
    if (mx >= 0.995) return { err: 'clip' };
    const L = hi - lo, s = new Float64Array(L), T = P.tpl; let peak = 0;
    for (let j = 0; j < L; j++) { let acc = 0; for (let i = 0; i < n; i++) acc += a[j + i] * T[i]; s[j] = Math.abs(acc); if (s[j] > peak) peak = s[j]; }
    if (peak < 1e-7) return null;
    const srt = Float64Array.from(s).sort(), noise = Math.max(1e-8, srt[L >> 1] / 0.67449), snr = 20 * Math.log10(peak / noise);
    if (snr < 16) return null;
    const thr = Math.max(0.46 * peak, 6 * noise), pk = [];
    for (let j = 1; j < L - 1; j++) if (s[j] > s[j - 1] && s[j] >= s[j + 1] && s[j] >= thr) pk.push(j);
    if (!pk.length) return null;
    const lim = pk[0] + Math.round(0.00058 * fs); let p = pk[0];
    for (const j of pk) if (j <= lim && s[j] > s[p]) p = j;
    let sm = 0, se = 0; for (let i = 0; i < n; i++) sm += a[p + i]; sm /= n; for (let i = 0; i < n; i++) { const v = a[p + i] - sm; se += v * v; }
    const coh = s[p] / Math.sqrt(P.E * se + 1e-16);
    if (coh < 0.2 || p < 2 || p >= L - 2) return null;
    const y0 = s[p - 1], y1 = s[p], y2 = s[p + 1], cv = y0 - 2 * y1 + y2;
    const fr = Math.abs(cv) > 1e-12 ? Math.max(-0.5, Math.min(0.5, 0.5 * (y0 - y2) / cv)) : 0;
    return { d: lo + p + fr - ev, snr };
  }

  // gruppo che parte al campione assoluto g0: ritardo destra meno sinistra in campioni (positivo = la destra arriva dopo)
  function analyze(P, get, g0) {
    const hit = SIDES.map((_, i) => arrival(P, get, g0 + i * P.GAP + P.LEAD));
    if (hit.some(h => h && h.err === 'clip')) return { d: null, why: 'clip' };
    if (!hit.every(h => h && h.d != null)) return { d: null, why: 'weak' };
    const a = hit[1].d - hit[0].d, b = hit[2].d - hit[3].d;
    if (Math.abs(a - b) > P.fs * 0.00035) return { d: null, why: 'unstable' };
    return { d: (a + b) / 2, snr: Math.min(...hit.map(h => h.snr)), lat: hit[0].d };
  }

  const api = { make, track, arrival, analyze, SIDES, C: 343 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.RCMicCenter = api;
})(typeof window !== 'undefined' ? window : globalThis);
