/* Specchio vivo dell'interfaccia desktop per il controllo completo da browser.
   Attivo solo quando l'utente accende l'opzione in Opzioni. Non tocca motore o calcoli:
   fotografa il DOM già disegnato e rimanda clic/campi agli stessi elementi desktop. */
(function () {
  'use strict';
  let send = null, observer = null, timer = null, last = '', applying = false;

  function pathOf(el) {
    const p = [];
    while (el && el !== document.body) {
      const parent = el.parentElement;
      if (!parent) return null;
      p.unshift(Array.prototype.indexOf.call(parent.children, el));
      el = parent;
    }
    return el === document.body ? p : null;
  }
  function byPath(p) {
    let el = document.body;
    for (const i of p || []) {
      if (!el || !el.children || !el.children[i]) return null;
      el = el.children[i];
    }
    return el;
  }
  function snapshot() {
    if (!send) return;
    const clone = document.body.cloneNode(true);
    const originals = [document.body, ...document.body.querySelectorAll('*')];
    const copies = [clone, ...clone.querySelectorAll('*')];
    originals.forEach((el, i) => {
      const c = copies[i];
      if (!c) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) {
        if (el.type === 'file') c.removeAttribute('value');
        else c.setAttribute('value', el.value == null ? '' : String(el.value));
        if (el.checked) c.setAttribute('checked', ''); else c.removeAttribute('checked');
        if (el.tagName === 'TEXTAREA') c.textContent = el.value || '';
      }
      if (el.tagName === 'OPTION') {
        if (el.selected) c.setAttribute('selected', ''); else c.removeAttribute('selected');
      }
      if (el.tagName === 'CANVAS') {
        const img = document.createElement('img');
        for (const a of c.attributes) img.setAttribute(a.name, a.value);
        img.setAttribute('data-rc-canvas', '1');
        img.setAttribute('alt', el.getAttribute('aria-label') || '');
        try { img.src = el.toDataURL('image/png'); } catch (e) { img.removeAttribute('src'); }
        if (el.clientWidth) img.style.width = el.clientWidth + 'px';
        if (el.clientHeight) img.style.height = el.clientHeight + 'px';
        c.replaceWith(img);
      }
    });
    clone.querySelectorAll('script,iframe,object,embed,link,base').forEach(el => { const ph = document.createElement('span'); ph.hidden = true; el.replaceWith(ph); }); // segnaposto: i percorsi clic restano allineati
    clone.querySelectorAll('a[href^="javascript:"]').forEach(el => el.removeAttribute('href'));
    const rem = clone.querySelector('#remBox');
    if (rem) rem.innerHTML = '<span class="good">Controllo da browser attivo.</span>';
    const html = clone.innerHTML;
    const key = html + '|' + document.body.className + '|' + document.documentElement.className + '|' + location.hash;
    if (key === last) return;
    last = key;
    send({
      html,
      bodyClass: document.body.className,
      htmlClass: document.documentElement.className,
      lang: document.documentElement.lang || 'it',
      hash: location.hash,
      title: document.title || 'RoomCurve'
    });
  }
  function schedule() {
    if (!send || timer) return;
    timer = setTimeout(() => { timer = null; snapshot(); }, applying ? 30 : 180);
  }
  function start(sendSnapshot) {
    stop();
    send = sendSnapshot;
    last = '';
    observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
    document.addEventListener('input', schedule, true);
    document.addEventListener('change', schedule, true);
    window.addEventListener('hashchange', schedule);
    // Livelli, grafici e canvas cambiano senza mutazioni DOM: aggiornamento leggero periodico.
    start.tick = setInterval(schedule, 900);
    snapshot();
  }
  function stop() {
    send = null; last = '';
    if (observer) observer.disconnect();
    observer = null;
    if (timer) clearTimeout(timer);
    timer = null;
    if (start.tick) clearInterval(start.tick);
    start.tick = null;
    document.removeEventListener('input', schedule, true);
    document.removeEventListener('change', schedule, true);
    window.removeEventListener('hashchange', schedule);
  }
  function apply(action) {
    if (!action) return false;
    applying = true;
    try {
      if (action.type === 'hash') {
        if (/^#[a-z0-9_-]*$/i.test(action.hash || '')) location.hash = action.hash;
        return true;
      }
      const el = byPath(action.path);
      if (!el) return false;
      if (action.type === 'click') {
        if (el.disabled) return false;
        el.click();
        return true;
      }
      if (action.type === 'input' || action.type === 'change') {
        if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.type !== 'file') {
          if (el.type === 'checkbox' || el.type === 'radio') el.checked = !!action.checked;
          else el.value = action.value == null ? '' : String(action.value);
        }
        el.dispatchEvent(new Event(action.type, { bubbles: true, cancelable: true }));
        return true;
      }
      if (action.type === 'pointer') {
        const r = el.getBoundingClientRect();
        const type = action.phase === 'down' ? 'pointerdown' : action.phase === 'up' ? 'pointerup' : 'pointermove';
        const opts = { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true,
          clientX: r.left + (action.rx || 0) * r.width, clientY: r.top + (action.ry || 0) * r.height,
          button: 0, buttons: action.buttons || 0 };
        el.dispatchEvent(new PointerEvent(type, opts));
        el.dispatchEvent(new MouseEvent(type.replace('pointer', 'mouse'), opts));
        return true;
      }
      if (action.type === 'keydown') {
        el.dispatchEvent(new KeyboardEvent('keydown', {
          key: action.key || '', code: action.code || '', bubbles: true, cancelable: true,
          ctrlKey: !!action.ctrlKey, metaKey: !!action.metaKey, altKey: !!action.altKey, shiftKey: !!action.shiftKey
        }));
        return true;
      }
      return false;
    } finally {
      applying = false;
      schedule();
    }
  }
  window.RCBrowserControl = { start, stop, apply, snapshot, pathOf };
})();
