/* RoomCurve - la strada in quattro passi, uguale in Semplice ed Esperto e sempre in alto: 1 Collega, 2 Misura, 3 Ascolta, 4 Salva.
   Sotto i passi una riga dice dove sei e cosa manca; in basso a destra c'è un solo pulsante grande, sempre nello stesso posto, che fa la prossima cosa da fare.
   Qui c'è solo il disegno: cosa manca e qual è la prossima cosa lo decide window.__strada (calui.js). Nessun calcolo audio passa di qui. */
(function () {
  'use strict';
  const PASSI = ['Collega', 'Misura', 'Ascolta', 'Salva'];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const at = o => Object.entries(o || {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  const put = (e, h) => { if (e && e.__h !== h) { e.__h = h; e.innerHTML = h; } };
  function bar(s) {
    return `<ol class="stp" aria-label="La strada in quattro passi">${PASSI.map((n, i) => {
      const k = i + 1, cur = s.step === k && !s.end, ok = s.done[i] && !cur, off = !s.can[i];
      return `<li><button data-c="vaia" data-p="${k}" class="${cur ? 'cur' : ''}${ok ? ' ok' : ''}" aria-current="${cur ? 'step' : 'false'}"${off ? ` disabled title="${esc(s.why || '')}"` : ''}><i>${ok ? '✓' : k}</i><span>${n}</span></button></li>`;
    }).join('')}</ol>${s.whyBtn ? `<button class="stq${s.whyOn ? ' act' : ''}" data-why aria-pressed="${s.whyOn}" title="Mostra o nasconde le spiegazioni sotto ai comandi">? Spiegazioni</button>` : ''}<p class="stw${s.bad ? ' bad' : s.end ? ' ok' : ''}" role="status">${s.end ? '' : `<b>Passo ${s.step} di 4</b><i>:</i> `}<span>${esc(s.end ? s.where.charAt(0).toUpperCase() + s.where.slice(1) : s.where)}</span>${s.fix ? ` <button class="sm"${at(s.fix.at)}>${esc(s.fix.t)}</button>` : ''}</p>${s.help ? `<p class="sth">${s.help}</p>` : ''}`;
  }
  function foot(s) {
    const b = s.back, n = s.next, k = s.skip;
    return `${b ? `<button class="wzback"${at(b.at)}>${esc(b.t)}</button>` : '<span></span>'}<span class="wznextw">${s.extra ? `<button class="sm"${at(s.extra.at)}>${esc(s.extra.t)}</button>` : ''}${k ? `<button class="wzskip"${at(k.at)}>${esc(k.t)}</button>` : ''}${n ? `<button class="wznext${n.act ? ' act' : ''}"${at(n.at)}${n.off ? ' disabled' : ''}>${esc(n.t)}</button>` : ''}</span>`;
  }
  function render() {
    const A = document.getElementById('strada'), B = document.getElementById('avanti'); if (!A || !B || !window.__strada) return;
    let s = null; try { s = window.__strada(); } catch (e) { console.error(e); }
    if (s && window.__app && window.__app.D.ui === 'expert') { s.whyBtn = true; s.whyOn = !!window.__app.D.why; }
    if (!s) { A.hidden = true; B.hidden = true; document.body.classList.remove('stnav'); return; }
    A.hidden = false; put(A, bar(s));
    const h = s.next || s.back || s.skip ? foot(s) : ''; put(B, h); B.hidden = !h; document.body.classList.toggle('stnav', !!h);
  }
  window.RCStrada = { render, PASSI };
})();
