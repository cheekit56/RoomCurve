/* RoomCurve - la grafica si adatta allo schermo. Tocca solo la grandezza di quello che si vede: nessun calcolo audio passa di qui.
   1) tutta la grafica si ingrandisce o si riduce con la finestra: su un 4K riempie lo schermo, su un portatile Full HD ci sta senza barre
      (mai più piccola di come si vedrebbe con Windows al 100%);
   2) nelle pagine con poco contenuto lo spazio che avanza va a grafici, disegni e comandi.
   In Opzioni > Interfaccia si può tornare alla grandezza normale. Nel browser (controllo da telefono o server) vale solo il punto 2. */
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else m.start(root); })(typeof window !== 'undefined' ? window : globalThis, function () {
  const DW = 1912, DH = 1000, MIN = .94, MAX = 4;   // misura per cui sono disegnate le pagine
  // w, h: finestra in punti prima dell'ingrandimento; dpr: ingrandimento di Windows (1 = 100%, 1,5 = 150%)
  function factor(w, h, dpr) {
    if (!(w > 0 && h > 0)) return 1;
    const lo = Math.min(1, MIN / (dpr > 0 ? dpr : 1)), f = Math.min(w / DW, h / DH);
    return Math.floor(Math.max(lo, Math.min(MAX, f)) * 200) / 200;
  }
  function start(win) {
    const X = win.cabina || {}, doc = win.document, K = 'rc-fit';
    let mode = 'auto'; try { mode = win.localStorage.getItem(K) === 'std' ? 'std' : 'auto'; } catch (e) {}
    let last = 0, mine = true;
    const can = typeof X.zoomSet === 'function';
    function zoom() {
      if (!can || !mine) return;
      const z = X.zoomGet();
      if (last && Math.abs(z - last) > .004) { mine = false; return; }   // ingrandimento scelto a mano (Ctrl + e Ctrl −): si rispetta
      const f = mode === 'std' ? 1 : factor(win.innerWidth * z, win.innerHeight * z, win.devicePixelRatio / z);
      if (Math.abs(f - z) > .004) { last = f; X.zoomSet(f); } else last = z;
    }
    win.RC_FIT = () => mode;
    win.RC_setFit = v => { mode = v === 'std' ? 'std' : 'auto'; mine = true; last = 0; try { win.localStorage.setItem(K, mode); } catch (e) {} zoom(); soon(); };

    /* spazio che avanza */
    const $ = (q, e) => (e || doc).querySelector(q), vis = e => e && e.offsetParent !== null;
    const KMAX = 1.25, KQ = 1.75, KE = 1.7, seen = {};   // KQ: le schermate con una domanda sola, che hanno poco contenuto
    // grafici e disegni che possono crescere in altezza, per pagina
    const GROW = ['.wz-fil canvas.fgraph,.wz-fil canvas#cfGraph', '#calView .filg #cfGraph', '#calView .disg #seatZ svg.seat3d', '#rtGraph', '.dspg .d-eq .fig', '.chkg .panel .bagraph', '.chkg .panel .agraph', '.chkg .panel .dgraph'];
    let busy = false, t = 0;
    const pad = () => { const m = $('main'); return Math.max(8, m ? parseFloat(win.getComputedStyle(m).paddingBottom) || 0 : 0); }, sy = () => win.scrollY || 0;
    function parts() {
      const v = $('main .view.cur'); if (!v) return null;
      const w = $('.wzbody', v), nv = doc.getElementById('avanti'), nav = nv && !nv.hidden ? nv : null, foot = () => nav ? nav.offsetHeight + 10 : pad();
      if (w && vis(w)) return { v, box: w, kids: [...w.children], limit: () => win.innerHeight - foot(), key: 's:' + w.className };
      const c = v.id === 'v-calibrazione' ? $('#calView', v) : v;
      const h1 = $('.wzhead h1', c);
      return { v, box: c, nav: null, kids: [...c.children], limit: () => win.innerHeight - foot(), key: 'e:' + v.id + ':' + (h1 ? h1.textContent : '') };
    }
    const bottom = p => Math.max(0, ...p.kids.filter(vis).map(e => e.getBoundingClientRect().bottom + sy()));
    const wide = p => doc.documentElement.scrollWidth > win.innerWidth + 1 || p.kids.some(e => vis(e) && (e.scrollWidth > e.clientWidth + 3 && win.getComputedStyle(e).overflowX !== 'visible' || e.getBoundingClientRect().right > win.innerWidth - 8));
    const setK = (p, k) => { for (const e of p.kids) if (!e.matches('.wzhead,dialog,.modal,.toast')) e.style.zoom = k > 1 ? k : ''; };
    function clear() { for (const e of doc.querySelectorAll('[data-cresce]')) { e.style.removeProperty(e.dataset.cresce); delete e.dataset.cresce; } const n = doc.querySelectorAll('.wznav,.wzhead'); n.forEach(e => { e.style.marginTop = ''; }); }
    // Semplice, una domanda alla volta (Collega e Misura): titolo e riquadri si ingrandiscono finché ci stanno e il gruppo va al centro dello spazio libero
    const ask = p => doc.body.classList.contains('simple') && win.innerWidth >= 1000 && p.box.matches('.wzbody') && $('.sqw,.wzmis.solo', p.box) ? $('#calView .wzhead') : null;
    const setH = (h, k) => { if (h) h.style.zoom = k > 1 ? Math.min(k, 1.5) : ''; };
    // Collega, Microfono, Opzioni e Correzione della cassa hanno poco contenuto: più grandi, e quello che avanza si divide sopra e sotto i riquadri (le schede restano ferme in alto)
    const poco = p => /^v-(motore|impostazioni|cassa)$/.test(p.v.id) || p.v.id === 'v-calibrazione' && !doc.body.classList.contains('simple') && /^(imp|mic|cas)$/.test((((win.__app || {}).D || {}).calib || {}).step);
    function mezzo(p) { const e = p.kids.filter(e => vis(e) && !e.matches('.xtabs,.wzhead,.top,.opthead,dialog')).pop(), free = Math.floor(p.limit() - bottom(p)); if (!e || free < 24) return; e.style.marginTop = Math.round((parseFloat(win.getComputedStyle(e).marginTop) || 0) + free * .4 / (parseFloat(e.style.zoom) || 1)) + 'px'; e.dataset.cresce = 'margin-top'; }
    function centra(p, h) { const free = Math.floor(p.limit() - bottom(p)); if (free > 16) h.style.marginTop = Math.round((parseFloat(win.getComputedStyle(h).marginTop) || 0) + free * .42 / (parseFloat(h.style.zoom) || 1)) + 'px'; }
    // Sinottico: le barre dei livelli si allungano finché le due colonne finiscono alla stessa altezza (la pagina non diventa mai più lunga)
    function levels(k) {
      const c = [...doc.querySelectorAll('#v-sinottico.cur .syncol')]; if (c.length !== 2 || Math.abs(c[0].getBoundingClientRect().top - c[1].getBoundingClientRect().top) > 4) return;
      const low = e => Math.max(0, ...[...e.children].filter(vis).map(x => x.getBoundingClientRect().bottom)), d = Math.floor((low(c[0]) - low(c[1])) / k), m = $('.synmet', c[1]);
      if (m && d > 6) { m.style.setProperty('--met', Math.min(300, d) + 'px'); m.dataset.cresce = '--met'; }
    }
    // i menu troppo stretti mostrano sotto il testo intero: si controlla subito, alla grandezza definitiva, e se è comparso si rifanno i conti una volta sola
    // (prima compariva dopo qualche secondo e la pagina saltava da sola)
    function fill() { if (busy) return; fill1(); if (typeof win.RC_selFull === 'function' && win.RC_selFull(true)) fill1(); }
    function fill1() {
      if (busy || $('.panel.grande')) return; const p = parts(); if (!p) return; busy = true;
      try {
        clear();
        const y = sy(), q = ask(p), big = win.innerWidth >= 1840 && win.innerHeight >= 940 && !$('dialog[open]');
        for (const h of doc.querySelectorAll('.wzhead')) h.style.zoom = '';
        if (q && $('.sqw', p.box) && !$('dialog[open]')) {
          const fit = () => doc.documentElement.scrollHeight <= win.innerHeight + 1 && bottom(p) <= p.limit() && !wide(p);
          let k = KQ; for (; k > 1.001; k = Math.round((k - .05) * 100) / 100) { setK(p, k); setH(q, k); if (fit()) break; } if (k <= 1.001) { k = 1; setK(p, 1); setH(q, 1); }
          centra(p, q); if (y && Math.abs(sy() - y) > 1) win.scrollTo(0, y); return;
        }
        if (!big) {
          setK(p, 1); levels(1);
          // Ascolta con i dettagli aperti: il grafico cede qualche riga, così legenda e spiegazione si leggono senza scorrere
          { const m = $('.wzfil #cfGraph', p.v), over = Math.ceil(Math.max(doc.documentElement.scrollHeight - win.innerHeight, bottom(p) - p.limit()));
            if (m && vis(m) && over > 1) { const h = m.getBoundingClientRect().height; if (h > 200) { m.style.setProperty('height', Math.floor(Math.max(200, h - over - 2)) + 'px', 'important'); m.dataset.cresce = 'height'; const ev = new Event('resize'); ev.rc = true; win.dispatchEvent(ev); } } }
          if (q) { const m = $('.wzmis.solo svg.seat3d', p.v), free = Math.floor(p.limit() - bottom(p)); if (m && free > 24) { const h = m.getBoundingClientRect().height; m.style.setProperty('max-height', Math.floor(h + free - 12) + 'px', 'important'); m.dataset.cresce = 'max-height'; } centra(p, q); }
          return;
        }
        const g = GROW.flatMap(q => [...p.v.querySelectorAll(q)]).filter(vis)[0], canvas = [...p.v.querySelectorAll('canvas')].some(vis), key = p.key + '|' + win.innerWidth + 'x' + win.innerHeight + '|' + doc.documentElement.lang + '|' + doc.body.className;
        let k = 1; const fits = () => doc.documentElement.scrollHeight <= win.innerHeight + 1 && bottom(p) <= p.limit() && !wide(p);
        if (!canvas && !g && !$('.ftabs', p.box)) {
          k = seen[key] || (poco(p) ? KE : doc.body.classList.contains('simple') ? KMAX : 1.5); setK(p, k);   // Esperto: con poco contenuto si ingrandisce di più
          while (k > 1.001 && !fits()) { k = Math.max(1, Math.round((k - .05) * 100) / 100); setK(p, k); }
          seen[key] = k; if (poco(p)) mezzo(p);
        } else setK(p, 1);
        levels(k);
        if (g) {
          const free = Math.floor(p.limit() - bottom(p)), svg = g.tagName.toLowerCase() === 'svg', prop = svg ? 'max-height' : 'height', h = g.getBoundingClientRect().height;
          const over = Math.ceil(Math.max(doc.documentElement.scrollHeight - win.innerHeight, bottom(p) - p.limit()));
          if (over > 1 && !svg && h > 120) { g.style.setProperty(prop, Math.floor(Math.max(120, h - over - 2)) + 'px', 'important'); g.dataset.cresce = prop; }   // con caratteri più larghi il grafico cede qualche riga
          else if (free > 12) { const add = Math.min(free - 6, h * 1.2); g.style.setProperty(prop, Math.floor(h + add) + 'px', 'important'); g.dataset.cresce = prop; if (!fits()) { g.style.setProperty(prop, h + 'px', 'important'); } }
        }
        // Misura in Esperto: lo spazio che avanza va al disegno e al grafico, insieme (sono uno accanto all'altro)
        if (!g) { const m = [['.misg svg.seat3d', 'max-height'], ['.misg #cmGraph', 'height']].map(([q, c]) => [$(q, p.v), c]).filter(([e]) => e && vis(e)), free = Math.floor(p.limit() - bottom(p)) - 6;
          if (m.length === 2 && free > 24) { const h0 = m.map(([e]) => e.getBoundingClientRect().height);
            for (let add = Math.min(free, 320); add > 24; add -= 40) { m.forEach(([e, c], i) => { e.style.setProperty(c, Math.floor(h0[i] + add) + 'px', 'important'); e.dataset.cresce = c; }); if (fits()) { const ev = new Event('resize'); ev.rc = true; win.dispatchEvent(ev); break; } m.forEach(([e, c]) => { e.style.removeProperty(c); delete e.dataset.cresce; }); } } }
        // passo Misura con un avviso o un dettaglio in più: il grafico cede qualche riga, così i pulsanti sotto restano nello schermo
        for (const q of ['.misg #cmGraph,.wzmis #cmGraph', '.misg svg.seat3d,.wzmis svg.seat3d', '.misg #cmGraph,.wzmis #cmGraph']) {
          const m = $(q, p.v), over = Math.ceil(Math.max(doc.documentElement.scrollHeight - win.innerHeight, bottom(p) - p.limit())); if (!m || !vis(m) || over <= 1) continue;
          const h = m.getBoundingClientRect().height, c = m.tagName.toLowerCase() === 'svg' ? 'max-height' : 'height', min = c === 'height' ? 112 : 170; if (h <= min) continue;
          m.style.setProperty(c, Math.floor(Math.max(min, h - over) / k) + 'px', 'important'); m.dataset.cresce = c; const ev = new Event('resize'); ev.rc = true; win.dispatchEvent(ev);
        }
        if (q) centra(p, q);
        if (p.nav) { const free = Math.floor(win.innerHeight - pad() - p.nav.getBoundingClientRect().bottom - sy()); if (free > 4) p.nav.style.marginTop = (parseFloat(win.getComputedStyle(p.nav).marginTop) || 0) + free + 'px'; }
        if (g && g.dataset.cresce) { const ev = new Event('resize'); ev.rc = true; win.dispatchEvent(ev); }
        if (y && Math.abs(sy() - y) > 1) win.scrollTo(0, y);   // i grafici si ridisegnano alla nuova altezza
      } catch (e) {} finally { busy = false; }
    }
    function soon() { win.clearTimeout(t); t = win.setTimeout(fill, 60); }
    win.RC_fill = fill;
    zoom();
    win.addEventListener('resize', e => { if (e.rc) return; zoom(); soon(); });
    win.addEventListener('hashchange', () => { for (const k in seen) delete seen[k]; win.setTimeout(fill, 0); soon(); });
    doc.addEventListener('DOMContentLoaded', () => {
      const cal = doc.getElementById('calView');
      if (cal && win.MutationObserver) new win.MutationObserver(() => { if (!busy) fill(); }).observe(cal, { childList: true });
      // un riquadro aperto o chiuso, un testo che cambia: si rifanno i conti
      const m = $('main'); if (m && win.ResizeObserver) { const ro = new win.ResizeObserver(() => { if (!busy) soon(); }); for (const v of doc.querySelectorAll('main .view')) ro.observe(v); }
      doc.addEventListener('toggle', soon, true); doc.addEventListener('click', () => win.setTimeout(soon, 30));
      win.setTimeout(fill, 300);
    });
  }
  return { factor, start };
});
