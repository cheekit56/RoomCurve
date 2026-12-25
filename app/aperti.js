/* RoomCurve - un riquadro aperto resta aperto finché non lo chiudi tu.
   Le pagine si ridisegnano da sole (una scheda che compare, una misura che finisce, un conto pronto): i riquadri «si apre e si chiude» rinascevano chiusi.
   Qui si ricorda solo quello che hai aperto o chiuso con le tue mani, finché il programma è aperto. */
(function () {
  'use strict';
  const mem = new Map(), doc = document, txt = e => (e ? e.textContent : '').replace(/[0-9]+/g, '#').replace(/\s+/g, ' ').trim();
  const page = () => location.hash + ':' + (location.hash === '#calibrazione' ? (((window.__app || {}).D || {}).calib || {}).step || '' : '');
  // lo stesso riquadro si riconosce dal nome; se non ce l'ha, dal pannello in cui sta e dal suo titolo
  function key(d) {
    if (d.id) return '#' + d.id; const p = d.closest('.panel,.mbox,.modal,section'), h = p && p.querySelector('h3,h4'), s = d.querySelector(':scope > summary');
    const c = s && s.cloneNode(true); if (c) c.querySelectorAll('b,small,span').forEach((x, i) => { if (txt(c) !== txt(x)) x.remove(); });
    return page() + '|' + txt(h).split('·')[0] + '|' + [...d.classList].join('.') + '|' + txt(c);
  }
  // il clic arriva prima che il riquadro cambi: vale il contrario di com'è adesso (Invio e barra spaziatrice sulla riga danno lo stesso clic)
  doc.addEventListener('click', e => {
    const s = e.target.closest && e.target.closest('summary'), d = s && s.parentElement; if (!d || d.tagName !== 'DETAILS' || e.defaultPrevented || e.target.closest('summary button,summary a,summary input,summary select')) return;
    mem.set(key(d), !d.open);
  }, true);
  const fix = n => { if (n.nodeType !== 1) return; const L = n.matches('details') ? [n] : []; L.push(...n.getElementsByTagName('details')); for (const d of L) { const v = mem.get(key(d)); if (v !== undefined && d.open !== v) d.open = v; } };
  new MutationObserver(M => { if (mem.size) for (const m of M) m.addedNodes.forEach(fix); }).observe(doc.documentElement, { childList: true, subtree: true });
  window.RCAperti = { key, mem };
})();
