'use strict';
/* RoomCurve Server - modalità headless in puro Node (senza Electron, senza Xvfb).
   Serve l'interfaccia completa sul browser con lo stesso codice segreto del controllo da browser
   e offre al browser le operazioni di sistema (configurazione, misure, CamillaDSP, PulseAudio, REW, IA).
   RoomCurve Server - pure Node headless mode (no Electron, no Xvfb).
   Serves the full interface to the browser with the same secret code as browser control
   and exposes system operations to the browser (config, measurements, CamillaDSP, PulseAudio, REW, AI). */
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { createBrowserServer } = require('../app/browser-server.js');
const AICore = require('../app/ai-core.js');
const AIOllama = require('../app/ai-ollama.js');
const AIPrompt = require('../app/ai-prompt.js');

const ROOT = path.join(__dirname, '..');
const APP_DIR = path.join(ROOT, 'app');
let VERSION = '';
try { VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || ''; } catch (e) {}

let dataDir = null;
function defaultUserDir() {
  if (process.env.ROOMCURVE_DATA_DIR) return path.resolve(process.env.ROOMCURVE_DATA_DIR);
  const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(base, 'RoomCurve');
}
const userDir = () => dataDir || defaultUserDir();
const cfgFile = () => path.join(userDir(), 'config.json');
const today = () => new Date().toISOString().slice(0, 10);
const isFile = p => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } };

function log(line) {
  const stamp = new Date().toISOString() + ' ' + line;
  try {
    const d = path.join(userDir(), 'registro');
    fs.mkdirSync(d, { recursive: true });
    fs.appendFileSync(path.join(d, 'roomcurve-' + today() + '.log'), stamp + '\r\n');
  } catch (e) {}
  try { process.stdout.write(stamp + '\n'); } catch (e) {}
}
process.stdout.on('error', () => {});   // se chi legge il registro si chiude, il server continua / keep running if the log reader goes away

let LANG = 'en';
function readLang() {
  try {
    const l = fs.readFileSync(path.join(userDir(), 'lingua.txt'), 'utf8').trim();
    if (l === 'it' || l === 'en' || l === 'de') return l;
  } catch (e) {}
  const loc = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || '';
  return /^it/i.test(loc) ? 'it' : /^de/i.test(loc) ? 'de' : 'en';
}
const T = (it, en, de) => LANG === 'en' ? en : LANG === 'de' ? (de || en) : it;

function serverCfg(opts) {
  opts = opts || {};
  const dir = userDir();
  const f = path.join(dir, 'server.json');
  let c = {};
  try { c = JSON.parse(fs.readFileSync(f, 'utf8')) || {}; } catch (e) {}
  const envPort = opts.port != null ? String(opts.port) : process.env.ROOMCURVE_SERVER_PORT;
  const port = envPort === '0' ? 0 : Math.min(65535, Math.max(1024, +envPort || +c.port || 8780));
  let key = String(opts.key || process.env.ROOMCURVE_SERVER_KEY || c.key || '');
  if (key.length < 8) key = crypto.randomBytes(9).toString('base64url').replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, JSON.stringify({ port, key }), { mode: 0o600 }); } catch (e) {}
  return { port, key };
}
const lanIps = () => Object.values(os.networkInterfaces()).flat()
  .filter(a => a && a.family === 'IPv4' && !a.internal).map(a => a.address);

/* ---------- eventi verso tutti i browser collegati (Server-Sent Events) / events to all connected browsers ---------- */
const clients = new Set();
function broadcast(ch, v) {
  const payload = 'data: ' + JSON.stringify({ ch, v }) + '\n\n';
  for (const res of [...clients]) {
    try { res.write(payload); } catch (e) { clients.delete(res); }
  }
}

/* ---------- processi e comandi / processes and commands ---------- */
let quitting = false;
function runCmd(cmd, args) {
  return new Promise(res => {
    let out = '', err = '';
    let p;
    try { p = spawn(cmd, args, { windowsHide: true }); } catch (e) { return res({ code: -1, out: '', err: e.message }); }
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { err += d; });
    p.on('error', e => res({ code: -1, out, err: e.message }));
    p.on('exit', code => res({ code, out, err }));
  });
}

