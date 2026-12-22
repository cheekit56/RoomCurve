'use strict';
// node test/headless.js — RoomCurve Server in puro Node (senza Electron/Xvfb): statici, API, configurazione.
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

    const bad = await fetch(base + '/api/app-info', { method: 'POST', body: '{}' });
    assert.equal(bad.status, 403, 'API protetta dal codice');
  } finally {
    await srv.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('headless: PASS');
})().catch(err => { console.error(err); process.exitCode = 1; });
