/* RoomCurve - frontend del ricevitore Bluetooth / Bluetooth receiver frontend.
   Riquadro «Modalità abbinamento Bluetooth» nel sito (modalità server): l'utente
   accende l'abbinamento per 120 secondi oppure lo lascia sempre acceso (persiste
   tra i riavvii del server). Visibile solo su RoomCurve OS (ROOMCURVE_OS=1,
   window.__RC_BOOT.roomcurveOs): sul server generico il riquadro resta nascosto.
   Il nome visibile ai telefoni è quello configurato con Ansible
   (roomcurve_bluetooth_name), non si modifica dall'interfaccia.
   Loaded by the website (server mode): lets the user turn Bluetooth pairing on
   for 120 s or leave it always on (kept across server restarts). Only shown on
   RoomCurve OS (ROOMCURVE_OS=1, window.__RC_BOOT.roomcurveOs); hidden on a
   generic server. The name shown to phones is the one provisioned by Ansible
   (roomcurve_bluetooth_name) and is not editable in the UI. */
(function () {
  'use strict';
  const X = window.cabina;
  if (!X) return;
  const $ = s => document.querySelector(s);
  let pollT = null, ticking = null, busy = false, last = null;
  const L = () => window.RC_LANG || 'it';
  const tx = (it, en, de) => L() === 'en' ? en : L() === 'de' ? (de || en) : it;
  const isRoomcurveOs = () => !!(window.__RC_BOOT && window.__RC_BOOT.roomcurveOs);

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  // secondi rimasti, calcolati dal termine (non dal countdown del server): la pagina
  // resta giusta anche se un eventoT è arrivato tardi.
  function remaining(r) {
    if (!r || !r.on) return 0;
    if (r.mode === 'always') return -1;
    if (r.deadline) return Math.max(0, Math.ceil((r.deadline - Date.now()) / 1000));
    return Math.max(0, +r.remaining || 0);
  }

  function nameHtml(r) {
    return '<p class="note btname">' + tx('Nome Bluetooth annunciato', 'Advertised Bluetooth name', 'Bekannter Bluetooth-Name') +
      ': <b>' + esc(r.name || 'RoomCurve') + '</b></p>';
  }

  function paint(r) {
    const b = $('#btBox');
    if (!b) return;
    last = r || last;
    r = last;
    if (!r) { b.innerHTML = '<p class="note">' + tx('Controllo il ricevitore Bluetooth…', 'Checking the Bluetooth receiver…', 'Bluetooth-Empfänger wird geprüft…') + '</p>'; return; }
    if (!r.available) {
      if (r.installed === false) {
        b.innerHTML = '<p class="note">' + tx('Il ricevitore Bluetooth non è installato su questo server: esegui <code>ansible/receivers.yml --tags bluetooth</code>.',
          'The Bluetooth receiver is not installed on this server: run <code>ansible/receivers.yml --tags bluetooth</code>.',
          'Der Bluetooth-Empfänger ist auf diesem Server nicht installiert: <code>ansible/receivers.yml --tags bluetooth</code> ausführen.') + '</p>' +
          '<div class="row"><button data-bt="refresh">' + tx('Riprova', 'Retry', 'Erneut versuchen') + '</button></div>';
        return;
      }
      b.innerHTML = '<p class="note">' + tx('Bluetooth non disponibile su questo server (solo RoomCurve OS con il ricevitore Bluetooth installato).',
        'Bluetooth is not available on this server (RoomCurve OS with the Bluetooth receiver installed only).',
        'Bluetooth ist auf diesem Server nicht verfügbar (nur RoomCurve OS mit installiertem Bluetooth-Empfänger).') + '</p>';
      return;
    }
    if (r.error && !r.on) {
      b.innerHTML = '<p class="note bad">' + esc(r.error) + '</p><div class="row"><button data-bt="refresh">' + tx('Aggiorna', 'Refresh', 'Aktualisieren') + '</button></div>';
      return;
    }
    if (r.adapterPresent === false) {
      b.innerHTML = '<p class="note bad">' + tx('Nessun adattatore Bluetooth (' + esc(r.adapter || 'hci0') + ') trovato. Controlla la chiavetta Bluetooth e riprova.',
        'No Bluetooth adapter (' + esc(r.adapter || 'hci0') + ') found. Check the Bluetooth dongle and try again.',
        'Kein Bluetooth-Adapter (' + esc(r.adapter || 'hci0') + ') gefunden. Prüfe den Bluetooth-Dongle und versuche es erneut.') + '</p>' +
        '<div class="row"><button data-bt="refresh">' + tx('Aggiorna', 'Refresh', 'Aktualisieren') + '</button></div>';
      return;
    }
    const rem = remaining(r);
    const nm = esc(r.name || 'RoomCurve');
    if (!r.on) {
      b.innerHTML = '<p class="note" style="margin-top:0">' + tx(
        'L\'abbinamento è spento: il mini PC non è visibile ai telefoni. Accendilo per abbinare un dispositivo Bluetooth (telefono, tablet, computer).',
        'Pairing is off: the mini PC is not visible to phones. Turn it on to pair a Bluetooth device (phone, tablet, computer).',
        'Kopplung ist aus: der Mini-PC ist für Handys nicht sichtbar. Schalte sie ein, um ein Bluetooth-Gerät zu koppeln (Handy, Tablet, Computer).') + '</p>' +
        '<div class="btstate"><i></i><span>' + tx('Abbinamento spento', 'Pairing off', 'Kopplung aus') + '</span></div>' +
        nameHtml(r) +
        '<div class="row"><button class="big" data-bt="timed">' + tx('Attiva abbinamento (120 s)', 'Turn pairing on (120 s)', 'Kopplung einschalten (120 s)') + '</button></div>' +
        '<label class="chk"><input type="checkbox" data-bt="always"> ' + tx('Lascia l\'abbinamento sempre acceso (rimane dopo il riavvio)', 'Leave pairing always on (kept after a restart)', 'Kopplung dauerhaft eingeschaltet lassen (bleibt nach Neustart)') + '</label>' +
        '<p class="note">' + tx('I dispositivi già abbinati continuano a funzionare anche con l\'abbinamento spento. Il nome si cambia con Ansible (roomcurve_bluetooth_name).',
          'Devices already paired keep working even with pairing off. Change the name with Ansible (roomcurve_bluetooth_name).',
          'Bereits gekoppelte Geräte funktionieren auch bei ausgeschalteter Kopplung weiter. Den Namen ändert man mit Ansible (roomcurve_bluetooth_name).') + '</p>';
      return;
    }
    if (r.mode === 'always') {
      b.innerHTML = '<p class="note" style="margin-top:0">' + tx(
        'Abbinamento sempre acceso: chiunque sia vicino può abbinarsi. Spegnilo quando non serve.',
        'Pairing is always on: anyone nearby can pair. Turn it off when not needed.',
        'Kopplung ist dauerhaft an: Alle in der Nähe können sich koppeln. Schalte sie aus, wenn sie nicht gebraucht wird.') + '</p>' +
        '<div class="btstate on"><i></i><span>' + tx('Abbinamento sempre acceso', 'Pairing always on', 'Kopplung dauerhaft an') + '</span></div>' +
        nameHtml(r) +
        '<div class="row"><button class="big" data-bt="off">' + tx('Spegni abbinamento', 'Turn pairing off', 'Kopplung ausschalten') + '</button></div>' +
        '<label class="chk"><input type="checkbox" data-bt="always" checked disabled> ' + tx('Abbinamento sempre acceso (rimane dopo il riavvio)', 'Pairing always on (kept after a restart)', 'Kopplung dauerhaft an (bleibt nach Neustart)') + '</label>' +
        '<p class="note">' + tx('Scegli di nuovo «Attiva abbinamento (120 s)» per tornare all\'abbinamento temporaneo.',
          'Choose “Turn pairing on (120 s)” again to go back to timed pairing.',
          'Wähle erneut „Kopplung einschalten (120 s)“ für zeitlich begrenzte Kopplung.') + '</p>';
      return;
    }
    if (rem <= 0) {
      b.innerHTML = '<p class="note" style="margin-top:0">' + tx('Il tempo per abbinare è scaduto: l\'abbinamento è stato spento.',
        'The pairing window has ended: pairing was turned off.',
        'Das Zeitfenster zum Koppeln ist abgelaufen: Die Kopplung wurde ausgeschaltet.') + '</p>' +
        nameHtml(r) +
        '<div class="row"><button class="big" data-bt="timed">' + tx('Attiva abbinamento (120 s)', 'Turn pairing on (120 s)', 'Kopplung einschalten (120 s)') + '</button></div>' +
        '<label class="chk"><input type="checkbox" data-bt="always"> ' + tx('Lascia l\'abbinamento sempre acceso (rimane dopo il riavvio)', 'Leave pairing always on (kept after a restart)', 'Kopplung dauerhaft eingeschaltet lassen (bleibt nach Neustart)') + '</label>';
      return;
    }
    b.innerHTML = '<div class="btstate on"><i></i><span>' + tx('Abbinamento acceso', 'Pairing on', 'Kopplung an') + ' · <b data-bt-count>' + rem + ' s</b></span></div>' +
      '<p class="note">' + tx('Sul telefono: Impostazioni › Bluetooth › cerca «' + nm + '» e tocca per abbinare. L\'abbinamento si spegne da solo tra <span data-bt-rem>' + rem + '</span> secondi.',
        'On your phone: Settings › Bluetooth › look for “' + nm + '” and tap to pair. Pairing turns off by itself in <span data-bt-rem>' + rem + '</span> seconds.',
        'Am Handy: Einstellungen › Bluetooth › suche „' + nm + '“ und tippe zum Koppeln. Die Kopplung endet von selbst in <span data-bt-rem>' + rem + '</span> Sekunden.') + '</p>' +
      nameHtml(r) +
      '<div class="row"><button class="big" data-bt="off">' + tx('Spegni abbinamento', 'Turn pairing off', 'Kopplung ausschalten') + '</button></div>' +
      '<label class="chk"><input type="checkbox" data-bt="always"> ' + tx('Lascia l\'abbinamento sempre acceso (rimane dopo il riavvio)', 'Leave pairing always on (kept after a restart)', 'Kopplung dauerhaft eingeschaltet lassen (bleibt nach Neustart)') + '</label>';
    tick();
  }

  // countdown locale: aggiorna il numero senza ricostruire il riquadro (niente clic persi)
  function tick() {
    if (!last || !last.on || last.mode === 'always') { stopTick(); return; }
    const b = $('#btBox'); if (!b) return;
    const rem = remaining(last);
    const c = b.querySelector('[data-bt-count]');
    if (c) c.textContent = Math.max(0, rem) + ' s';
    b.querySelectorAll('[data-bt-rem]').forEach(p => { p.textContent = Math.max(0, rem); });
    if (rem <= 0) { if (!busy) load(); return; }
    if (!ticking) ticking = setInterval(tick, 1000);
  }
  function stopTick() { if (ticking) { clearInterval(ticking); ticking = null; } }

  async function load() {
    if (!X.bluetoothStatus) return;
    let r;
    try { r = await X.bluetoothStatus(); } catch (e) { paint({ available: true, error: e.message }); return; }
    paint(r);
    if (r && r.on && r.mode === 'timed') { if (!ticking) ticking = setInterval(tick, 1000); }
    else stopTick();
  }

  async function action(mode) {
    if (busy || !X.bluetoothPairing) return;
    busy = true;
    try {
      const r = await X.bluetoothPairing(mode);
      paint(r);
    } catch (e) {
      paint({ available: true, error: e.message });
    }
    busy = false;
  }

  window.__bluetoothPanel = function () {
    const p = $('#btPanel');
    if (!p) return;
    if (!isRoomcurveOs() || !X.bluetoothStatus) { p.hidden = true; stopTick(); return; }
    p.hidden = false;
    if (!p.__init) { p.__init = true; load(); }
    if (!pollT) pollT = setInterval(() => { if (!document.hidden) load(); }, 4000);
  };

  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-bt]');
    if (!b) return;
    const k = b.dataset.bt;
    if (k === 'refresh') await load();
    else if (k === 'timed') await action('timed');
    else if (k === 'off') await action('off');
  });
  document.addEventListener('change', async e => {
    const c = e.target.closest('input[data-bt="always"]');
    if (!c) return;
    if (c.checked) await action('always');
    else await action('timed');
  });
  if (X.on) {
    X.on('bluetooth', m => {
      if (!m) return;
      last = m; paint(m);
      if (m.on && m.mode === 'timed') { if (!ticking) ticking = setInterval(tick, 1000); }
      else stopTick();
    });
  }
  const prev = window.__routed;
  window.__routed = v => { window.__bluetoothPanel(); prev && prev(v); };
})();
