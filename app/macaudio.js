/* RoomCurve - microfono e suoni di prova della macchina (Raspberry Pi, mini PC) comandati dalla pagina aperta su tablet o telefono.
   Funziona solo con il server leggero e RoomCurve OS. Le funzioni di misura restano le stesse: qui c'è un «orologio» con gli stessi comandi
   dell'audio del browser (createBufferSource, createGain, start…), ma i suoni partono dal server e la registrazione torna da lì (server/machine-audio.js).
   Sul computer normale questo file non fa niente. */
(function () {
  'use strict';
  const FS = 48000, B = () => window.__RC_BOOT, on = () => !!(B() && B().headless), X = () => window.cabina, CAL = () => window.CinemaCal;
  let ses = null, off = null, job = null, cur = null, timer = null, noiseCh = -1;
  const is = id => /^mac:/.test(String(id || ''));
  const b64 = f => { const u = new Uint8Array(f.buffer, f.byteOffset, f.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
  async function mics() { if (!on()) return []; try { return (await X().mac('mac-mics')).map(m => ({ kind: 'audioinput', deviceId: 'mac:' + m.name, label: m.label, mac: true })); } catch (e) { return []; } }

  // «orologio» a campioni interi: così ogni partenza cade su un campione preciso anche sul server
  const T0 = performance.now(), sink = { mac: true, numberOfInputs: 8, connect() {}, disconnect() {} };
  const ctx = {
    mac: true, sampleRate: FS, destination: { channelCount: 6, channelInterpretation: 'discrete' }, get currentTime() { return Math.round((performance.now() - T0) / 1000 * FS) / FS; },
    createBuffer(n, len) { const d = Array.from({ length: n }, () => new Float32Array(len)); return { length: len, sampleRate: FS, numberOfChannels: n, getChannelData: k => d[k] }; },
    createChannelMerger: () => sink, resume: async () => {}, close: async () => {},
    createGain() { return { gain: { value: 1 }, connect(to, o, ch) { this.ch = ch | 0; }, disconnect() {} }; },
    createBufferSource() { return { buffer: null, connect(g) { this.g = g; }, disconnect() {}, start(t) { if (job) job.add(this, t); }, stop() { if (job && job.sent && !job.over && job.items.some(x => x.s === this)) { job.over = true; X().mac('mac-cancel').catch(() => {}); } } }; }
  };
  // quando arriva il primo suono nella registrazione: da lì in poi la distanza tra i due contatori resta fissa finché microfono e uscita sono aperti
  function lagOf(x, items) {
    const t0 = Math.min(...items.map(i => i.t)), first = items.filter(i => i.t === t0), d = first[0].d;
    if (first.length > 1 || d.length > FS * 3.5) { const w = 480, e = i => { let s = 0; for (let j = i; j < i + w; j++) s += x[j] * x[j]; return s / w; }; let n = 1e-12; for (let i = 0; i < 9600; i += w) n = Math.max(n, e(i)); for (let i = 9600; i < Math.min(x.length - w, FS * 3); i += w) if (e(i) > n * 10) return i; return null; }
    const seg = x.subarray(0, Math.min(x.length, d.length + Math.round(FS * 2.6))), ir = CAL().deconvolve(seg, d, FS).subarray(0, Math.round(FS * 2.4)), o = CAL().onset(ir, FS); let s = 0; for (const v of ir) s += v * v; return o.amp > 12 * Math.sqrt(s / ir.length) ? o.onset : null;
  }
  function begin() {
    if (job && !job.over) { job.over = true; X().mac('mac-cancel').catch(() => {}); }
    let ok, no, st; const p = new Promise((a, b) => { ok = a; no = b; }); p.catch(() => {});
    const me = job = { items: [], sent: false, over: false, add(s, t) { me.items.push({ s, d: s.buffer.getChannelData(0), ch: s.g.ch, g: s.g.gain.value, t }); clearTimeout(st); st = setTimeout(send, 20); } };
    async function send() {
      me.sent = true; const bufs = [], ix = new Map(), tb = Math.min(...me.items.map(i => i.t)); for (const i of me.items) if (!ix.has(i.d)) { ix.set(i.d, bufs.length); bufs.push(b64(i.d)); }
      try {
        const secs = Math.max(...me.items.map(i => i.t - tb + i.d.length / FS)) + 1.2, r = await X().mac('mac-job', { secs, bufs, items: me.items.map(i => ({ b: ix.get(i.d), ch: i.ch, g: i.g, t: i.t - tb })) });
        const raw = new Float32Array(await X().macTake(r.id)), n = r.ch, N = raw.length / n, all = Array.from({ length: n }, () => new Float32Array(N)); for (let i = 0, q = 0; i < N; i++) for (let k = 0; k < n; k++) all[k][i] = raw[q++];
        if (r.ses !== ses) { ses = r.ses; off = null; }
        const pow = a => { let s = 0; for (const v of a) s += v * v; return s; }, best = all.reduce((a, c) => pow(c) > pow(a) * 1.5 ? c : a); let O = off;
        if (O == null) { const L = lagOf(best, me.items); if (L != null) O = off = r.r0 + L - Math.round(0.03 * FS) - r.base; else O = r.r0 - r.base + Math.round(0.55 * FS); }
        me.over = true; const ch = cur ? Math.min(cur.ch || 0, n - 1) : 0; ok({ data: all[ch], first: Math.round(tb * FS) - r.base - O + r.r0, all: n > 1 ? all : null, gap: false });
      } catch (e) { me.over = true; no(e); }
    }
    return { end: () => p, stop: async () => { clearTimeout(st); if (me.sent && !me.over) { me.over = true; await X().mac('mac-cancel').catch(() => {}); } } };
  }
  async function open(m, i) {
    const inf = await X().mac('mac-open', m.deviceId.slice(4)); if (!inf) throw new Error('microfono della macchina non disponibile'); if (inf.id !== ses) { ses = inf.id; off = null; }
    ctx.destination.channelCount = inf.outCh; const ans = Array.from({ length: inf.inCh }, () => ({ mac: true, last: { rms: -150, peak: -150 } })), st = { active: true, getTracks: () => [{ stop: () => close() }] };
    const mk = { i, mac: true, stream: st, src: { disconnect() {} }, node: { port: { postMessage() {} }, disconnect() {} }, ans, an: ans[0] }; cur = mk; clearInterval(timer); let wait = false;
    timer = setInterval(async () => { if (wait) return; wait = true; try { const l = await X().mac('mac-level'); if (l) l.forEach((v, k) => { if (ans[k]) ans[k].last = v; }); else st.active = false; } catch (e) { st.active = false; } wait = false; }, 200); return mk;
  }
  function close() { clearInterval(timer); if (cur) cur.stream.active = false; cur = null; X().mac('mac-close').catch(() => {}); }
  // rumore per i livelli: stesso colore del rumore normale (sub fino a 100 Hz, casse tra i medi), senza filtri del browser
  const made = {}; function noise(ch, g) {
    const sub = ch === 3; if (!made[sub]) { const n = FS * 6, d = new Float32Array(n), D = window.CinemaDSP; let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; a = .99765 * a + w * .099046; b = .963 * b + w * .2965164; c = .57 * c + w * 1.0526913; d[i] = a + b + c + w * .1848; }
      let s = 0; for (const v of d) s += v * v; const k = 0.5 / Math.sqrt(s / n); const w = 2 * Math.PI * (sub ? 100 : 1000) / FS, sn = Math.sin(w), cs = Math.cos(w), al = sub ? sn / (2 * Math.pow(10, 1 / 20)) : sn / 0.5, A0 = 1 + al, co = sub ? [(1 - cs) / 2 / A0, (1 - cs) / A0, (1 - cs) / 2 / A0, -2 * cs / A0, (1 - al) / A0] : [al / A0, 0, -al / A0, -2 * cs / A0, (1 - al) / A0];
      let z1 = 0, z2 = 0; for (let i = 0; i < n; i++) { const x = d[i] * k, y = co[0] * x + z1; z1 = co[1] * x - co[3] * y + z2; z2 = co[2] * x - co[4] * y; d[i] = y; } const m = 960; for (let i = 0; i < m; i++) { const q = i / m; d[n - m + i] = d[n - m + i] * Math.cos(q * Math.PI / 2) + d[i] * Math.sin(q * Math.PI / 2); } made[sub] = b64(d.slice(m)); }
    noiseCh = ch; X().mac('mac-noise', made[sub], window.__app.wch(ctx, ch), g).catch(() => {});
    let gv = g; return { src: { stop() { X().mac('mac-gain', 0).catch(() => {}); }, disconnect() {} }, g: { gain: { get value() { return gv; }, set value(v) { gv = v; X().mac('mac-gain', v).catch(() => {}); } } }, ch };
  }
  window.RCMac = { fresh() { off = null; }, on, is, mics, open, begin, ctx, sink, noise };
})();
