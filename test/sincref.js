// Copia in JavaScript del ricampionatore del motore di Windows (engine/Dsp.cs, SincResampler): serve alle prove.
// Sinc finestrata (Kaiser), 2H coefficienti, tabella di Phases posizioni con interpolazione lineare tra due posizioni vicine.
'use strict';
const H = 64, PH = 512, BETA = 9.0, KEEP = 0.95;
function I0(x) { let s = 1, t = 1; for (let k = 1; k < 40; k++) { t *= (x / 2 / k) * (x / 2 / k); s += t; } return s; }
function make(ratio) {   // ratio = frequenza d'ingresso / frequenza d'uscita
  const fc = 0.5 * Math.min(1, 1 / ratio) * KEEP, W = 2 * H, tab = new Float64Array((PH + 1) * W), ib = I0(BETA);
  for (let p = 0; p <= PH; p++) {
    const t = p / PH; let sum = 0;
    for (let j = 0; j < W; j++) {
      const x = (j - (H - 1)) - t, s = x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x), r = x / H;
      const w = Math.abs(r) >= 1 ? 0 : I0(BETA * Math.sqrt(1 - r * r)) / ib, v = s * w;
      tab[p * W + j] = v; sum += v;
    }
    for (let j = 0; j < W; j++) tab[p * W + j] /= sum;
  }
  const K = new Float64Array(W);
  return {
    H, K, kernel(t) { const q = t * PH; let p = Math.floor(q); if (p >= PH) p = PH - 1; const f = q - p, a = p * W, b = a + W; for (let j = 0; j < W; j++) K[j] = tab[a + j] * (1 - f) + tab[b + j] * f; return K; },
    // un campione d'uscita alla posizione (frazionaria) pos dell'ingresso x
    at(x, pos) { const i0 = Math.floor(pos); this.kernel(pos - i0); const s0 = i0 - H + 1; let y = 0; for (let j = 0; j < W; j++) y += K[j] * (x[s0 + j] || 0); return y; }
  };
}
module.exports = { make, H, PH };
