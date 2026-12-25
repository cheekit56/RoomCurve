#!/usr/bin/node
/* RoomCurve OS image: the machine has no screen, so nobody can read the secret code. For 15 minutes after power-on, http://roomcurve.local (port 80)
   opens RoomCurve with the code already filled in, from the home network only. Later it asks to switch the machine off and on: who can do that is at home.
   Senza schermo il codice non si può leggere: per 15 minuti dall'accensione http://roomcurve.local apre RoomCurve già con il codice, solo dalla rete di casa. */
'use strict';
const http = require('http'), fs = require('fs'), net = require('net'), WINDOW = 15 * 60;
const up = () => parseFloat(fs.readFileSync('/proc/uptime', 'utf8'));
const cfg = () => { try { return JSON.parse(fs.readFileSync('/var/lib/roomcurve/server.json', 'utf8')); } catch (e) { return null; } };
const home = a => { a = String(a || '').replace(/^::ffff:/, ''); return net.isIPv4(a) ? /^(10\.|192\.168\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a) : /^(::1$|fe80:|f[cd])/i.test(a); };
const page = (r, code, t) => { r.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...(code === 503 ? { Refresh: '3' } : {}) }); r.end(`<!doctype html><meta name=viewport content="width=device-width"><title>RoomCurve</title><body style="font:18px sans-serif;max-width:32em;margin:3em auto;padding:0 1em">${t}`); };
http.createServer((q, r) => {
  if (!home(q.socket.remoteAddress)) return page(r, 403, 'Home network only / Solo rete di casa');
  const c = cfg(); if (!c || !c.key) return page(r, 503, 'RoomCurve is starting… / RoomCurve si sta avviando…');
  if (up() > WINDOW) return page(r, 403, 'Switch the machine off and on, then open this page within 15 minutes.<p>Spegni e riaccendi la macchina, poi apri questa pagina entro 15 minuti.');
  const h = String(q.headers.host || 'roomcurve.local').replace(/:\d+$/, ''); if (!/^[a-z0-9.\-\[\]:]+$/i.test(h)) return page(r, 400, '?');
  r.writeHead(302, { Location: `http://${h}:${c.port}/?k=${encodeURIComponent(c.key)}`, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); r.end();
}).listen(80);