/* ---------- CamillaDSP ---------- */
let cam = null, camWanted = false, camArgs = null, camRestarts = 0;
const camDir = () => path.join(userDir(), 'camilladsp');
const exeName = process.platform === 'win32' ? 'camilladsp.exe' : 'camilladsp';
function camFind(pref) {
  const home = os.homedir();
  const c = [pref, path.join(camDir(), exeName), path.join(home, exeName), path.join(home, 'camilladsp', exeName),
    path.join(home, 'bin', exeName), path.join(home, '.local', 'bin', exeName),
    '/usr/local/bin/camilladsp', '/usr/bin/camilladsp', '/opt/homebrew/bin/camilladsp', '/opt/camilladsp/camilladsp']
    .concat(String(process.env.PATH || '').split(path.delimiter).filter(Boolean).map(d => path.join(d, exeName)));
  return c.find(p => p && isFile(p)) || null;
}
// si avvia solo il programma CamillaDSP: dal browser non deve essere possibile lanciare altro / only CamillaDSP may be started from the browser
const camOk = exe => typeof exe === 'string' && path.isAbsolute(exe) && /^camilladsp[\w.-]*$/i.test(path.basename(exe)) && isFile(exe);
const okPort = p => Number.isInteger(+p) && +p >= 1024 && +p <= 65535 ? +p : 1234;
// il ponte WebSocket arriva solo alla porta di CamillaDSP, non a qualunque servizio del server / the bridge only reaches CamillaDSP's port
function camPort() { if (camArgs) return camArgs[1]; try { return okPort(JSON.parse(cfgLoad() || '{}').cam.port); } catch (e) { return 1234; } }
function camStart(exe, port) {
  port = okPort(port);
  if (!camOk(exe)) { log('[camilladsp] rifiutato: non è CamillaDSP'); broadcast('cam', { ev: 'error', msg: 'CamillaDSP non trovato' }); return false; }
  camStop(); camWanted = true; camArgs = [exe, port];
  try { cam = spawn(exe, ['-w', '-p', String(port), '-a', '127.0.0.1'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { broadcast('cam', { ev: 'error', msg: e.message }); return false; }
  const lg = d => String(d).split(/\r?\n/).filter(Boolean).forEach(l => {
    log('[camilladsp] ' + l.slice(0, 400));
    if (/ERROR|panicked/i.test(l)) broadcast('cam', { ev: 'log', msg: l.slice(0, 300) });
  });
  cam.stdout.on('data', lg); cam.stderr.on('data', lg);
  cam.on('error', e => { log('[camilladsp] ' + e.message); broadcast('cam', { ev: 'error', msg: e.message }); });
  cam.on('exit', code => {
    log('[camilladsp] uscito con codice ' + code); cam = null; broadcast('cam', { ev: 'exit', code });
    if (camWanted && !quitting && camRestarts++ < 20) setTimeout(() => {
      if (camWanted && !cam) { camStart(...camArgs); broadcast('cam', { ev: 'restarted' }); }
    }, 1500);
  });
  log('[camilladsp] avviato ' + exe + ' porta ' + port);
  return true;
}
function camStop() {
  camWanted = false;
  if (cam) { try { cam.kill(); } catch (e) {} cam = null; }
}
function camFiles(files) {
  const d = camDir(); fs.mkdirSync(d, { recursive: true });
  return (files || []).map(f => {
    const name = path.basename(String(f.name));
    if (!/\.(wav|yml|yaml|txt|raw|f32)$/i.test(name)) throw new Error('tipo di file non ammesso');   // solo filtri e configurazioni, mai programmi / filters and configs only
    const p = path.join(d, name);
    fs.writeFileSync(p, Buffer.from(String(f.b64 || ''), 'base64'));
    return p;
  });
}

/* ---------- PulseAudio / PipeWire ---------- */
async function pulseSinks() {
  const r = await runCmd('pactl', ['list', 'short', 'sinks']);
  if (r.code !== 0) return { ok: false, msg: r.err || 'pactl non trovato' };
  const def = (await runCmd('pactl', ['get-default-sink'])).out.trim();
  return {
    ok: true, def,
    sinks: r.out.split('\n').filter(Boolean).map(l => {
      const c = l.split('\t');
      const m = /(\d+)ch\s+(\d+)Hz/.exec(c[3] || '');
      return { name: c[1], ch: m ? +m[1] : 2, rate: m ? +m[2] : 48000 };
    })
  };
}
async function pulseVirtual(makeDefault) {
  const l = await runCmd('pactl', ['list', 'short', 'sinks']);
  if (l.code !== 0) return { ok: false, msg: l.err || 'pactl non trovato' };
  if (!l.out.split('\n').some(x => x.split('\t')[1] === 'roomcurve')) {
    const r = await runCmd('pactl', ['load-module', 'module-null-sink', 'sink_name=roomcurve',
      'sink_properties=device.description=RoomCurve', 'channels=8',
      'channel_map=front-left,front-right,front-center,lfe,rear-left,rear-right,side-left,side-right']);
    if (r.code !== 0) return { ok: false, msg: r.err };
    log('[pulse] creata la scheda virtuale roomcurve');
  }
  if (makeDefault) await runCmd('pactl', ['set-default-sink', 'roomcurve']);
  return { ok: true };
}

/* ---------- configurazione e dati / configuration and data ---------- */
function cfgLoad() {
  try { const s = fs.readFileSync(cfgFile(), 'utf8'); JSON.parse(s); return s; } catch (e) {}
  try {
    const bdir = path.join(userDir(), 'backup');
    const list = fs.readdirSync(bdir).filter(f => /^config-.*\.json$/.test(f)).sort().reverse();
    for (const f of list) {
      try { const s = fs.readFileSync(path.join(bdir, f), 'utf8'); JSON.parse(s); log('[impostazioni] config.json mancante o rovinato: ripreso ' + f); return s; } catch (e) {}
    }
  } catch (e) {}
  return null;
}
function cfgSave(s) {
  try {
    const f = cfgFile(), bdir = path.join(userDir(), 'backup');
    fs.mkdirSync(userDir(), { recursive: true });
    if (fs.existsSync(f)) {
      fs.mkdirSync(bdir, { recursive: true });
      const b = path.join(bdir, 'config-' + today() + '.json');
      if (!fs.existsSync(b)) fs.copyFileSync(f, b);
    }
    fs.writeFileSync(f + '.tmp', String(s)); fs.renameSync(f + '.tmp', f); return true;
  } catch (err) { log('cfg-save ' + err.message); return false; }
}
function cfgBackup(tag) {
  try {
    const f = cfgFile(); if (!fs.existsSync(f)) return false;
    const bdir = path.join(userDir(), 'backup'); fs.mkdirSync(bdir, { recursive: true });
    const b = path.join(bdir, 'config-' + today() + '-' + String(tag || 'copia').replace(/[^a-z0-9-]/gi, '') + '-' + Date.now() + '.json');
    fs.copyFileSync(f, b); return b;
  } catch (err) { log('cfg-backup ' + err.message); return false; }
}
function blobSave(name, text) {
  try {
    const d = path.join(userDir(), 'dati'); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, path.basename(String(name))), String(text)); return true;
  } catch (err) { return false; }
}
function blobLoad(name) {
  try { return fs.readFileSync(path.join(userDir(), 'dati', path.basename(String(name))), 'utf8'); } catch (err) { return null; }
}
function logsRead(n) {
  try {
    const d = path.join(userDir(), 'registro');
    return fs.readdirSync(d).filter(f => f.endsWith('.log')).sort().slice(-Math.min(5, +n || 3)).map(f => {
      const t = fs.readFileSync(path.join(d, f), 'utf8'); return { file: f, text: t.slice(-300000) };
    });
  } catch (err) { return []; }
}

/* ---------- REW (localhost:4735) ---------- */
function rewHttp(method, pth, body) {
  return new Promise(res => {
    const data = body != null ? Buffer.from(JSON.stringify(body)) : null;
    const req = http.request({
      host: '127.0.0.1', port: 4735, path: pth, method,
      headers: Object.assign({ Accept: 'application/json' }, data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}),
      timeout: 60000
    }, r => {
      const ch = []; r.on('data', c => ch.push(c));
      r.on('end', () => {
        const t = Buffer.concat(ch).toString('utf8'); let j = null; try { j = JSON.parse(t); } catch (e) {}
        res({ ok: r.statusCode >= 200 && r.statusCode < 300, status: r.statusCode, json: j, msg: r.statusCode >= 300 ? ((j && (j.message || j.error)) || t.slice(0, 200)) : '' });
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', err => res({ ok: false, status: 0, msg: T("REW non risponde: apri REW e attiva l'API (Preferenze > API > Start server)", 'REW does not answer: open REW and start the API (Preferences > API > Start server)', 'REW antwortet nicht: öffne REW und starte die API (Preferences > API > Start server)') + ' [' + err.code + ']' }));
    if (data) req.write(data); req.end();
  });
}
async function rewSend(files) {
  const dir = path.join(os.tmpdir(), 'RoomCurve-REW', String(Date.now())); fs.mkdirSync(dir, { recursive: true });
  let n = 0;
  for (const f of files || []) {
    const p = path.join(dir, path.basename(String(f.name)));
    fs.writeFileSync(p, Buffer.from(String(f.b64 || ''), 'base64'));
    const r = await rewHttp('POST', '/import/impulse-response', { path: p.replace(/\\/g, '/') });
    if (!r.ok) return { ok: false, n, msg: r.msg || ('REW: errore ' + r.status), dir };
    n++;
  }
  log('[rew] inviate ' + n + ' misure');
  return { ok: true, n, dir };
}

/* ---------- assistente IA locale (Ollama) / local AI assistant ---------- */
function ollamaRequest(method, pathname, body, timeoutMs) {
  return new Promise(resolve => {
    let settled = false, size = 0, requestError = '';
    const chunks = [];
    const finish = result => { if (settled) return; settled = true; resolve(result); };
    const data = body == null ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({
      hostname: '127.0.0.1', port: 11434, path: pathname, method,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {},
      timeout: timeoutMs || 10000
    }, res => {
      res.on('data', chunk => {
        size += chunk.length;
        if (size > 2 * 1024 * 1024) { requestError = 'Risposta del modello troppo grande.'; req.destroy(new Error(requestError)); return; }
        chunks.push(chunk);
      });
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode < 200 || res.statusCode >= 300) {
          let reason = '';
          try { const json = JSON.parse(text); reason = json.error || ''; } catch (e) {}
          finish({ ok: false, error: reason || `Ollama ha risposto con HTTP ${res.statusCode}.` });
          return;
        }
        try { finish({ ok: true, data: JSON.parse(text) }); }
        catch (e) { finish({ ok: false, error: 'Risposta non valida da Ollama.' }); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', err => finish({ ok: false, error: requestError || (err.message === 'timeout'
      ? 'Ollama non ha risposto in tempo. Riprova o scegli un modello più capace.'
      : 'Ollama non è raggiungibile su questo PC. Installalo e avvialo, poi aggiorna i modelli.') }));
    if (data) req.write(data);
    req.end();
  });
}
async function aiModels() {
  const result = await ollamaRequest('GET', '/api/tags');
  if (!result.ok) return result;
  const models = result.data && Array.isArray(result.data.models)
    ? result.data.models.map(x => x && typeof x.name === 'string' ? x.name : '').filter(Boolean) : [];
  return { ok: true, models };
}
async function aiChat(input) {
  if (!input || typeof input !== 'object' || typeof input.model !== 'string' || typeof input.message !== 'string') {
    return { ok: false, error: 'Richiesta IA non valida.' };
  }
  const model = input.model.trim(), message = input.message.trim();
  if (!model || model.length > 200 || !message || message.length > 4000) return { ok: false, error: 'La domanda o il modello selezionato non sono validi.' };
  let context;
  try {
    context = JSON.stringify(input.context == null ? {} : input.context);
    if (context.length > 20000) return { ok: false, error: 'Il contesto da analizzare è troppo grande.' };
  } catch (err) { return { ok: false, error: 'Contesto IA non valido.' }; }
  const tags = await ollamaRequest('GET', '/api/tags');
  if (!tags.ok) return tags;
  const models = tags.data && Array.isArray(tags.data.models) ? tags.data.models.map(x => x && x.name).filter(Boolean) : [];
  if (!models.includes(model)) return { ok: false, error: 'Il modello selezionato non è più disponibile. Aggiorna l’elenco.' };
  const history = Array.isArray(input.history) ? input.history.slice(-2).filter(x =>
    x && (x.role === 'user' || x.role === 'assistant') && typeof x.content === 'string' && x.content.length <= 1000)
    .map(x => ({ role: x.role, content: x.content })) : [];
  try {
    const messages = AIPrompt.buildMessages({ message, context: JSON.parse(context), history, language: input.language });
    const result = await ollamaRequest('POST', '/api/chat', AIOllama.chatRequest(model, messages), AIOllama.CHAT_TIMEOUT_MS);
    if (!result.ok) return result;
    const content = result.data && result.data.message && result.data.message.content;
    if (typeof content !== 'string') return { ok: false, error: 'Il modello non ha restituito una risposta.' };
    return { ok: true, ...AICore.parseResponse(content) };
  } catch (err) {
    return { ok: false, error: 'Il modello ha restituito una risposta non valida o non è riuscito a completare la richiesta. Riprova con una domanda più specifica.' };
  }
}

/* ---------- API per il browser / browser API ---------- */
function makeHandlers() {
  return {
    'engine-cmd': () => false,
    'cfg-load': () => cfgLoad(),
    'cfg-save': s => cfgSave(s),
    'cfg-backup': tag => cfgBackup(tag),
    'cfg-restore': () => false,
    'blob-save': (n, t) => blobSave(n, t),
    'blob-load': n => blobLoad(n),
    'log': line => { log(String(line)); return true; },
    'logs-read': n => logsRead(n),
    'open-logs': () => path.join(userDir(), 'registro'),
    'set-login': () => true,
    'get-login': () => false,
    'app-info': () => ({
      version: VERSION, prova: false, server: null, headless: true, data: userDir(), engine: false,
      platform: process.platform, arch: process.arch, appimage: false, packageType: 'deb'
    }),
    'open-sound': () => true,
    'open-sound-cpl': () => false,
    'open-url': () => true,
    'cam-find': pref => camFind(pref),
    'cam-start': (exe, port) => camStart(exe, port || 1234),
    'cam-stop': () => { camStop(); return true; },
    'cam-running': () => !!cam,
    'cam-pick': () => null,
    'cam-files': files => camFiles(files),
    'pulse-sinks': () => pulseSinks(),
    'pulse-virtual': makeDefault => pulseVirtual(makeDefault),
    'rew-req': (m, p, b) => rewHttp(m, p, b),
    'rew-send': files => rewSend(files),
    'ai-models': () => aiModels(),
    'ai-chat': input => aiChat(input),
    'get-lang': () => LANG,
    'set-lang': l => {
      if (l !== 'it' && l !== 'en' && l !== 'de') return false;
      LANG = l;
      try { fs.mkdirSync(userDir(), { recursive: true }); fs.writeFileSync(path.join(userDir(), 'lingua.txt'), l); } catch (e) {}
      return true;
    },
    'update-ready': () => null,
    'update-download': () => ({ ok: false, msg: 'Aggiornamenti non disponibili in modalità server' }),
    'update-install': () => ({ ok: false, msg: 'Aggiornamenti non disponibili in modalità server' }),
    'vbcable-status': () => 'na',
    'install-vbcable': () => 9,
    'remote-set': () => ({ ok: false, msg: 'Il controllo da browser è già attivo su questo indirizzo' }),
    'remote-snapshot': () => true
  };
}

function sendJson(res, status, value, headers) {
  res.writeHead(status, { ...(headers || {}), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

/* ---------- proxy WebSocket per CamillaDSP (127.0.0.1:porta, senza esporlo sulla rete) / WebSocket proxy for CamillaDSP ---------- */
function proxyCamilla(req, socket, head, u) {
  if (u.pathname !== '/api/camilla' && u.pathname !== '/camilla') { socket.destroy(); return; }
  const port = okPort(u.searchParams.get('port'));
  if (port !== camPort()) { socket.destroy(); return; }
  const headers = Object.assign({}, req.headers, { host: '127.0.0.1:' + port }); delete headers.cookie; delete headers['x-roomcurve-key'];
  const up = http.request({ host: '127.0.0.1', port, path: '/', method: req.method || 'GET', headers });
  up.on('upgrade', (res, upSocket, upHead) => {
    let raw = 'HTTP/1.1 ' + res.statusCode + ' ' + (res.statusMessage || 'Switching Protocols') + '\r\n';
    const hh = res.rawHeaders || [];
    for (let i = 0; i + 1 < hh.length; i += 2) raw += hh[i] + ': ' + hh[i + 1] + '\r\n';
    raw += '\r\n';
    try { socket.write(raw); } catch (e) { socket.destroy(); upSocket.destroy(); return; }
    if (upHead && upHead.length) { try { socket.write(upHead); } catch (e) {} }
    if (head && head.length) { try { upSocket.write(head); } catch (e) {} }
    upSocket.pipe(socket); socket.pipe(upSocket);
    const closeBoth = () => { try { upSocket.destroy(); } catch (e) {} try { socket.destroy(); } catch (e) {} };
    socket.on('error', closeBoth); upSocket.on('error', closeBoth);
    socket.on('close', () => { try { upSocket.destroy(); } catch (e) {} });
    upSocket.on('close', () => { try { socket.destroy(); } catch (e) {} });
  });
  up.on('response', res => {
    let raw = 'HTTP/1.1 ' + res.statusCode + ' ' + (res.statusMessage || '') + '\r\n';
    const hh = res.rawHeaders || [];
    for (let i = 0; i + 1 < hh.length; i += 2) raw += hh[i] + ': ' + hh[i + 1] + '\r\n';
    try { socket.write(raw + '\r\n'); } catch (e) { socket.destroy(); return; }
    res.pipe(socket);
    res.on('error', () => socket.destroy());
  });
  up.on('error', () => { try { socket.destroy(); } catch (e) {} });
  up.end();
}

/* ---------- avvio del server headless / headless server startup ---------- */
function startHeadless(opts) {
  opts = opts || {};
  if (opts.userDir) dataDir = path.resolve(opts.userDir);
  LANG = readLang();
  const cfg = serverCfg({ port: opts.port, key: opts.key });
  const key = cfg.key;
  const port = cfg.port;
  const handlers = makeHandlers();

  const handleRequest = (req, res, u, ctx) => {
    if (u.pathname === '/api/events' && req.method === 'GET') {
      res.writeHead(200, {
        ...ctx.headers, 'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, no-transform', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no'
      });
      try { res.write(': roomcurve\n\n'); } catch (e) {}
      clients.add(res);
      const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) {} }, 15000);
      const done = () => { clearInterval(ping); clients.delete(res); };
      req.on('close', done); res.on('close', done); res.on('error', done);
      return true;
    }
    if (u.pathname.startsWith('/api/')) {
      const name = decodeURIComponent(u.pathname.slice(5));
      if (req.method !== 'POST') { res.writeHead(405, ctx.headers); res.end(); return true; }
      const chunks = []; let size = 0, tooBig = false;
      req.on('data', c => { size += c.length; if (size > 64 * 1024 * 1024) { tooBig = true; req.destroy(); } else chunks.push(c); });
      req.on('end', async () => {
        if (tooBig) return;
        let body = {};
        try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
        catch (e) { sendJson(res, 400, { ok: false, error: 'JSON non valido' }, ctx.headers); return; }
        const args = Array.isArray(body && body.args) ? body.args : [];
        const fn = handlers[name];
        if (!fn) { sendJson(res, 404, { ok: false, error: 'comando sconosciuto: ' + name }, ctx.headers); return; }
        try {
          const value = await fn(...args);
          sendJson(res, 200, { ok: true, value }, ctx.headers);
        } catch (e) {
          log('[api] ' + name + ': ' + e.message);
          sendJson(res, 200, { ok: false, error: e.message }, ctx.headers);
        }
      });
      return true;
    }
    return false;
  };

  const boot = {
    v: 1, key, lang: LANG, version: VERSION, platform: process.platform,
    arch: process.arch, data: userDir(), headless: true
  };
  const injectHtml = '<script>window.__RC_BOOT=' + JSON.stringify(boot).replace(/</g, '\\u003c') + ';</script>' +
    '<script src="cabina.js"></script>';

  const srv = createBrowserServer({
    root: APP_DIR, key, fullApp: true, indexFile: 'index.html', injectHtml, log,
    handleRequest,
    handleUpgrade: proxyCamilla
  });
  handlers['quit'] = () => {
    quitting = true; camStop();
    setTimeout(() => { try { srv.close(); } catch (e) {} process.exit(0); }, 100);
    return true;
  };

  return srv.listen(port).then(addr => {
    const p = addr.port || port;
    const ips = lanIps();
    log('[server] RoomCurve Server headless pronto sulla porta ' + p + ' (codice in server.json, solo rete di casa)');
    for (const ip of ips) log('[server] apri http://' + ip + ':' + p + '/?k=CODICE');   // il codice non si scrive nel registro / never log the code
    return {
      port: p, key, ips,
      server: srv,
      close: async () => { camStop(); for (const r of [...clients]) { try { r.end(); } catch (e) {} } clients.clear(); await srv.close(); }
    };
  });
}

function run() {
  startHeadless({}).then(info => {
    const stop = () => { quitting = true; camStop(); info.close().finally(() => process.exit(0)); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  }).catch(err => {
    log('[server] avvio non riuscito: ' + err.message);
    process.exit(1);
  });
}

if (require.main === module) run();
module.exports = { startHeadless, run, userDir, serverCfg, log };
