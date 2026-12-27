/* RoomCurve - Esperto: ogni pagina raggruppata per compito in schede, e «? Spiegazioni» che accende e spegne i testi di aiuto in tutte le pagine.
   I riquadri sono quelli di sempre: qui si decide solo quali si vedono insieme. In Semplice non c'è niente di tutto questo. */
(function () {
  'use strict';
  // pagina -> dove si mette la fila delle schede (prima di questo elemento) e nomi; ogni riquadro dice la sua scheda con data-s="1", "2"…
  const P = {
    'sinottico': { at: '#v-sinottico .syntabs', n: ['Volume', 'Toni', 'Suono', 'Livelli', 'Stato e prove'] },
    'motore': { at: '#v-motore .ovg2', n: ['Ingresso e uscita', 'Prove · facoltativo', 'Volume cinema · facoltativo'] },
    'calibrazione:imp': { at: '#calView > .ovg2', n: ['Casse e subwoofer', 'La tua stanza · facoltativo', 'Come funziona'] },
    'calibrazione:esp': { at: '#calView > .ovg2', n: ['I quattro banchi', 'Esporta', 'Progetto e storico'] },
    'dsp': { at: '#dspView .dspg', n: ['Canali', 'Equalizzatore', 'Bassi e ascolto in casa'] },
    'calibrazione:geo': { at: '#calView .geot', n: ['Distanze', 'Casse e risonanze', 'Salva'] },
    'rta': { at: '#rtaView > .ovg', n: ['Rumore rosa', 'Lettura', 'Microfono'] },
    'cassa': { at: '#spkView .spkg', n: ['1 · Microfono e distanze', '2 · Misura', '3 · Risultato e salva'] },
    'impostazioni': { at: '#v-impostazioni > .ovg2', n: ['Aspetto', 'Ascolto e avvio', 'Dati e aggiornamenti', 'Aiuto', 'Browser e informazioni'] }
  };
  const app = () => window.__app, D = () => app() && app().D, exp = () => !!D() && D().ui === 'expert';
  const page = () => { const h = location.hash.slice(1) || 'motore'; return h === 'calibrazione' ? 'calibrazione:' + ((D() || {}).calib || {}).step : h; };
  let busy = false;
  const why = () => !!(D() && D().why);
  function apply() {
    if (busy || !D()) return; busy = true;
    try {
      document.body.classList.toggle('nowhy', exp() && !why());
      const k = page(), g = P[k], at = g && document.querySelector(g.at), old = document.querySelectorAll('.xtabs');
      if (!exp() || !at || window.__noTabs) { old.forEach(x => x.remove()); document.querySelectorAll('.xoff,.xdup').forEach(x => x.classList.remove('xoff', 'xdup')); return; }
      const ps = [...at.querySelectorAll('[data-s]')], has = i => ps.some(p => +p.dataset.s === i + 1 && !p.hidden && p.childElementCount);
      D().tabs = D().tabs || {}; let cur = D().tabs[k] || 1; if (!has(cur - 1)) cur = g.n.findIndex((_, i) => has(i)) + 1 || 1;
      let bar = at.previousElementSibling; if (!bar || !bar.classList.contains('xtabs')) { old.forEach(x => x.remove()); bar = document.createElement('div'); bar.className = 'tabbar xtabs'; bar.setAttribute('role', 'tablist'); at.before(bar); } else old.forEach(x => { if (x !== bar) x.remove(); });
      const h = g.n.map((n, i) => has(i) ? `<button role="tab" data-xt="${i + 1}" aria-selected="${cur === i + 1}" class="${cur === i + 1 ? 'act' : ''}">${n}</button>` : '').join('');
      if (bar.__h !== h) { bar.__h = h; bar.innerHTML = h; }
      for (const p of ps) { p.classList.toggle('xoff', +p.dataset.s !== cur); const t = p.querySelector(':scope > h3'); if (t) t.classList.toggle('xdup', t.textContent.trim() === g.n[p.dataset.s - 1]); }   // il titolo uguale alla scheda non si ripete
      // colonne o contenitori rimasti senza niente da mostrare
      for (const c of at.querySelectorAll(':scope > div:not([data-s])')) if (c.querySelector('[data-s]')) c.classList.toggle('xoff', ![...c.querySelectorAll('[data-s]')].some(p => +p.dataset.s === cur));
      at.classList.toggle('xone', [...at.querySelectorAll('[data-s]:not(.xoff)')].filter(p => !p.hidden).length === 1);
    } finally { busy = false; }
  }
  const go = (k, i) => { D().tabs = D().tabs || {}; D().tabs[k] = i; app().save(); apply(); window.dispatchEvent(new Event('resize')); };
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-xt]'); if (b) { go(page(), +b.dataset.xt); return; }
    if (e.target.closest && e.target.closest('[data-why]')) { D().why = !D().why; app().save(); apply(); app().renderStatus && app().renderStatus(); window.dispatchEvent(new Event('resize')); }
  });
  window.addEventListener('hashchange', () => setTimeout(apply, 0));
  document.addEventListener('DOMContentLoaded', () => { const mo = new MutationObserver(() => { if (!busy) apply(); }); for (const id of ['calView', 'dspView', 'rtaView', 'spkView']) { const e = document.getElementById(id); if (e) mo.observe(e, { childList: true }); } });
  window.RCSchede = { apply, why, go };
})();
