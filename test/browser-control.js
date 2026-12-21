'use strict';
// node test/browser-control.js — server/auth/azioni del controllo completo da browser, senza Electron.
const assert = require('node:assert/strict');
const path = require('node:path');
const { createBrowserServer, isPrivateAddress, cleanAction } = require('../app/browser-server.js');

(async () => {
  assert.equal(isPrivateAddress('192.168.1.20'), true);
  assert.equal(isPrivateAddress('10.0.0.4'), true);
  assert.equal(isPrivateAddress('172.20.1.2'), true);
  assert.equal(isPrivateAddress('8.8.8.8'), false);
  assert.equal(isPrivateAddress('::ffff:192.168.1.2'), true);
  assert.deepEqual(cleanAction({ type: 'click', path: [1, 2] }), { type: 'click', path: [1, 2] });
  assert.equal(cleanAction({ type: 'eval', path: [] }), null);
  assert.equal(cleanAction({ type: 'click', path: ['x'] }), null);
  assert.equal(cleanAction({ type: 'hash', hash: 'javascript:alert(1)' }), null);

  const actions = [];
  const ctl = createBrowserServer({
    root: path.join(__dirname, '..', 'app'), key: 'segreto-test',
    onAction: a => actions.push(a)
  });
  const addr = await ctl.listen(0);
  const base = 'http://127.0.0.1:' + addr.port;
  try {
    let r = await fetch(base + '/');
    assert.equal(r.status, 403, 'senza codice nessuna risposta utile');
    r = await fetch(base + '/?k=sbagliato');
    assert.equal(r.status, 403, 'codice sbagliato respinto');
    r = await fetch(base + '/?k=segreto-test');
    assert.equal(r.status, 200);
    const cookie = r.headers.get('set-cookie');
    assert.match(cookie, /roomcurve-browser=/);
    assert.match(cookie, /HttpOnly/);
    const html = await r.text();
    assert.match(html, /Controllo completo da browser/);
    assert.match(html, /microfono per misurare resta collegato al PC/);

    r = await fetch(base + '/style.css', { headers: { cookie } });
    assert.equal(r.status, 200, 'CSS con cookie segreto');
    r = await fetch(base + '/../main.js?k=segreto-test');
    assert.equal(r.status, 404, 'niente file fuori dalla cartella app');
    r = await fetch(base + '/app.js?k=segreto-test');
    assert.equal(r.status, 404, 'niente sorgenti JS serviti');

    ctl.setSnapshot({ html: '<main>Sinottico</main>', bodyClass: 'simple', hash: '#sinottico' });
    r = await fetch(base + '/api/snapshot?since=0', { headers: { cookie } });
    assert.equal(r.status, 200);
    const snap = await r.json();
    assert.equal(snap.html, '<main>Sinottico</main>');
    assert.equal(snap.seq, 1);

    r = await fetch(base + '/api/action', {
      method: 'POST', headers: { cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'change', path: [0, 3], value: '5.1', checked: true })
    });
    assert.equal(r.status, 200);
    assert.deepEqual(actions, [{ type: 'change', path: [0, 3], value: '5.1', checked: true }]);

    r = await fetch(base + '/api/action', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'click', path: [0] })
    });
    assert.equal(r.status, 403, 'azione senza codice respinta');
    assert.equal(actions.length, 1);
  } finally {
    await ctl.close();
  }
  console.log('PASS controllo completo da browser');
})().catch(err => { console.error(err); process.exitCode = 1; });
