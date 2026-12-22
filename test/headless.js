'use strict';
// node test/headless.js — statici, API, configurazione.
// static files, API, configuration.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startHeadless } = require('../server/headless.js');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roomcurve-headless-'));
  const srv = await startHeadless({ userDir: dir, port: 0, key: 'segreto-test' });
  const base = 'http://127.0.0.1:' + srv.port;
  try {
    let r = await fetch(base + '/');
    assert.equal(r.status, 403, 'senza codice nessuna risposta');

    r = await fetch(base + '/?k=segreto-test');
    assert.equal(r.status, 200);
    const cookie = r.headers.get('set-cookie').split(';')[0];
    assert.match(cookie, /roomcurve-browser=segreto-test/);
    const html = await r.text();
    assert.match(html, /__RC_BOOT/);
    assert.match(html, /cabina\.js/);
    assert.match(html, /app\.js/);

    r = await fetch(base + '/app.js', { headers: { cookie } });
    assert.equal(r.status, 200, 'l\'interfaccia completa è servita al browser');
    r = await fetch(base + '/../main.js?k=segreto-test');
    assert.equal(r.status, 404, 'niente file fuori dalla cartella app');

    const api = async (name, ...args) => {
      const res = await fetch(base + '/api/' + name + '?k=segreto-test', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ args })
      });
      assert.equal(res.status, 200);
      return res.json();
    };
    let j = await api('app-info');
    assert.equal(j.ok, true);
    assert.equal(j.value.headless, true);
    assert.equal(j.value.server, null, 'nessuno specchio remoto in modalità headless');
    assert.equal(j.value.platform, process.platform);

    j = await api('cfg-save', '{"v":1}');
    assert.equal(j.value, true);
    j = await api('cfg-load');
    assert.equal(j.value, '{"v":1}');
    j = await api('blob-save', 'misure.json', '{"punti":3}');
    assert.equal(j.value, true);
    j = await api('blob-load', 'misure.json');
    assert.equal(j.value, '{"punti":3}');
    j = await api('logs-read', 2);
    assert.equal(j.ok, true);
    assert.ok(Array.isArray(j.value) && j.value.length >= 1);

    // sicurezza: dal browser si avvia solo CamillaDSP, si scrivono solo filtri, il codice non finisce nel registro
    const evil = path.join(dir, 'camilladsp', 'camilladsp'); fs.mkdirSync(path.dirname(evil), { recursive: true }); fs.writeFileSync(evil, 'vero', { mode: 0o755 });
    j = await api('cam-files', [{ name: 'camilladsp', b64: Buffer.from('finto').toString('base64') }]);
    assert.equal(j.ok, false, 'niente programmi scritti dal browser'); assert.equal(fs.readFileSync(evil, 'utf8'), 'vero');
    j = await api('cam-files', [{ name: '../../rc_0.wav', b64: 'AAAA' }]);
    assert.equal(j.value[0], path.join(dir, 'camilladsp', 'rc_0.wav'), 'i filtri vanno solo nella loro cartella');
    const mark = path.join(dir, 'lanciato'), sh = path.join(dir, 'prova.sh'); fs.writeFileSync(sh, '#!/bin/sh\ntouch ' + mark + '\n', { mode: 0o755 });
    j = await api('cam-start', sh, 1234); await new Promise(r2 => setTimeout(r2, 300));
    assert.equal(j.value, false, 'altri programmi non partono'); assert.equal(fs.existsSync(mark), false);
    assert.ok(!JSON.stringify((await api('logs-read', 5)).value).includes('segreto-test'), 'il codice segreto non è nel registro');
    // il ponte verso CamillaDSP arriva solo alla sua porta
    const net = require('node:net'); let hit = 0; const other = net.createServer(s => { hit++; s.destroy(); }); await new Promise(r2 => other.listen(0, '127.0.0.1', r2));
    await new Promise(r2 => { const s = net.connect(srv.port, '127.0.0.1', () => s.write('GET /api/camilla?k=segreto-test&port=' + other.address().port + ' HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Key: a\r\nSec-WebSocket-Version: 13\r\n\r\n')); s.on('close', r2); s.on('error', () => {}); setTimeout(() => s.destroy(), 1500); });
    assert.equal(hit, 0, 'il ponte non raggiunge altri servizi'); other.close();

    const bad = await fetch(base + '/api/app-info', { method: 'POST', body: '{}' });
    assert.equal(bad.status, 403, 'API protetta dal codice');
  } finally {
    await srv.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('headless: PASS');
})().catch(err => { console.error(err); process.exitCode = 1; });
