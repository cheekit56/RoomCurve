/* RoomCurve - barra dei menu (File, Configura, Strumenti, Info), come nei programmi di sempre: quello che non serve ogni giorno sta qui e non sullo schermo.
   L'idea dell'organizzazione è di Mauro Ottonello (StanzaEQ). Qui non c'è nessuna funzione nuova: ogni voce apre una pagina o preme un comando che c'era già. */
(function () {
  'use strict';
  const l = ({ en: 1, de: 2 })[window.RC_LANG] || 0, T = (...x) => x[l], $ = s => document.querySelector(s), A = () => window.__app;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const passo = (k, scheda) => () => { if (scheda) window.RCSchede.go('calibrazione:' + k, scheda); window.RCWz.go(k); }, pagina = (h, scheda) => () => { if (scheda) window.RCSchede.go(h, scheda); location.hash = '#' + h; };
  const premi = (a, v) => () => { const b = document.createElement('button'); b.hidden = true; b.dataset.a = a; if (v) b.dataset.u = v; document.body.append(b); b.click(); b.remove(); };
  const aiuto = () => { const b = $('#bAiuto'); if (b && $('#aiuto').hidden) b.click(); };
  // nome, azione, scorciatoia, { off, on (spunta) }; null = riga
  const MENU = [
    { k: 'file', n: T('File', 'File', 'Datei'), v: () => { const a = A(), s = a.savedSlots(), sal = s.length > 0; return [
      [T('Nuova misura', 'New measurement', 'Neue Messung'), passo('mis'), 'Ctrl+N'],
      [T('Importa misure (REW, WAV)…', 'Import measurements (REW, WAV)…', 'Messungen importieren (REW, WAV)…'), () => { passo('mis')(); setTimeout(() => { const m = $('#misMore'); if (m) m.open = true; }, 400); }, 'Ctrl+I'], null,
      ...s.map(x => [T('Banco', 'Bank', 'Platz') + ' ' + (x.i + 1) + ' · ' + a.calNm(x.p.name), () => a.setPreset(x.p.id, T('menu', 'menu', 'Menü'), true), '', { on: x.p.id === a.D.dsp.cur }]), ...(sal ? [null] : []),
      [T('Salva la calibrazione…', 'Save the calibration…', 'Kalibrierung speichern…'), passo('esp', 1), 'Ctrl+S'],
      [T('Esporta i filtri…', 'Export the filters…', 'Filter exportieren…'), passo('esp', 2), 'Ctrl+E'],
      [T('Esporta calibrazioni e impostazioni…', 'Export calibrations and settings…', 'Kalibrierungen und Einstellungen exportieren…'), premi('pr-exp')],
      [T('Importa calibrazioni e impostazioni…', 'Import calibrations and settings…', 'Kalibrierungen und Einstellungen importieren…'), premi('pr-imp')], null,
      [T('Esci', 'Quit', 'Beenden'), premi('quit'), 'Alt+F4']]; } },
    { k: 'conf', n: T('Configura', 'Set up', 'Einrichten'), v: () => { const a = A(); return [
      [T('Schede audio…', 'Sound cards…', 'Soundkarten…'), passo('out', 0)], [T('Impianto e subwoofer…', 'Speakers and subwoofers…', 'Lautsprecher und Subwoofer…'), passo('imp', 1)], [T('Dati della stanza…', 'Room data…', 'Raumdaten…'), passo('imp', 2)],
      [T('Microfono e file di calibrazione…', 'Microphone and calibration file…', 'Mikrofon und Kalibrierdatei…'), passo('mic')], [T('Dove ti siedi…', 'Where you sit…', 'Sitzplatz…'), passo('dis')], [T('Livelli delle casse…', 'Speaker levels…', 'Lautsprecherpegel…'), passo('vol')], null,
      [T('Prova delle casse…', 'Speaker test…', 'Lautsprechertest…'), pagina('motore', 2)], [T('Volume di riferimento…', 'Reference volume…', 'Referenzlautstärke…'), pagina('motore', 3)],
      [T('Aggiorna l\'elenco delle schede', 'Refresh the device list', 'Geräteliste aktualisieren'), premi('dev-ref'), 'F5'],
      [T('Avvia l\'audio quando apro RoomCurve', 'Start the audio when RoomCurve opens', 'Audio beim Öffnen starten'), () => { const e = $('#eAuto'); if (e) e.click(); }, '', { on: !!a.D.auto }], null,
      [T('Azzera le regolazioni del suono', 'Reset the sound settings', 'Klangeinstellungen zurücksetzen'), premi('stz-reset')], [T('Opzioni…', 'Options…', 'Optionen…'), pagina('impostazioni'), 'Ctrl+,']]; } },
    { k: 'str', n: T('Strumenti', 'Tools', 'Werkzeuge'), v: () => { const a = A(), p = a.curPreset(), c = a.savedSlots().length > 0 || a.camMode(); return [
      [T('DSP: canali ed equalizzatore', 'DSP: channels and equaliser', 'DSP: Kanäle und Equalizer'), pagina('dsp'), 'Ctrl+D'], [T('Analizzatore', 'Analyser', 'Analysator'), pagina('rta'), 'Ctrl+R', { off: !c }],
      [T('Correzione della cassa', 'Speaker correction', 'Lautsprecher-Korrektur'), pagina('cassa')], [T('Livelli di ingresso e uscita', 'Input and output levels', 'Eingangs- und Ausgangspegel'), pagina('sinottico', 4), '', { off: !c }],
      [T('Flusso del segnale', 'Signal flow', 'Signalfluss'), () => { pagina('motore', 1)(); setTimeout(() => { const d = $('#signalFlow'); if (d) { d.open = true; d.scrollIntoView({ block: 'start' }); } }, 300); }],
      [T('Test delle vibrazioni', 'Vibration test', 'Vibrationstest'), pagina('sinottico', 5), '', { off: !c }], null,
      [T('Correzione accesa', 'Correction on', 'Korrektur an'), premi('ab'), 'B', { on: !!a.D.dsp.on, off: !c }], [T('Filtri FIR accesi', 'FIR filters on', 'FIR-Filter an'), premi('fir-tog'), '', { on: !a.D.dsp.firOff, off: !(p && p.useFir && c) }], null,
      [T('Registro', 'Log', 'Protokoll'), premi('logs')]]; } },
    { k: 'info', n: 'Info', v: () => [
      [T('Aiuto e manuale', 'Help and manual', 'Hilfe und Handbuch'), aiuto, 'F1'], [T('Spiegazioni sotto ai comandi', 'Explanations under the controls', 'Erklärungen unter den Reglern'), () => { const b = $('[data-why]'); if (b) b.click(); }, '', { on: !!A().D.why, off: !$('[data-why]') }], null,
      ['Discord', premi('url', 'https://discord.gg/nB8nzaXsCv')], ['GitHub', premi('url', 'https://github.com/orlandinialle12/RoomCurve')], [T('Pacchetto per chiedere aiuto', 'Help package', 'Supportpaket'), premi('help-pack')],
      ['☕ ' + T('Sostieni RoomCurve', 'Support RoomCurve', 'RoomCurve unterstützen'), premi('url', 'https://ko-fi.com/roomcurve')], null,
      [T('Informazioni su RoomCurve', 'About RoomCurve', 'Über RoomCurve'), pagina('impostazioni', 5)]] }
  ];
  const nav = $('#nav'); if (!nav) return;
  const bar = document.createElement('div'); bar.id = 'shMenu'; bar.className = 'mnb'; bar.setAttribute('role', 'menubar'); bar.dataset.noI18n = '';
  bar.innerHTML = MENU.map(m => `<div class="mn"><button type="button" role="menuitem" aria-haspopup="true" aria-expanded="false" data-mn="${m.k}">${m.n}</button><div class="mnl" role="menu" hidden></div></div>`).join(''); nav.querySelector('.shbrand').after(bar);
  let ora = null, voci = [];
  function chiudi(fuoco) { if (!ora) return; const b = bar.querySelector(`[data-mn="${ora}"]`); b.setAttribute('aria-expanded', 'false'); b.nextElementSibling.hidden = true; ora = null; if (fuoco) b.focus(); }
  function apri(k, primo) {
    if (!A() || !A().D) return; chiudi(); const m = MENU.find(x => x.k === k), b = bar.querySelector(`[data-mn="${k}"]`), d = b.nextElementSibling; voci = m.v();
    d.innerHTML = voci.map((x, i) => !x ? '<hr>' : `<button type="button" role="${x[3] && x[3].on !== undefined ? 'menuitemcheckbox' : 'menuitem'}" data-mi="${i}"${x[3] && x[3].on !== undefined ? ` aria-checked="${x[3].on}"` : ''}${x[3] && x[3].off ? ' disabled' : ''}><i>${x[3] && x[3].on ? '✓' : ''}</i><span>${esc(x[0])}</span><kbd>${x[2] || ''}</kbd></button>`).join('');
    d.hidden = false; b.setAttribute('aria-expanded', 'true'); ora = k; const r = d.getBoundingClientRect(); d.style.marginLeft = r.right > innerWidth - 6 ? `${innerWidth - 6 - r.right}px` : ''; if (primo) { const f = d.querySelector('button:not(:disabled)'); if (f) f.focus(); }
  }
  bar.addEventListener('click', e => { const m = e.target.closest('[data-mn]'), v = e.target.closest('[data-mi]'); if (m) { ora === m.dataset.mn ? chiudi() : apri(m.dataset.mn); return; } if (v) { const f = voci[+v.dataset.mi][1]; chiudi(); f(); } });
  bar.addEventListener('pointerover', e => { const m = e.target.closest('[data-mn]'); if (m && ora && ora !== m.dataset.mn && e.pointerType !== 'touch') apri(m.dataset.mn); });
  bar.addEventListener('keydown', e => {
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Escape'].includes(e.key)) return; const k = e.target.closest('.mn').querySelector('[data-mn]').dataset.mn, i = MENU.findIndex(m => m.k === k); e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') return chiudi(true);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const n = MENU[(i + (e.key === 'ArrowRight' ? 1 : MENU.length - 1)) % MENU.length].k; if (ora) apri(n, true); else bar.querySelector(`[data-mn="${n}"]`).focus(); return; }
    if (!ora) return apri(k, true); const L = [...bar.querySelectorAll('.mnl:not([hidden]) button:not(:disabled)')], q = L.indexOf(document.activeElement); L[(q + (e.key === 'ArrowDown' ? 1 : L.length - 1) + (q < 0 && e.key === 'ArrowUp' ? 1 : 0)) % L.length].focus();
  });
  document.addEventListener('pointerdown', e => { if (ora && !bar.contains(e.target)) chiudi(); }, true); window.addEventListener('blur', () => chiudi()); window.addEventListener('hashchange', () => chiudi());
  // scorciatoie scritte nei menu: solo con Ctrl (o F1 e F5), mai mentre è aperta una finestra
  document.addEventListener('keydown', e => {
    const m = $('#modal'); if (!A() || !A().D || (m && !m.hidden) || e.altKey || e.shiftKey || e.repeat) return; const c = e.ctrlKey || e.metaKey, t = c ? 'Ctrl+' + e.key.toUpperCase() : e.key; if (!c && t !== 'F1' && t !== 'F5') return;
    for (const g of MENU) for (const x of g.v()) if (x && x[2] === t && !(x[3] && x[3].off)) { e.preventDefault(); chiudi(); x[1](); return; }
  });
  // altezza della barra: serve al riquadro Aiuto e ai grafici ingranditi, che le stanno sotto
  const alta = () => document.documentElement.style.setProperty('--barra', nav.offsetHeight + 'px'); alta(); if (window.ResizeObserver) new ResizeObserver(alta).observe(nav);
  window.RCMenu = { apri, chiudi, voci: k => MENU.find(m => m.k === k).v() };
})();
