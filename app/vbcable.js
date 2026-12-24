/* RoomCurve - VB-CABLE per chi installa la prima volta: cosa manca e qual è il passo successivo.
   Solo decisioni e testi: lo scaricamento (dal sito ufficiale VB-Audio) lo fa build/vbcable.ps1, chiamato da main.js. */
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else root.RCVbCable = m; })(typeof window !== 'undefined' ? window : globalThis, function () {
  // schede virtuali di altri programmi: hanno «Virtual» nel nome ma non portano l'audio dei programmi dentro RoomCurve
  const OTHER = /nvidia|oculus|\bmeta\b|steam|virtual desktop|streaming|parsec|sunshine|\bamd\b|pico|vive|teams|zoom|discord/i;
  const isCable = n => /cable|vb-audio|voicemeeter|virtual/i.test(n || '') && !OTHER.test(n || '');
  const need = l => l === '7.1' ? 8 : l === '5.1' ? 6 : 2;
  /* o: ready (il motore ha mandato l'elenco), devs, inId (sorgente scelta), layout, status (ok, missing, broken, unknown: da Windows),
     run (passo dello scaricamento in corso), err (codice d'uscita), wait (appena installato), fresh (nessuna calibrazione salvata) */
  function state(o) {
    if (!o || !o.ready) return { k: 'none' };
    const devs = o.devs || [], sel = devs.find(d => d.id === o.inId && !OTHER.test(d.name || '')), cab = sel || devs.find(d => isCable(d.name));
    if (o.run) return { k: 'run', step: o.run };
    if (!cab) {
      const st = o.status === 'broken' ? 'broken' : o.status === 'ok' ? 'reboot' : 'missing';   // «ok» per Windows ma non nell'elenco: manca solo il riavvio
      return { k: st, err: o.err || 0, tried: !!o.wait };
    }
    if (!o.wait && !o.fresh) return { k: 'none' };   // chi usa già RoomCurve non vede niente
    const ch = (cab.ch || 0) >= need(o.layout), def = !!cab.isDefault;
    if (ch && def) return { k: o.wait ? 'done' : 'none', cab };
    return { k: 'setup', ch, def, cab, layout: need(o.layout) === 8 ? '7.1' : need(o.layout) === 6 ? '5.1' : '2.0', wait: !!o.wait };
  }
  const SITE = 'https://vb-audio.com/Cable/';
  const S = {
    boot: 'Dopo l\'installazione è consigliato riavviare il PC.', site: 'Apri il sito ufficiale', get: 'Scarica e installa VB-CABLE', fix: 'Ripara VB-CABLE (reinstalla)', again: 'Controlla di nuovo', cpl: 'Apri le impostazioni audio di Windows', got: 'Ho capito',
    dl: 'Scarico VB-CABLE dal sito ufficiale VB-Audio…', dl1: 'Ci vuole qualche secondo. Poi si apre il suo programma di installazione.',
    st: 'Si apre il programma di installazione di VB-CABLE', st1: 'Rispondi <b>Sì</b> alla richiesta di Windows.', st2: 'Premi <b>Install Driver</b> e aspetta il messaggio di conferma.', st3: 'Chiudi la finestra di VB-CABLE e torna qui.',
    mi: 'Manca VB-CABLE, la scheda audio virtuale', mi1: 'Serve per far passare l\'audio del PC dentro RoomCurve. È gratuita ed è fatta da VB-Audio.', mi2: 'VB-CABLE non risulta ancora installato. Se hai premuto Install Driver, riavvia il PC e riapri RoomCurve; altrimenti riprova.',
    br: 'VB-CABLE c\'è, ma Windows non riesce ad avviarlo', br1: 'Va installato di nuovo: lo scarico dal sito ufficiale VB-Audio.',
    rb: 'VB-CABLE è installato: ora riavvia il PC', rb1: 'Windows non lo mostra ancora tra le schede audio. Dopo il riavvio apri RoomCurve: se ne accorge da solo e ti dice il passo successivo.',
    s2: 'VB-CABLE è installato: mancano due cose', s1: 'VB-CABLE è installato: manca una cosa', c51: 'In <b>Riproduzione</b> scegli <b>CABLE Input</b>, premi <b>Configura</b>, scegli <b>5.1 Surround</b> e vai avanti fino alla fine.', c71: 'In <b>Riproduzione</b> scegli <b>CABLE Input</b>, premi <b>Configura</b>, scegli <b>7.1 Surround</b> e vai avanti fino alla fine.', df: 'In <b>Riproduzione</b> scegli <b>CABLE Input</b> e premi <b>Predefinito</b>: così tutti i programmi passano da RoomCurve.',
    ok: 'VB-CABLE è pronto', ok1: 'Ora scegli qui sotto la scheda collegata alle casse, avvia l\'audio e passa alla Calibrazione.',
    e3: 'Non riesco a scaricare VB-CABLE: controlla la connessione a internet e riprova, oppure scaricalo a mano dal sito ufficiale.', e4: 'Il file scaricato non è quello atteso e non l\'ho aperto: scaricalo a mano dal sito ufficiale.', e5: 'Installazione annullata: per installare VB-CABLE bisogna rispondere Sì alla richiesta di Windows.', e8: 'L\'installazione di VB-CABLE non è partita: riprova, oppure scaricalo a mano dal sito ufficiale.'
  };
  const btn = (a, t, big) => `<button${big ? ' class="big"' : ''} data-a="${a}">${t}</button>`;
  function html(s, tr) {
    const T = k => (tr || (x => x))(S[k]), p = (k, c) => `<p${c ? ` class="${c}"` : ''}>${T(k)}</p>`, ol = L => '<ol>' + L.map(k => `<li>${T(k)}</li>`).join('') + '</ol>', boot = () => p('boot', 'vbn'), link = () => `<button data-a="url" data-u="${SITE}">${T('site')}</button>`;
    const box = (cls, t, body, b) => `<div class="vbbox ${cls}"><b class="vbt">${cls === 'vok' ? '✓ ' : ''}${T(t)}</b>${body}${b ? `<div class="row">${b}</div>` : ''}</div>`;
    const er = s.err ? p(s.err === 3 ? 'e3' : s.err === 4 || s.err === 6 ? 'e4' : s.err === 5 ? 'e5' : 'e8', 'vberr') : '';
    if (s.k === 'run') return s.step === 'setup' ? box('work', 'st', ol(['st1', 'st2', 'st3']) + boot()) : box('work', 'dl', p('dl1'));
    if (s.k === 'missing') return box('', 'mi', (er || (s.tried ? p('mi2', 'vberr') : p('mi1'))) + boot(), btn('vbcable', T('get'), 1) + link());
    if (s.k === 'broken') return box('', 'br', (er || p('br1')) + boot(), btn('vbcable', T('fix'), 1) + link());
    if (s.k === 'reboot') return box('work', 'rb', p('rb1'), btn('vbc-again', T('again')));
    if (s.k === 'setup') { const L = []; if (!s.ch) L.push(s.layout === '7.1' ? 'c71' : 'c51'); if (!s.def) L.push('df'); return box('vok', L.length > 1 ? 's2' : 's1', ol(L), btn('cpl', T('cpl'), 1) + btn('vbc-again', T('again'))); }
    if (s.k === 'done') return box('vok', 'ok', p('ok1'), btn('vbc-ok', T('got')));
    return '';
  }
  return { state, html, isCable, need, SITE, TEXTS: S };
});
