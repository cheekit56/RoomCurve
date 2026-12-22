/* RoomCurve - ponte browser per la modalità server senza Electron.
   Preload equivalente a preload.js: parla con il server Node con lo stesso codice segreto.
   Viene caricato solo quando il server headless inietta window.__RC_BOOT.
   RoomCurve - browser bridge for server mode without Electron.
   Equivalent to preload.js: talks to the Node server using the same secret code.
   Loaded only when the headless server injects window.__RC_BOOT. */
(function () {
  'use strict';
  const boot = window.__RC_BOOT;
  if (!boot || boot.v !== 1) return;
  const KEY = String(boot.key || '');
  const Q = KEY ? '?k=' + encodeURIComponent(KEY) : '';
  const headers = { 'Content-Type': 'application/json' };
  const listeners = new Map();
  let events = null;

  async function invoke(name, ...args) {
    const r = await fetch('/api/' + encodeURIComponent(name) + Q, {
      method: 'POST', headers, credentials: 'same-origin', body: JSON.stringify({ args })
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (!j || !j.ok) throw new Error((j && j.error) || 'server error');
    return j.value;
  }
  function send(name, ...args) {
    return fetch('/api/' + encodeURIComponent(name) + Q, {
      method: 'POST', headers, credentials: 'same-origin', body: JSON.stringify({ args }), keepalive: true
    }).catch(() => {});
  }
  function connectEvents() {
    if (events || typeof EventSource === 'undefined') return;
    events = new EventSource('/api/events' + Q);
    events.onmessage = e => {
      let m;
      try { m = JSON.parse(e.data); } catch (err) { return; }
      const list = listeners.get(m.ch) || [];
      list.forEach(cb => { try { cb(m.v); } catch (err) {} });
    };
  }
  function on(ch, cb) {
    if (!listeners.has(ch)) listeners.set(ch, []);
    listeners.get(ch).push(cb);
    connectEvents();
  }

  /* ---------- file sul computer dell'utente (download / scelta file) / files on the user's computer ---------- */
  function download(name, blob) {
    try {
      const a = document.createElement('a');
      const u = URL.createObjectURL(blob);
      a.href = u; a.download = String(name || 'roomcurve'); a.style.display = 'none';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(u); } catch (e) {} }, 2000);
      return true;
    } catch (e) { return false; }
  }
  function b64OfBytes(u8) {
    let s = '';
    const chunk = 0x8000;
    for (let i = 0; i < u8.length; i += chunk) s += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
    return btoa(s);
  }
  function bytesOfB64(b) {
    const bin = atob(String(b || ''));
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  function pickFiles(opts, read) {
    return new Promise(resolve => {
      const inp = document.createElement('input');
      inp.type = 'file';
      if (opts.multiple) inp.multiple = true;
      if (opts.accept) inp.accept = opts.accept;
      inp.style.cssText = 'position:fixed;left:-9999px;top:-9999px';
      document.body.appendChild(inp);
      let done = false;
      const focusTimer = () => setTimeout(() => {
        if (!done && (!inp.files || !inp.files.length)) finish(null);
      }, 600);
      const finish = v => {
        if (done) return;
        done = true;
        try { inp.remove(); } catch (e) {}
        window.removeEventListener('focus', focusTimer);
        resolve(v);
      };
      inp.onchange = () => {
        const files = [...(inp.files || [])];
        if (!files.length) return finish(null);
        Promise.resolve(read(files)).then(finish, () => finish(null));
      };
      window.addEventListener('focus', focusTimer);
      inp.click();
    });
  }
  function readTextFile(f) {
    return f.arrayBuffer().then(b => {
      const u = new Uint8Array(b);
      if (u.length >= 2 && u[0] === 0xFF && u[1] === 0xFE) return { name: f.name, text: new TextDecoder('utf-16le').decode(u.subarray(2)) };
      if (u.length >= 2 && u[0] === 0xFE && u[1] === 0xFF) {
        const v = new Uint8Array(u.length - 2);
        for (let i = 2; i + 1 < u.length; i += 2) { v[i - 2] = u[i + 1]; v[i - 1] = u[i]; }
        return { name: f.name, text: new TextDecoder('utf-16le').decode(v) };
      }
      return { name: f.name, text: new TextDecoder('utf-8').decode(u) };
    });
  }
  function acceptOf(exts) {
    if (!Array.isArray(exts) || !exts.length || exts.includes('*')) return '';
    return exts.map(e => '.' + String(e).replace(/^\./, '')).join(',');
  }
  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; }
    return t;
  })();
  function crc32(u8) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function zipStore(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let offset = 0;
    const now = new Date();
    const time = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((Math.floor(now.getSeconds() / 2)) & 31);
    const date = (((Math.max(1980, now.getFullYear()) - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);
    for (const f of files) {
      const name = String(f.name || 'file').split('/').filter(x => x && x !== '.' && x !== '..').join('/') || 'file';
      const nameBytes = enc.encode(name);
      const data = f.b64 != null ? bytesOfB64(f.b64) : enc.encode(String(f.text == null ? '' : f.text));
      const crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
      lh.setUint16(26, nameBytes.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), nameBytes, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true); ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, nameBytes.length, true); ch.setUint16(30, 0, true); ch.setUint16(32, 0, true);
      ch.setUint16(34, 0, true); ch.setUint16(36, 0, true); ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), nameBytes);
      offset += 30 + nameBytes.length + data.length;
    }
    const cdSize = central.reduce((n, x) => n + x.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(4, 0, true); end.setUint16(6, 0, true);
    end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true); end.setUint16(20, 0, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
  }
  function saveBundle(b) {
    const folder = String((b && b.folder) || 'RoomCurve');
    const blob = zipStore((b && b.files) || []);
    return download(folder + '.zip', blob) ? folder + '.zip' : null;
  }

  /* ---------- appunti (con riserva per HTTP senza contesto sicuro) / clipboard (fallback for HTTP without secure context) ---------- */
  async function clipboardWriteText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
    try {
      const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;left:-9999px';
      document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok;
    } catch (e) { return false; }
  }
  async function clipboardReadText() {
    try { return await navigator.clipboard.readText(); } catch (e) { return ''; }
  }
  async function copyImage(d) {
    try {
      const m = /^data:image\/png;base64,(.+)$/.exec(String(d || '')); if (!m) return false;
      const blob = new Blob([bytesOfB64(m[1])], { type: 'image/png' });
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    } catch (e) { return false; }
  }

  let lang = boot.lang || 'it';
  try { lang = localStorage.getItem('rc-lang') || lang; } catch (e) {}

  window.cabina = {
    lang,
    engine: o => invoke('engine-cmd', o),
    loadCfg: () => invoke('cfg-load'),
    restoreCfg: () => invoke('cfg-restore'),
    saveCfg: s => invoke('cfg-save', s),
    backupCfg: tag => invoke('cfg-backup', tag),
    saveBlob: (n, t) => invoke('blob-save', n, t),
    loadBlob: n => invoke('blob-load', n),
    saveText: async (n, t) => download(n, new Blob([String(t == null ? '' : t)], { type: 'text/plain;charset=utf-8' })) ? n : null,
    saveImage: async (n, d) => {
      const m = /^data:image\/png;base64,(.+)$/.exec(String(d || '')); if (!m) return false;
      return download(n, new Blob([bytesOfB64(m[1])], { type: 'image/png' })) ? n : false;
    },
    openText: exts => pickFiles({ accept: acceptOf(exts) }, files => readTextFile(files[0])),
    openWavs: () => pickFiles({ accept: '.wav,audio/wav', multiple: true }, files =>
      Promise.all(files.slice(0, 64).map(f => f.arrayBuffer().then(b => ({ name: f.name, b64: b64OfBytes(new Uint8Array(b)) }))))),
    openMdat: () => pickFiles({ accept: '.mdat' }, files => {
      const f = files[0];
      if (f.size > 1024 * 1024 * 1024) return { name: f.name, error: 'too-big' };
      return f.arrayBuffer().then(b => ({ name: f.name, data: new Uint8Array(b) }));
    }),
    saveBundle,
    log: l => invoke('log', l),
    openLogs: async () => {
      try {
        const logs = await invoke('logs-read', 3);
        const text = (logs || []).map(x => '===== ' + x.file + ' =====\n' + x.text).join('\n\n');
        return download('roomcurve-logs.txt', new Blob([text], { type: 'text/plain;charset=utf-8' }));
      } catch (e) { return false; }
    },
    setLogin: () => true,
    getLogin: () => false,
    appInfo: () => invoke('app-info'),
    openSound: () => true,
    openSoundCpl: () => false,
    openUrl: u => { if (/^https?:\/\//i.test(String(u || ''))) window.open(String(u), '_blank', 'noopener,noreferrer'); return true; },
    copyImage,
    clipboardReadText,
    clipboardWriteText,
    quit: () => send('quit'),
    installVbcable: () => Promise.resolve(9),
    vbcableStatus: () => Promise.resolve('na'),
    rewReq: (m, p, b) => invoke('rew-req', m, p, b),
    rewSend: files => invoke('rew-send', files),
    setLang: l => {
      try { localStorage.setItem('rc-lang', l); } catch (e) {}
      send('set-lang', l);
    },
    setTray: () => {},
    readLogs: n => invoke('logs-read', n),
    updateDownload: () => Promise.resolve({ ok: false, msg: 'Aggiornamenti non disponibili in modalità server' }),
    updateInstall: () => Promise.resolve({ ok: false, msg: 'Aggiornamenti non disponibili in modalità server' }),
    updateReady: () => Promise.resolve(null),
    camFind: p => invoke('cam-find', p),
    camStart: (exe, port) => invoke('cam-start', exe, port),
    camStop: () => invoke('cam-stop'),
    camRunning: () => invoke('cam-running'),
    camPick: () => Promise.resolve(null),
    camFiles: f => invoke('cam-files', f),
    remoteSet: () => Promise.resolve({ ok: true, ips: [location.hostname], port: Number(location.port) || (location.protocol === 'https:' ? 443 : 80) }),
    volumeKeys: () => {},
    showVolume: () => {},
    remoteState: () => {},
    remoteSnapshot: () => {},
    pulseSinks: () => invoke('pulse-sinks'),
    pulseVirtual: d => invoke('pulse-virtual', d),
    aiModels: () => invoke('ai-models'),
    aiChat: req => invoke('ai-chat', req),
    on
  };
})();
