/* RoomCurve - quale canale dell'ingresso porta il microfono. Windows può consegnare un ingresso stereo anche se se ne chiede uno solo: una scheda
   con due ingressi (Scarlett e simili), oppure «Loopback» e «Missaggio stereo», che non sono microfoni ma il suono del PC.
   Barra, volume e misura leggono tutti lo stesso canale, deciso qui. Finché il canale di sempre (il primo) sente le casse non cambia niente.
   RoomCurve - which channel of the input carries the microphone; also tells a real microphone from the computer's own sound. */
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else root.RCMicCh = m; })(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const FAR = 25;    // dB tra due casse sullo stesso ingresso: in una stanza un microfono non ne vede mai tanti, un cavo o il suono del PC sì
  const LOUD = 20;   // dB: se l'altro ingresso è così più forte, nel primo c'è solo un residuo
  /* hears: per ogni canale le casse sentite; chs: tutte le casse suonate; cur: canale usato finora; lev: livello di ogni canale mentre suonano (dB), facoltativo.
     tab: livello di ogni cassa in ogni canale (dB), facoltativo: serve quando una scheda lascia passare un residuo della destra nel canale della sinistra
     (diafonia). Quel residuo «si sente», ma è debole e quasi senza bassi: prima diventava la curva della cassa destra.
     pc = destra e sinistra arrivano su canali separati, senza nessuna cassa in comune: un microfono in una stanza non può, quindi è il suono del PC. */
  function pick(hears, chs, cur, lev, tab) {
    const n = hears.length; cur = cur > 0 && cur < n ? cur : 0; if (n < 2) return { ch: 0, pc: false };
    const T = tab ? chs.filter(k => tab.every(t => t[k] != null)) : [];
    if (T.length > 1) {
      const gap = (i, a, b) => tab[i][a] - tab[i][b], ch = hears.map((_, i) => i), far = i => Math.max(...T.map(k => tab[i][k])) - Math.min(...T.map(k => tab[i][k]));
      if (ch.some(i => ch.some(j => i < j && T.some(a => T.some(b => gap(i, a, b) > FAR && gap(j, b, a) > FAR))))) return { ch: cur, pc: true };
      if (far(cur) > FAR) { const ok = ch.filter(i => far(i) < FAR - 10 && chs.every(k => hears[i].includes(k))); if (ok.length) return { ch: ok[0], pc: false }; }
    }
    const all = i => chs.every(k => hears[i].includes(k)), idx = hears.map((_, i) => i), full = idx.filter(all);
    if (full.length) {
      if (!lev) return { ch: full.includes(cur) ? cur : full[0], pc: false };
      const top = full.reduce((a, b) => lev[b] > lev[a] ? b : a);
      return { ch: full.includes(cur) && lev[top] - lev[cur] < LOUD ? cur : top, pc: false };
    }
    const act = idx.filter(i => hears[i].length);
    if (act.length > 1 && act.every((i, a) => act.every((j, b) => a >= b || !hears[i].some(k => hears[j].includes(k))))) return { ch: cur, pc: true };
    const best = idx.reduce((a, b) => hears[b].length > hears[a].length ? b : a, cur);
    return { ch: best, pc: false };
  }
  // nomi di ingressi che portano il suono del PC e non un microfono
  const pcName = l => /CABLE Output|loopback|stereo ?mix|missaggio stereo|what u hear|wave out|monitor of/i.test(l || '');
  return { pick, pcName, LOUD, FAR };
});
