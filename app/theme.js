/* RoomCurve - tema chiaro / scuro. Di serie: scuro con l'immagine di sfondo (dalla 3.16.21); chi aveva già scelto un tema tiene il suo.
   Nel tema chiaro i grafici disegnati su canvas usano gli stessi colori del tema scuro: qui si convertono
   gli sfondi, le griglie e i testi scuri nei corrispondenti chiari, senza toccare i colori delle curve. */
(function () {
  let t = 'dark';
  try { t = localStorage.getItem('rc-theme') || 'dark'; } catch (e) {}
  if (t !== 'light') t = 'dark';
  const root = document.documentElement;
  root.classList.toggle('light', t === 'light');
  root.style.colorScheme = t;
  window.RC_THEME = t;
  window.RC_setTheme = v => { try { localStorage.setItem('rc-theme', v); } catch (e) {} location.reload(); };
  // immagine di sfondo (disegno nostro, sfondo-scuro.svg e sfondo-chiaro.svg): scelta a parte, accesa di serie
  let bg = true;
  try { bg = localStorage.getItem('rc-bg') !== '0'; } catch (e) {}
  const setBg = v => { bg = !!v; window.RC_BG = bg; root.classList.toggle('withbg', bg); };
  setBg(bg);
  window.RC_setBg = v => { try { localStorage.setItem('rc-bg', v ? '1' : '0'); } catch (e) {} setBg(v); };
  // tema scuro: sfondi e griglie dei grafici nel blu-grigio delle pagine; i numeri sugli assi sono più chiari, i colori delle curve restano com'erano
  const DARK = { '#0f1216': '#101621', '#0b0d10': '#0d121b', '#121418': '#131924', '#15181d': '#172030', '#20262d': '#212c3d', '#262c34': '#253045', '#2b313b': '#2b374c', '#2e353f': '#2e3a50',
    '#8e98a5': '#b7c2d0', '#98a2ae': '#b7c2d0', '#9aa3ad': '#b7c2d0', '#a0a8b2': '#b7c2d0', '#8b95a1': '#b7c2d0' };
  const MAP = {
    // sfondi dei grafici
    '#0f1216': '#ffffff', '#0b0d10': '#ffffff', '#121418': '#f6f8fa', '#15181d': '#f2f4f7', '#20262d': '#e9edf1', '#1d2228': '#c9d1da',
    // griglie
    '#262c34': '#e6eaef', '#2b313b': '#dde2e8', '#2e353f': '#dde2e8', '#4a525d': '#b9c2cc', '#3a414b': '#c9d1da',
    // testi e assi
    '#8e98a5': '#5f6b7a', '#98a2ae': '#5f6b7a', '#9aa3ad': '#5f6b7a', '#a0a8b2': '#5f6b7a', '#8b95a1': '#5f6b7a',
    '#cfd6de': '#1f2933', '#ddd': '#1f2933', '#dddddd': '#1f2933', '#f3f4f6': '#1f2933', '#e8ecf1': '#1f2933', '#c8ccd2': '#3d4754',
    // curve chiare che sul bianco non si vedrebbero
    '#ffcf5c': '#d18f00', '#fff': '#1f2933', '#ffffff': '#1f2933',
    'rgba(243,244,246,.55)': 'rgba(31,41,51,.5)', 'rgba(232,236,241,.55)': 'rgba(31,41,51,.5)',
    'rgba(255,255,255,.08)': 'rgba(0,0,0,.07)', 'rgba(255,255,255,.25)': 'rgba(0,0,0,.2)', 'rgba(160,168,178,.55)': 'rgba(80,90,105,.5)',
    'rgba(140,160,175,.7)': 'rgba(90,105,120,.6)', 'rgba(170,185,195,.9)': 'rgba(90,105,120,.8)', 'rgba(255,207,92,.07)': 'rgba(209,143,0,.08)'
  };
  const USE = t === 'light' ? MAP : DARK;
  const norm = v => (typeof v === 'string' ? v.replace(/\s+/g, '').toLowerCase() : v);
  const conv = v => { const k = norm(v); return (typeof k === 'string' && USE[k]) || v; };
  for (const C of [window.CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D]) {
    if (!C) continue;
    for (const p of ['fillStyle', 'strokeStyle', 'shadowColor']) {
      const d = Object.getOwnPropertyDescriptor(C.prototype, p);
      if (!d || !d.set) continue;
      Object.defineProperty(C.prototype, p, { configurable: true, enumerable: d.enumerable, get: d.get, set(v) { d.set.call(this, conv(v)); } });
    }
  }
})();
