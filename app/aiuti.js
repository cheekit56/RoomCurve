/* RoomCurve - mai un errore secco: per ogni avviso c'è cosa fare e, quando esiste, il pulsante giusto lì sotto.
   Una sola tabella per tutto il programma: la usano gli avvisi in basso (toast) e i messaggi dentro i passi. Solo testi: nessun calcolo.
   RoomCurve - never a bare error: every warning says what to do and, when there is one, shows the right button. */
(function (root, make) { const m = make(root); if (typeof module === 'object' && module.exports) module.exports = m; else root.RCAiuti = m; })(typeof window !== 'undefined' ? window : globalThis, function (root) {
  const REL = 'url:https://github.com/orlandinialle12/RoomCurve/releases/latest';
  // [cosa riconosce, cosa fare, azione, testo del pulsante]
  const T = [
    [/(è il suono del PC, non un microfono|hai scelto il suono del PC)/, '', 'mic', 'Vai al microfono'],
    [/^(L'audio è fermo|Prima avvia (l'audio|la correzione)|Avvia prima la correzione|Con (CamillaDSP|l'uscita esclusiva o ASIO) (le misure|il segnale di prova) pass)/, 'Serve l\'audio acceso: avvialo e riprova.', 'start', 'Avvia l\'audio'],
    [/(il microfono non sente|non ha sentito nessuna cassa|il microfono scelto non si trova|Il microfono è bloccato|Microfono non disponibile|microfono non disponibile|Prima scegli il microfono|Scegli il microfono)/i, 'Controlla che sia collegato, che sia quello giusto e che l\'amplificatore sia acceso.', 'mic', 'Vai al microfono'],
    [/(Il microfono non ha sentito|Il microfono legge basso|legge un livello troppo basso)/, '', 'retry', 'Riprova'],
    [/^(Fai prima|Prima fai|Prima misura|Rifai prima la misura|Prima fai la calibrazione)/, 'Servono le misure della stanza.', 'mis', 'Vai a misurare'],
    [/versione vecchia: le sue misure/, 'Per cambiarla basta rifare le misure.', 'mis', 'Vai a misurare'],
    [/File di calibrazione non riconosciuto/, 'Serve il file .txt o .cal che dà chi fa il microfono, con due colonne: frequenza e dB.', 'retry', 'Scegli un altro file'],
    [/^(File non leggibile|In questo file non ci sono misure|Nel file non ci sono punti|Non è un progetto|Non è un preset|File non valido|File non riconosciuto)/, 'Scegli un file salvato da RoomCurve o del tipo indicato dal pulsante.', 'retry', 'Scegli un altro file'],
    [/^(Scegli l'uscita|Scegli sorgente e uscita|Sorgente e uscita devono)/, 'Le schede audio si scelgono al primo passo.', 'out', 'Vai a Collega'],
    [/Non trovo la scheda virtuale/, 'Controlla la scheda virtuale al primo passo.', 'out', 'Vai a Collega'],
    [/Quell'uscita è già usata/, 'Metti prima l\'altra cassa su «Non collegata», poi scegli questa uscita.', '', ''],
    [/Metti «Dopo»/, 'I banchi si pareggiano con la correzione accesa.', 'dopo', 'Accendi la correzione'],
    [/Disponibile solo nel programma installato/, 'Dal browser questa funzione non c\'è: usala nel programma.', REL, 'Scarica il programma'],
    [/^Aggiornamento non riuscito/, 'Controlla la connessione e riprova, oppure scaricalo a mano.', REL, 'Scarica a mano'],
    [/^Curva non disponibile/, 'Mancano le misure salvate con questa calibrazione: rifalla e la scelta torna.', 'mis', 'Vai a misurare'],
    [/^Banco vuoto|^Posto vuoto/, 'Qui non c\'è ancora una calibrazione: salvane una.', 'esp', 'Vai a Salva'],
    [/(Audio del browser non disponibile|audio non disponibile)/, 'Chiudi e riapri RoomCurve. Se non basta, riavvia il PC.', '', ''],
    [/Serve almeno un preset/, 'Creane prima un altro, poi elimina questo.', '', ''],
    [/(non ci sono risposte all'impulso|non ha dato le risposte all'impulso)/, 'Servono misure fatte con lo sweep: quelle del solo RTA o SPL non bastano. In REW salva di nuovo le misure e riprova.', 'retry', 'Scegli un altro file'],
    [/(\.mdat non leggibile|non è un file di misure di REW|lettore \.mdat)/, 'In REW: File › Save all measurements, poi scegli quel file .mdat. In alternativa esporta le risposte in WAV.', 'retry', 'Scegli un altro file'],
    [/file troppo grande/, 'Salva da REW solo le misure che servono e riprova.', 'retry', 'Scegli un altro file'],
    [/REW non risponde/, 'Apri REW e accendi l\'API: Preferenze › API › Start. Poi riprova.', 'retry', 'Riprova'],
    [/In REW non ci sono misure aperte/, 'Apri le misure in REW e riprova.', 'retry', 'Riprova'],
    [/(Annulla|annullat|Interrott|interrott)/, null],
    [/(^Errore|non riuscit|Non riesco|non si è potuto|Qualcosa è andato storto)/, 'Riprova. Se succede ancora, prepara il pacchetto per l\'aiuto e mandalo con la segnalazione.', 'pack', 'Prepara il pacchetto']
  ];
  function of(m) { m = String(m || '').trim(); if (!m) return null; for (const r of T) if (r[0].test(m)) return r[1] === null ? null : { t: m, f: r[1], a: r[2] || '', b: r[3] || '' }; return null; }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const btn = h => h && h.a ? `<button class="sm" data-aiu="${esc(h.a)}">${esc(h.b)}</button>` : '';
  // messaggio dentro una pagina: testo, cosa fare, pulsante
  function html(m) { const h = of(m); return h ? `<span>${esc(m)}</span>${h.f ? ` <span>${esc(h.f)}</span>` : ''} ${btn(h)}` : esc(m); }
  if (typeof document !== 'undefined') {
    let last = null;
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-aiu]');
      if (!b) { const k = e.target.closest && e.target.closest('[data-c],[data-a],[data-r],[data-d]'); if (k) last = [k.dataset.c && 'c', k.dataset.a && 'a', k.dataset.r && 'r', k.dataset.d && 'd'].filter(Boolean).map(n => `[data-${n}="${CSS.escape(k.dataset[n])}"]`).join('') + (k.dataset.i != null ? `[data-i="${CSS.escape(k.dataset.i)}"]` : ''); return; }
      const a = b.dataset.aiu, A = root.__app, t = document.getElementById('toast'); if (t) t.classList.remove('on', 'aiu');
      if (a === 'start') (A.startCorr || A.startEngine)();
      else if (a === 'retry') { const x = last && document.querySelector(last); if (x) x.click(); }
      else if (a === 'dopo') { const x = document.getElementById('bAB'); if (x && !A.D.dsp.on) x.click(); }
      else if (a === 'pack') { const x = document.querySelector('[data-a="help-pack"]'); if (x) x.click(); }
      else if (/^url:/.test(a)) root.cabina.openUrl(a.slice(4));
      else if (root.RCWz) root.RCWz.goTo(a);
    });
  }
  return { of, html, btn, TAB: T };
});
