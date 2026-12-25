// RoomCurve - collegamento con REW (Room EQ Wizard) ed esportazione dei filtri per altri programmi.
// REW: misure da e verso REW tramite file WAV o tramite l'API locale di REW (localhost:4735, non serve la versione Pro).
// Esportazione: FIR in WAV, Equalizer APO, CamillaDSP, PEQ in formato REW, biquad per miniDSP/SigmaStudio, livelli e ritardi.
(function () {
  'use strict';
  const A = () => window.__app;
  const X = () => window.cabina || {};
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DSP = window.CinemaDSP, CAL = window.CinemaCal;
  const LBL = ['L', 'R', 'C', 'LFE', 'Ls', 'Rs', 'Lr', 'Rr'];
  const NAMES = ['Sinistro', 'Destro', 'Centrale', 'Subwoofer', 'Surround sinistro', 'Surround destro', 'Posteriore sinistro', 'Posteriore destro'];
  const NAMES_EN = ['Left', 'Right', 'Centre', 'Subwoofer', 'Surround left', 'Surround right', 'Rear left', 'Rear right'];
  const APO = ['L', 'R', 'C', 'SUB', 'SL', 'SR', 'RL', 'RR'];

  /* ---------- base64 <-> byte ---------- */
  function abToB64(ab) { const u = new Uint8Array(ab); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
  function b64ToAb(b64) { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }

  /* ---------- WAV ---------- */
  // canali float a 32 bit (formato 3), tutti della stessa lunghezza
  function wavEncode(chs, fs) {
    const nc = chs.length, n = chs[0].length, data = n * nc * 4, ab = new ArrayBuffer(44 + data), v = new DataView(ab);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + data, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 3, true);
    v.setUint16(22, nc, true); v.setUint32(24, fs, true); v.setUint32(28, fs * nc * 4, true); v.setUint16(32, nc * 4, true); v.setUint16(34, 32, true);
    w(36, 'data'); v.setUint32(40, data, true);
    let o = 44; for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) { v.setFloat32(o, chs[c][i] || 0, true); o += 4; }
    return ab;
  }
  function wavDecode(ab) {
    const v = new DataView(ab), tag = o => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
    if (ab.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('non è un file WAV');
    let o = 12, fmt = null, dOff = 0, dLen = 0;
    while (o + 8 <= ab.byteLength) {
      const id = tag(o), len = v.getUint32(o + 4, true);
      if (id === 'fmt ') { let f = v.getUint16(o + 8, true); if (f === 0xFFFE) f = v.getUint16(o + 32, true); fmt = { f, nc: v.getUint16(o + 10, true), fs: v.getUint32(o + 12, true), bits: v.getUint16(o + 22, true) }; }
      if (id === 'data') { dOff = o + 8; dLen = Math.min(len, ab.byteLength - dOff); }
      o += 8 + len + (len & 1);
    }
    if (!fmt || !dOff) throw new Error('WAV senza dati');
    const bps = fmt.bits / 8, n = Math.floor(dLen / (bps * fmt.nc)), chs = Array.from({ length: fmt.nc }, () => new Float32Array(n));
    for (let i = 0; i < n; i++) for (let c = 0; c < fmt.nc; c++) {
      const p = dOff + (i * fmt.nc + c) * bps; let x;
      if (fmt.f === 3) x = bps === 8 ? v.getFloat64(p, true) : v.getFloat32(p, true);
      else if (bps === 2) x = v.getInt16(p, true) / 32768;
      else if (bps === 3) { let t = v.getUint8(p) | (v.getUint8(p + 1) << 8) | (v.getInt8(p + 2) << 16); x = t / 8388608; }
      else if (bps === 4) x = v.getInt32(p, true) / 2147483648;
      else x = (v.getUint8(p) - 128) / 128;
      chs[c][i] = x;
    }
    return { fs: fmt.fs, chs };
  }

  /* ---------- filtri ---------- */
  function biquadRun(c, x) { const [b0, b1, b2, , a1, a2] = c; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; }
  function peqImpulse(peq, fs, n) { let h = new Float32Array(n); h[0] = 1; for (const f of (peq || []).filter(f => f.on !== false)) h = biquadRun(DSP.biquadCoefs(f.type, f.f, f.q, f.g || 0, fs), h); return h; }
  // FIR completo di un canale: filtro + livello + ritardo + polarità (pronto per la convoluzione)
  function fullFir(r, fs, mode) {
    const base = mode === 'peq' || !r.fir ? peqImpulse(r.peq, fs, 16384) : Float32Array.from(r.fir);
    const d = Math.round((r.delay || 0) / 1000 * fs), g = Math.pow(10, (r.trim || 0) / 20) * (r.inv ? -1 : 1), h = new Float32Array(d + base.length);
    for (let i = 0; i < base.length; i++) h[d + i] = base[i] * g;
    return h;
  }
  const fx = (v, n) => (Math.round(v * Math.pow(10, n)) / Math.pow(10, n)).toFixed(n);
  const REWTYPE = { peaking: 'PK', lowshelf: 'LS', highshelf: 'HS', lowshelfq: 'LSC', highshelfq: 'HSC', lowpass: 'LP', highpass: 'HP', notch: 'NO' };
  function rewLine(f, i) {
    const t = REWTYPE[f.type] || 'PK', pad = s => (s + '        ').slice(0, 8);
    if (t === 'PK' || t === 'LSC' || t === 'HSC') return `Filter ${String(i + 1).padStart(2)}: ON  ${pad(t)} Fc ${fx(f.f, 1).padStart(7)} Hz  Gain ${fx(f.g, 1).padStart(5)} dB  Q ${fx(f.q, 3).padStart(6)}`;
    if (t === 'LS' || t === 'HS') return `Filter ${String(i + 1).padStart(2)}: ON  ${pad(t)} Fc ${fx(f.f, 1).padStart(7)} Hz  Gain ${fx(f.g, 1).padStart(5)} dB`;
    return `Filter ${String(i + 1).padStart(2)}: ON  ${pad(t)} Fc ${fx(f.f, 1).padStart(7)} Hz`;
  }
  function miniDsp(peq, fs) {
    const on = (peq || []).filter(f => f.on !== false); if (!on.length) return '# nessun filtro / no filters\n';
    return on.map((f, i) => { const c = DSP.biquadCoefs(f.type, f.f, f.q, f.g || 0, fs); return `biquad${i + 1},\nb0=${c[0].toPrecision(15)},\nb1=${c[1].toPrecision(15)},\nb2=${c[2].toPrecision(15)},\na1=${(-c[4]).toPrecision(15)},\na2=${(-c[5]).toPrecision(15)}${i < on.length - 1 ? ',' : ''}`; }).join('\n') + '\n';
  }
  // ADAU170x SigmaDSP parameters use signed 5.23 values in 32-bit words. SigmaStudio
  // biquad feedback coefficients have the opposite sign from DSP.biquadCoefs().
  function sigmaHex(v) {
    if (!Number.isFinite(v) || v < -16 || v >= 16) throw new RangeError('coefficiente fuori dal formato SigmaDSP 5.23');
    const q = Math.round(v * 0x800000);
    if (q < -0x8000000 || q > 0x7FFFFFF) throw new RangeError('coefficiente fuori dal formato SigmaDSP 5.23');
    return '0x' + (q >>> 0).toString(16).toUpperCase().padStart(8, '0');
  }
  function sigmaBiquad(c) {
    return [c[0], c[1], c[2], -c[4], -c[5]].map(sigmaHex);
  }
  function sigmaHeadroom(peq, fs, level) {
    const top = Math.min(20000, fs / 2 - 1), freqs = Array.from({ length: 1025 }, (_, i) => 10 * Math.pow(top / 10, i / 1024));
    for (const f of (peq || []).filter(f => f.on !== false)) if (f.f >= 10 && f.f <= top) freqs.push(f.f);
    const peak = Math.max(0, ...DSP.peqResponse(peq, freqs, fs));
    return Math.max(0, peak + (Number(level) || 0)) + 3;
  }
  function sigmaStudioText(peq, fs, k, channel, info) {
    const on = (peq || []).filter(f => f.on !== false), lines = [
      `# IMPORTANT: Coefficients are valid ONLY at ${fs} Hz. Recalculate for any other DSP sample rate.`,
      '# RoomCurve - SigmaStudio / ADAU biquad parameters',
      `# Channel: ${LBL[k]} (${NAMES_EN[k]} / ${NAMES[k]})`,
      `# Sample rate: ${fs} Hz`,
      `# Number of sections: ${on.length}`,
      `# Channel delay: ${fx(channel.delay || 0, 2)} ms / ${Math.round((channel.delay || 0) * fs / 1000)} samples (nearest sample)`,
      `# Channel level: ${fx(channel.trim || 0, 1)} dB`,
      `# Crossover: ${(() => { const x = info.xoverOf ? info.xoverOf(k) : info.xover; return typeof x === 'number' ? fx(x, 1) + ' Hz' : 'none'; })()}`,
      `# Suggested input attenuation: at least ${fx(sigmaHeadroom(on, fs, channel.trim), 1)} dB (estimated PEQ boost + 3 dB safety margin).`,
      '# Estimate covers this channel PEQ and level only; source peaks and other processing may need more headroom.',
      '# Target: ADAU170x SigmaDSP, signed 5.23 Q23 in 32-bit two\'s-complement hexadecimal',
      '# ADAU recurrence: y=b0*x+b1*x1+b2*x2+a1*y1+a2*y2; a1/a2 = negative normalized denominator terms.',
      '# Use Filters > Second Order > Single Precision > 1/2/N Ch > General (2nd order).',
      '# Not compatible with SigmaDSP families or projects using another fixed-point format.',
      '# Manual parameter sheet; not a native SigmaStudio project/XML import.',
      ...(info.mode !== 'peq' ? ['# FIR/mixed calibration: this file contains a PEQ approximation only; original FIR filters are not included.'] : []),
      ''
    ];
    on.forEach((f, i) => {
      const c = DSP.biquadCoefs(f.type, f.f, f.q, f.g || 0, fs);
      lines.push(`[Section ${i + 1}]`);
      const fields = [['b0', c[0]], ['b1', c[1]], ['b2', c[2]], ['a1', -c[4]], ['a2', -c[5]]];
      for (const [name, value] of fields) {
        try { lines.push(`${name}=${sigmaHex(value)}`); }
        catch (err) { throw new RangeError(`SigmaStudio ${LBL[k]} sezione ${i + 1} ${name}: ${err.message}`); }
      }
      lines.push('');
    });
    return lines.join('\n');
  }
  function sigmaStudioFiles(R, info, ks, dir) {
    const peqOf = k => info.mode === 'peq' ? R.ch[k].peq : info.peqAlt(k), root = dir ? dir + '/' : '';
    const files = ks.map(k => ({ name: `${root}${LBL[k]}.txt`, text: sigmaStudioText(peqOf(k), R.fs, k, R.ch[k], info) }));
    files.push({ name: `${root}LEGGIMI.txt`, text: sigmaReadme(info.mode) });
    return files;
  }
  function sigmaReadme(mode) {
    const firNote = mode === 'peq' ? '' : '\nModo FIR/misto: viene esportata solo un’approssimazione PEQ; i filtri FIR originali non sono inclusi.\nFIR/mixed mode: only a PEQ approximation is exported; the original FIR filters are not included.\n';
    return `RoomCurve - SIGMASTUDIO / ADAU170x\n\nITALIANO\nUn file per canale, con le sezioni biquad in cascata e i coefficienti 5.23 esadecimali alla frequenza di campionamento della calibrazione. Inserisci i cinque valori in un blocco SigmaStudio Filters > Second Order > Single Precision > General (2nd order) per ogni sezione, nell'ordine indicato nel file. I coefficienti a1 e a2 sono negati rispetto ai coefficienti del denominatore normalizzato RoomCurve: così rispettano la ricorrenza ADAU con segno positivo sui campioni d’uscita precedenti.\nI coefficienti valgono SOLO al sample rate indicato in ogni scheda: se il DSP usa un’altra frequenza, i filtri devono essere ricalcolati.\nFormato supportato: ADAU170x SigmaDSP 5.23. Non usare questi valori con famiglie o progetti SigmaDSP configurati per altri formati fixed-point.\nRitardo e livello sono riportati come riferimento da impostare a mano. Il crossover è indicato se configurato. La stima di headroom considera la risposta PEQ e il livello del canale, più 3 dB di margine; picchi del programma e altre elaborazioni possono richiederne di più.\nQuesta è una scheda di parametri da copiare nei blocchi: non è un progetto SigmaStudio né un file XML importabile, perché il formato nativo dipende dal progetto e dalla versione.\nSono esportati solo i filtri PEQ; livelli, ritardi, polarità, FIR e gestione dei bassi non sono inclusi nei coefficienti.\n${firNote}\nENGLISH\nOne file per channel, with cascaded biquad sections and 5.23 hexadecimal coefficients at the calibration sample rate. Enter the five values into one SigmaStudio Filters > Second Order > Single Precision > General (2nd order) block per section, in the order shown in the file. a1 and a2 are negated relative to RoomCurve's normalized denominator coefficients, matching the ADAU recurrence with positive feedback terms.\nCoefficients are valid ONLY at the sample rate shown in each sheet; recalculate the filters if the DSP uses another sample rate.\nSupported format: ADAU170x SigmaDSP 5.23. Do not use these values with SigmaDSP families or projects configured for other fixed-point formats.\nDelay and level are shown as values to set manually. A crossover is shown when configured. The headroom estimate uses the PEQ response and channel level plus 3 dB safety margin; program peaks and other processing may need more.\nThis is a parameter sheet for manual entry, not a SigmaStudio project or importable XML file; native formats depend on the target project and version.\nOnly PEQ filters are exported; levels, delays, polarity, FIR, and bass management are not encoded in the coefficients.\n${firNote}`;
  }

  /* ---------- esportazione dei filtri ---------- */
  // R: risultato del calcolo della calibrazione (calui compute()), info: {mode, target, peqAlt(k), xover}

  /* ---------- esportazioni aggiuntive: PEQ generico, curva obiettivo, pacchetto Roon ---------- */
  // PEQ generico: .txt leggibile e .csv (internazionale: virgola + punto; Excel italiano: punto e virgola + virgola)
  function peqGeneric(R, ks, peqOf, date) {
    const TY = { peaking: 'PK', lowshelf: 'LS', highshelf: 'HS', lowshelfq: 'LSC', highshelfq: 'HSC', lowpass: 'LP', highpass: 'HP', notch: 'NO' };
    let txt = `RoomCurve - PEQ (${date})\nFormato / format: canale, filtro, tipo, frequenza Hz, guadagno dB, Q\nLivello e ritardo vanno impostati a parte / set level and delay separately.\n`;
    const rows = [];
    for (const k of ks) {
      const r = R.ch[k], p = peqOf(k).filter(f => f.on !== false);
      txt += `\n[${LBL[k]}] ${NAMES_EN[k]} · level ${fx(r.trim || 0, 1)} dB · delay ${fx(r.delay || 0, 2)} ms${r.inv ? ' · polarity inverted' : ''}\n`;
      p.forEach((f, i) => { txt += `  ${String(i + 1).padStart(2)}  ${(TY[f.type] || 'PK').padEnd(3)} ${fx(f.f, 1).padStart(8)} Hz  ${fx(f.g || 0, 2).padStart(7)} dB  Q ${fx(f.q || 0.707, 3)}\n`; rows.push([LBL[k], i + 1, TY[f.type] || 'PK', f.f, f.g || 0, f.q || 0.707, r.trim || 0, r.delay || 0]); });
    }
    const head = ['channel', 'filter', 'type', 'freq_hz', 'gain_db', 'q', 'channel_level_db', 'channel_delay_ms'];
    const num = (v, n) => fx(v, n);
    const csv = [head.join(',')].concat(rows.map(r => [r[0], r[1], r[2], num(r[3], 1), num(r[4], 2), num(r[5], 3), num(r[6], 1), num(r[7], 2)].join(','))).join('\n') + '\n';
    const csvIt = [head.join(';')].concat(rows.map(r => [r[0], r[1], r[2], num(r[3], 1), num(r[4], 2), num(r[5], 3), num(r[6], 1), num(r[7], 2)].map(v => String(v).replace('.', ',')).join(';'))).join('\n') + '\n';
    return [{ name: 'PEQ generico - generic/RoomCurve-PEQ.txt', text: txt }, { name: 'PEQ generico - generic/RoomCurve-PEQ.csv', text: csv }, { name: 'PEQ generico - generic/RoomCurve-PEQ (Excel IT).csv', text: csvIt }];
  }
  // curva obiettivo: frequenza e livello, normalizzata a 0 dB a 1 kHz, a 1/6 d'ottava (formato a punti accettato da altri programmi)
  function targetCurveText(R, info) {
    const k = R.ch[0] ? 0 : Number(Object.keys(R.ch)[0]), r = R.ch[k], G = (window.CinemaCal || {}).GRID;
    if (!r || !r.target || !G) return null;
    const at = f => { let i = G.findIndex(x => x >= f); if (i < 0) i = G.length - 1; if (i < 1) i = 1; const a = G[i - 1], b = G[i], t = (Math.log(f) - Math.log(a)) / (Math.log(b) - Math.log(a)); return r.target[i - 1] + (r.target[i] - r.target[i - 1]) * Math.max(0, Math.min(1, t)); };
    const ref = at(1000), pts = [];
    for (let f = 20; f <= 20000.5; f *= Math.pow(2, 1 / 6)) pts.push([f, at(f) - ref]);
    pts.push([20000, at(20000) - ref]);
    return `NAME\nRoomCurve ${info.target || ''}\nDEVICENAME\nUnnamed\nBREAKPOINTS\n` + pts.map(([f, g]) => `${f.toFixed(5)} ${g.toFixed(5)}`).join('\n') + '\n';
  }
  // ricampiona un FIR (es. 48 kHz -> 44,1 kHz) nel dominio della frequenza: si tiene tutto fino alla Nyquist più bassa
  // FIR portato a un'altra frequenza: lo stesso ricampionatore a sinc del motore (app/dsp.js)
  function resampleFir(h, fs1, fs2) { return window.CinemaDSP.resampleFir(h, fs1, fs2); }
  function pow2(n) { let p = 1; while (p < n) p *= 2; return p; }
  function DSP_FFT(re, im, inv) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]];[im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) { const a = (inv ? 2 : -2) * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a); for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let j = 0; j < len / 2; j++) { const ur = re[i + j], ui = im[i + j], k = i + j + len / 2, vr = re[k] * cr - im[k] * ci, vi = re[k] * ci + im[k] * cr; re[i + j] = ur + vr; im[i + j] = ui + vi; re[k] = ur - vr; im[k] = ui - vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
    if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; } }
  // zip senza compressione (i WAV sono già "pieni"): bastano intestazioni e CRC32
  const CRCT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u) { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRCT[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function makeZip(entries) {
    const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
    for (const e of entries) {
      const name = enc.encode(e.name), data = e.data instanceof Uint8Array ? e.data : new Uint8Array(e.data), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(8, 0, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      cen.push(new Uint8Array(c.buffer), name); off += 30 + name.length + data.length;
    }
    const csz = cen.reduce((a, b) => a + b.length, 0), end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true); end.setUint32(12, csz, true); end.setUint32(16, off, true);
    const all = parts.concat(cen, [new Uint8Array(end.buffer)]), out = new Uint8Array(all.reduce((a, b) => a + b.length, 0)); let p = 0; for (const a of all) { out.set(a, p); p += a.length; } return out;
  }
  // pacchetto per la convoluzione di Roon: un WAV mono per canale e un .cfg per frequenza (44,1 e 48 kHz)
  function roonZip(R, ks, info) {
    const order = [0, 1, 2, 3, 4, 5, 6, 7].filter(k => ks.includes(k)), enc = new TextEncoder(), entries = [], n = order.length;
    for (const rate of [44100, 48000]) {
      let cfg = `${rate} ${n} ${n} 0\n${order.map(() => 0).join(' ')}\n${order.map(() => 0).join(' ')}\n`;
      order.forEach((k, i) => {
        let h = fullFir(R.ch[k], R.fs, info.mode); if (rate !== R.fs) h = resampleFir(h, R.fs, rate);
        const nm = `${LBL[k]}_${rate}.wav`; entries.push({ name: nm, data: new Uint8Array(wavEncode([h], rate)) });
        cfg += `${nm}\n0\n${i}.0\n${i}.0\n`;
      });
      entries.push({ name: `RoomCurve_${rate}.cfg`, data: enc.encode(cfg.replace(/\n/g, '\r\n')) });
    }
    return makeZip(entries);
  }

  // Audyssey (.ady del MultEQ Editor): si modifica SOLO la curva obiettivo personalizzata dei canali, il resto del file resta com'è
  const ADY_ID = { 0: ['FL'], 1: ['FR'], 2: ['C'], 3: ['SW1', 'SW'], 4: ['SLA', 'SL'], 5: ['SRA', 'SR'], 6: ['SBL'], 7: ['SBR'] };
  function adyApply(text, R) {
    const o = JSON.parse(text), list = o && o.detectedChannels;
    if (!Array.isArray(list)) throw new Error('ady');
    const G = (window.CinemaCal || {}).GRID, done = [];
    for (const k of Object.keys(R.ch).map(Number)) {
      const r = R.ch[k], ids = ADY_ID[k]; if (!ids || !r || !r.target || !G) continue;
      const ch = list.find(c => ids.includes(String(c.commandId).toUpperCase())); if (!ch) continue;
      const at = f => { let i = G.findIndex(x => x >= f); if (i < 0) i = G.length - 1; if (i < 1) i = 1; const a = G[i - 1], b = G[i], t = Math.max(0, Math.min(1, (Math.log(f) - Math.log(a)) / (Math.log(b) - Math.log(a)))); return r.target[i - 1] + (r.target[i] - r.target[i - 1]) * t; };
      const ref = at(1000), pts = [], top = k === 3 ? 250 : 20000;
      for (let f = k === 3 ? 10 : 20; f <= top * 1.001; f *= Math.pow(2, 1 / 3)) pts.push(f);
      ch.customTargetCurvePoints = pts.map(f => { const g = at(f) - ref, gs = g.toFixed(3); return `{${f.toFixed(1)}, ${gs === '-0.000' ? '0.000' : gs}}`; });
      done.push(ch.commandId);
    }
    if (!done.length) throw new Error('none');
    return { text: /\n/.test(text.trim()) ? JSON.stringify(o, null, 2) : JSON.stringify(o), channels: done };
  }
  const FIR_RATES = [44100, 48000, 88200, 96000, 176400, 192000];
  const rateName = r => (r % 1000 ? (r / 1000).toFixed(1) : String(r / 1000)) + ' kHz';
  function shortReadme(R, ks, taps, fs) {
    const ms = (taps / fs * 1000).toFixed(1), fmin = Math.round(fs / taps * 3);
    return `RoomCurve · FIR corti a ${taps} taps (${fs} Hz) / short FIRs at ${taps} taps (${fs} Hz)

ITALIANO
Un file per canale, a fase minima, con la stessa correzione d'ampiezza della calibrazione e il livello del canale già dentro.
I ritardi NON sono dentro: impostali nel processore (sotto). Con ${taps} taps il filtro dura ${ms} ms: la correzione resta
precisa sopra circa ${fmin} Hz, sotto diventa più larga (picchi stretti dei bassi corretti solo in parte). Più taps = bassi più precisi,
ma più calcolo per il processore. La correzione di fase della fase mista non entra in un FIR così corto.
Per correggere i singoli driver di una cassa attiva: misura ogni driver come un canale a sé (un'uscita del processore per driver)
e usa il file di quel canale.

ENGLISH
One file per channel, minimum phase, with the same amplitude correction as the calibration and the channel level included.
Delays are NOT included: set them in your processor (below). At ${taps} taps the filter lasts ${ms} ms: the correction stays
accurate above about ${fmin} Hz, below it gets broader (narrow bass peaks only partly corrected). More taps = more accurate bass,
but more processing. The phase correction of the mixed-phase mode does not fit in such a short FIR.
To correct the single drivers of an active speaker: measure each driver as its own channel (one processor output per driver)
and use that channel's file.

${ks.map(k => `${LBL[k]}: livello / level ${(R.ch[k].trim || 0).toFixed(1)} dB · ritardo / delay ${(R.ch[k].delay || 0).toFixed(2)} ms`).join('\n')}
`;
  }
  async function exportFilters(R, info) {
    const fs = R.fs, ks = Object.keys(R.ch).map(Number).sort((a, b) => a - b), files = [], date = new Date().toLocaleString();
    const peqOf = k => info.mode === 'peq' ? R.ch[k].peq : info.peqAlt(k);
    const firs = {};
    for (const k of ks) { firs[k] = fullFir(R.ch[k], fs, info.mode); files.push({ name: `FIR/${LBL[k]}.wav`, b64: abToB64(wavEncode([firs[k]], fs)) }); }
    const n = Math.max(...ks.map(k => firs[k].length)), order = [0, 1, 2, 3, 4, 5, 6, 7].filter(k => ks.includes(k));
    files.push({ name: 'FIR/RoomCurve-multicanale-multichannel.wav', b64: abToB64(wavEncode(order.map(k => { const a = new Float32Array(n); a.set(firs[k]); return a; }), fs)) });
    // FIR corti con i taps scelti (processori poco potenti): fase minima, stessa correzione d'ampiezza; livelli e ritardi a parte (LEGGIMI)
    if (info.taps && ks.some(k => R.ch[k].corr)) {
      const dir = `FIR corti - short/${info.taps} taps`;
      for (const k of ks) { const r = R.ch[k]; if (!r.corr) continue; const h = CAL.shortFir(r.corr, fs, info.taps, r.src && r.src.opts && r.src.opts.low0), g = Math.pow(10, (r.trim || 0) / 20) * (r.inv ? -1 : 1); for (let i = 0; i < h.length; i++) h[i] *= g;
        files.push({ name: `${dir}/${LBL[k]}_${info.taps}taps_${fs}.wav`, b64: abToB64(wavEncode([h], fs)) }); }
      files.push({ name: `${dir}/LEGGIMI - README.txt`, b64: abToB64(new TextEncoder().encode(shortReadme(R, ks, info.taps, fs)).buffer) });
    }
    // FIR pronti per ogni frequenza di campionamento, ricampionati come fa il motore dal vivo (stessa qualità): una cartella per frequenza
    for (const rate of FIR_RATES) {
      const dir = `FIR per frequenza - by sample rate/${rateName(rate)}`, rs = {};
      for (const k of ks) { rs[k] = rate === fs ? firs[k] : resampleFir(firs[k], fs, rate); files.push({ name: `${dir}/${LBL[k]}_${rate}.wav`, b64: abToB64(wavEncode([rs[k]], rate)) }); }
      const m = Math.max(...ks.map(k => rs[k].length));
      files.push({ name: `${dir}/RoomCurve-multicanale-multichannel_${rate}.wav`, b64: abToB64(wavEncode(order.map(k => { const a = new Float32Array(m); a.set(rs[k]); return a; }), rate)) });
    }
    // Equalizer APO
    let apo = `# RoomCurve - Equalizer APO (${date})\n# Convoluzione con i FIR completi (livello, ritardo e polarità già dentro) / full FIR convolution (level, delay, polarity included)\n# Frequenza di campionamento dei FIR / FIR sample rate: ${fs} Hz\n`;
    for (const k of ks) apo += `\nChannel: ${APO[k]}\nConvolution: FIR\\${LBL[k]}.wav\n`;
    files.push({ name: 'EqualizerAPO-FIR.txt', text: apo });
    let apoP = `# RoomCurve - Equalizer APO, solo PEQ / PEQ only (${date})\n`;
    for (const k of ks) { const r = R.ch[k]; apoP += `\nChannel: ${APO[k]}\nPreamp: ${fx(r.trim || 0, 1)} dB\nDelay: ${fx(r.delay || 0, 2)} ms\n` + (r.inv ? `Copy: ${APO[k]}=-1*${APO[k]}\n` : '') + peqOf(k).filter(f => f.on !== false).map((f, i) => rewLine(f, i)).join('\n') + '\n'; }
    files.push({ name: 'EqualizerAPO-PEQ.txt', text: apoP });
    // PEQ in formato REW e biquad miniDSP
    for (const k of ks) {
      const p = peqOf(k).filter(f => f.on !== false);
      files.push({ name: `PEQ/${LBL[k]}.txt`, text: `Filter Settings file\n\nRoom EQ V5.40\nDated: ${date}\n\nNotes: RoomCurve - ${NAMES_EN[k]} / ${NAMES[k]} - level ${fx(R.ch[k].trim || 0, 1)} dB, delay ${fx(R.ch[k].delay || 0, 2)} ms${R.ch[k].inv ? ', inverted polarity' : ''}\n\nEqualiser: Generic\n${p.map((f, i) => rewLine(f, i)).join('\n')}\n` });
      files.push({ name: `miniDSP/48kHz/${LBL[k]}.txt`, text: miniDsp(p, 48000) });
      files.push({ name: `miniDSP/96kHz/${LBL[k]}.txt`, text: miniDsp(p, 96000) });
    }
    files.push(...sigmaStudioFiles(R, info, ks, 'SigmaStudio'));
    files.push(...peqGeneric(R, ks, peqOf, date));
    const tc = targetCurveText(R, info); if (tc) files.push({ name: 'Curva obiettivo - Target curve.txt', text: tc });
    files.push({ name: 'Roon/RoomCurve-Roon.zip', b64: abToB64(roonZip(R, ks, info).buffer) });
    // CamillaDSP
    let cdsp = `# RoomCurve - CamillaDSP (v4), ${date}\n# Completa la sezione devices con le tue schede / fill in devices for your sound cards.\n# I numeri dei canali seguono l'ordine dell'uscita / channel numbers follow the output order: ${order.map((k, i) => i + '=' + LBL[k]).join(', ')}\ndevices:\n  samplerate: ${fs}\n  chunksize: 4096\n  capture: {type: Stdin, channels: ${order.length}, format: F32_LE}\n  playback: {type: Stdout, channels: ${order.length}, format: F32_LE}\nfilters:\n`;
    for (const k of order) cdsp += `  rc_${LBL[k]}:\n    type: Conv\n    parameters:\n      type: Wav\n      filename: FIR/${LBL[k]}.wav\n`;
    cdsp += 'pipeline:\n' + order.map((k, i) => `  - type: Filter\n    channels: [${i}]\n    names: [rc_${LBL[k]}]\n`).join('');
    files.push({ name: 'CamillaDSP.yml', text: cdsp });
    // livelli e ritardi
    const xo = info.xover ? `${info.xover} Hz` : '-';
    let tab = `RoomCurve - livelli, ritardi, polarità / levels, delays, polarity (${date})\nModo / mode: ${info.mode} · Curva / target: ${info.target} · Incrocio sub / sub crossover: ${xo}\n\nCanale      Livello dB  Ritardo ms  Polarità  Diff. dist. cm\n`;
    for (const k of ks) { const r = R.ch[k]; tab += `${(LBL[k] + '          ').slice(0, 12)}${fx(r.trim || 0, 1).padStart(10)}  ${fx(r.delay || 0, 2).padStart(10)}  ${(r.inv ? 'invertita' : 'normale').padEnd(8)}  ${r.dist != null ? String(r.dist).padStart(9) : '        -'}\n`; }
    files.push({ name: 'Livelli e ritardi - Levels and delays.txt', text: tab });
    files.push({ name: 'LEGGIMI - README.txt', text: readme(fs, info) });
    const res = await X().saveBundle({ folder: 'RoomCurve filtri ' + new Date().toISOString().slice(0, 10), files: files.map(f => f.text != null ? { name: f.name, text: f.text.replace(/\r?\n/g, '\r\n') } : f) });
    return res;
  }
  function readme(fs, info) {
    return `RoomCurve - FILTRI PER ALTRI PROGRAMMI / FILTERS FOR OTHER PROGRAMS
====================================================================

ITALIANO
FIR\\*.wav            Un FIR per canale, già con livello, ritardo e polarità (${fs} Hz, float 32 bit).
                      Per JRiver, Roon, HQPlayer, Equalizer APO, CamillaDSP e altri programmi di convoluzione.
                      Raspberry Pi con CamillaDSP: copia CamillaDSP.yml e la cartella FIR nel Pi e completa la sezione devices.
                      La calibrazione si fa su un computer normale: RoomCurve sul Pi non è supportato né provato.
FIR\\RoomCurve-multicanale-multichannel.wav  Gli stessi FIR in un solo file multicanale.
FIR per frequenza - by sample rate\\  Gli stessi FIR pronti a 44,1, 48, 88,2, 96, 176,4 e 192 kHz, una cartella per frequenza
                      (un file per canale e uno multicanale). Usa la cartella con la frequenza a cui lavora il tuo convolutore:
                      i file sono già ricampionati con la stessa qualità che RoomCurve usa dal vivo.
EqualizerAPO-FIR.txt  Copia questa cartella nella cartella config di Equalizer APO e aggiungi a config.txt:
                      Include: <nome cartella>\\EqualizerAPO-FIR.txt
EqualizerAPO-PEQ.txt  Solo filtri parametrici, livelli e ritardi (per chi non vuole la convoluzione).
PEQ\\*.txt             Filtri parametrici nel formato di REW (in REW: EQ > Import filter settings).
miniDSP\\48kHz, 96kHz  Coefficienti biquad per miniDSP (Advanced biquad programming), scegli la frequenza del tuo modello.
SigmaStudio\\*.txt     Coefficienti biquad 5.23 per ADAU, un file per canale, alla frequenza di calibrazione. Inseriscili nei blocchi General (2nd order); non è un file progetto/XML.
CamillaDSP.yml        Configurazione di esempio (convoluzione); completa la sezione devices.
PEQ generico - generic\\  Filtri PEQ in .txt e .csv (canale, filtro, tipo, frequenza, guadagno, Q, livello, ritardo); il file "Excel IT" usa ; e la virgola.
Roon\\RoomCurve-Roon.zip  Pacchetto pronto per Roon: Impostazioni DSP > Convoluzione > carica lo zip. Un WAV per canale e un .cfg per 44,1 e 48 kHz (per le altre frequenze lascia che Roon ricampioni).
Curva obiettivo - Target curve.txt  La curva obiettivo usata (0 dB a 1 kHz), nel formato a punti che altri programmi di correzione accettano come curva personalizzata.
Livelli e ritardi     Tabella da copiare a mano su processori o amplificatori.
Nota: ${info.mode === 'peq' ? 'la calibrazione è in modo PEQ: i FIR sono la risposta degli stessi filtri.' : 'la calibrazione è in modo FIR: i file PEQ sono una versione approssimata con filtri parametrici.'}
La gestione dei bassi (incrocio verso il sub) NON è dentro i FIR: impostala nel tuo processore o programma.
I FIR nella cartella FIR sono a ${fs} Hz (frequenza della calibrazione); per le altre frequenze usa la cartella «FIR per frequenza». Roon e miniDSP restano come sopra.

ENGLISH
FIR\\*.wav            One FIR per channel, level, delay and polarity included (${fs} Hz, 32-bit float).
                      For JRiver, Roon, HQPlayer, Equalizer APO, CamillaDSP and other convolution programs.
                      Raspberry Pi with CamillaDSP: copy CamillaDSP.yml and the FIR folder to the Pi and fill in the devices section.
                      Calibrate on a regular computer: running RoomCurve on the Pi is not supported or tested.
FIR\\RoomCurve-multicanale-multichannel.wav  The same FIRs in one multichannel file.
FIR per frequenza - by sample rate\\  The same FIRs ready at 44.1, 48, 88.2, 96, 176.4 and 192 kHz, one folder per rate
                      (one file per channel and one multichannel file). Use the folder that matches your convolver's rate:
                      they are already resampled with the same quality RoomCurve uses live.
EqualizerAPO-FIR.txt  Copy this folder into Equalizer APO's config folder and add to config.txt:
                      Include: <folder name>\\EqualizerAPO-FIR.txt
EqualizerAPO-PEQ.txt  Parametric filters, levels and delays only (no convolution).
PEQ\\*.txt             Parametric filters in REW format (in REW: EQ > Import filter settings).
miniDSP\\48kHz, 96kHz  Biquad coefficients for miniDSP (Advanced biquad programming): pick your model's sample rate.
SigmaStudio\\*.txt     ADAU 5.23 biquad coefficients, one file per channel, at the calibration sample rate. Enter them in General (2nd order) blocks; this is not a project/XML file.
CamillaDSP.yml        Example configuration (convolution); fill in the devices section.
PEQ generico - generic\\  PEQ filters as .txt and .csv (channel, filter, type, frequency, gain, Q, level, delay); the "Excel IT" file uses ; and decimal commas.
Roon\\RoomCurve-Roon.zip  Ready-made Roon package: DSP settings > Convolution > load the zip. One WAV per channel and a .cfg for 44.1 and 48 kHz (let Roon resample other rates).
Curva obiettivo - Target curve.txt  The target curve used (0 dB at 1 kHz), in the breakpoint format other room-correction programs accept as a custom curve.
Levels and delays     Table to copy by hand into processors or AVRs.
Note: ${info.mode === 'peq' ? 'the calibration is in PEQ mode: the FIRs are the response of the same filters.' : 'the calibration is in FIR mode: the PEQ files are an approximate parametric version.'}
Bass management (crossover to the sub) is NOT inside the FIRs: set it in your processor or program.
The FIRs in the FIR folder are at ${fs} Hz (calibration rate); for other rates use the "FIR per frequenza - by sample rate" folder. Roon and miniDSP stay as above.
`;
  }
  async function exportSigmaStudio(R, info) {
    const ks = Object.keys(R.ch).map(Number).sort((a, b) => a - b);
    const files = sigmaStudioFiles(R, info, ks, '');
    const res = await X().saveBundle({ folder: 'RoomCurve SigmaStudio ' + new Date().toISOString().slice(0, 10), files: files.map(f => ({ name: f.name, text: f.text.replace(/\r?\n/g, '\r\n') })) });
    return res;
  }

  /* ---------- REW: invio delle misure ---------- */
  // M: misure di RoomCurve. Ogni punto e canale diventa un WAV (risposta all'impulso) importato in REW.
  async function sendToRew(M) {
    // provato con REW 5.40: /import/impulse-response-data vuole float a 32 bit big-endian in base64
    const beB64 = h => { const ab = new ArrayBuffer(h.length * 4), v = new DataView(ab); for (let i = 0; i < h.length; i++) v.setFloat32(i * 4, h[i], false); return abToB64(ab); };
    const list = [];
    // i canali di ogni punto tengono i tempi di arrivo relativi (si vedono le differenze di distanza in REW)
    (M.positions || []).forEach((p, i) => { if (!p) return; const arrs = Object.values(p.ch).filter(e => e && e.ir).map(e => e.arr || 0), a0 = Math.min(...arrs);
      for (const k in p.ch) { const e = p.ch[k]; if (!e || !e.ir) continue; const ir = CAL.irDec(e.ir), on = CAL.onset(ir, M.fs).onset, want = Math.round((0.02 + (e.arr || 0) - a0) * M.fs), sh = want - on;
        const h = new Float32Array(Math.max(0, sh) + ir.length); if (sh >= 0) h.set(ir, sh); else h.set(ir.subarray(-sh));
        list.push({ identifier: `RoomCurve P${i + 1} ${LBL[k]}`, h }); } });
    if (!list.length) return { ok: false, msg: 'Nessuna misura da inviare' };
    let n = 0;
    for (const it of list) {
      const r = await X().rewReq('POST', '/import/impulse-response-data', { identifier: it.identifier, startTime: 0, sampleRate: M.fs, applyCal: true, data: beB64(it.h) });
      if (!r || !r.ok) return { ok: false, n, msg: (r && r.msg) || 'REW non risponde' };
      n++;
    }
    return { ok: true, n };
  }

  /* ---------- REW: misure da REW ---------- */
  // canali possibili dal nome, in ordine di preferenza: si sceglie il primo che c'è nell'impianto
  // (es. «BL SL» del CP750 è il surround sinistro in un 5.1, ma il posteriore in un 7.1 con «BL» e «SL» separati)
  function guessChs(name) {
    const s = ' ' + name.toLowerCase().replace(/[_\-.()]/g, ' ') + ' ';
    if (/[a-z]\s*\+\s*[a-z]|\b(somma|sum|tutti|all)\b/.test(s)) return [-1]; // L+R, somme: non sono un canale
    const sn = s.match(/\b(?:sw|sub|subwoofer|lfe)\s*([1-7])\b/); if (sn) return [+sn[1] === 1 ? 3 : 6 + +sn[1]];
    const tests = [[3, /\b(sub|lfe|subwoofer)\b/], [4, /\b(ls|sl|lss|surround left|surround sinistro|left surround)\b/], [5, /\b(rs|sr|rss|surround right|surround destro|right surround)\b/],
      [6, /\b(lrs|sbl|rear left|back left|posteriore sinistro|rl|bl)\b/], [7, /\b(rrs|sbr|rear right|back right|posteriore destro|br)\b/], [2, /\b(c|center|centre|centrale|centro)\b/], [0, /\b(l|left|fl|sinistro|sx)\b/], [1, /\b(r|right|fr|destro|dx)\b/]];
    const out = []; for (const [k, re] of tests) if (re.test(s)) out.push(k);
    if (out.includes(4) && out.includes(6)) out.push(...out.splice(out.indexOf(6), 1)); // «BL SL» → prima SL
    if (out.includes(5) && out.includes(7)) out.push(...out.splice(out.indexOf(7), 1));
    return out.length ? out : [0];
  }
  function guessCh(name) { return guessChs(name)[0]; }
  function pickCh(name, chs) { const c = guessChs(name); if (c[0] === -1) return -1; return c.find(k => chs.includes(k)) ?? chs[0]; }
  // punto dal nome: P01, pos 3, punto 2, MLP… Le date («Oct 16», «16/10/2026») non sono punti
  const MONTHS = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|gen|mag|giu|lug|ago|set|ott|dic)[a-z]*\.?\s*\d{1,2}\b|\b\d{1,2}\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|gen|mag|giu|lug|ago|set|ott|dic)[a-z]*\b|\b\d{1,4}[\/.\-]\d{1,2}[\/.\-]\d{1,4}\b|\b(19|20)\d\d\b|\b\d{1,2}:\d\d(:\d\d)?\b/gi;
  function guessPt(name) {
    const m = name.match(/(?:^|[^a-z])(?:p|pos|posizione|position|punto|point|pt|mlp|#)\s*(\d+)/i); if (m) return Math.max(0, +m[1] - 1);
    const t = name.replace(MONTHS, ' ').replace(/\b(?:sw|sub)\s*\d\b/gi, ' '), n = t.match(/(\d+)(?!.*\d)/);
    return n && +n[1] >= 1 && +n[1] <= 32 ? +n[1] - 1 : 0;
  }
  function decodeRewIr(o) {
    const fs = Math.round(o.sampleRate || (o.sampleInterval ? 1 / o.sampleInterval : 48000)), ab = b64ToAb(o.data || '');
    const n = Math.floor(ab.byteLength / 4), v = new DataView(ab), pick = le => { const a = new Float32Array(n); let ok = true, mx = 0; for (let i = 0; i < n; i++) { const x = v.getFloat32(i * 4, le); if (!isFinite(x)) { ok = false; break; } a[i] = x; mx = Math.max(mx, Math.abs(x)); } return ok && mx > 0 && mx < 1e6 ? a : null; };
    const a = pick(false) || pick(true); if (!a) throw new Error('dati non leggibili');
    return { fs, ir: a, t0: +o.startTime || 0 };
  }
  async function listRew() {
    const r = await X().rewReq('GET', '/measurements');
    if (!r || !r.ok) throw new Error(r && r.msg || 'REW non risponde');
    const j = r.json; let list = [];
    if (Array.isArray(j)) list = j.map((m, i) => ({ id: m.id ?? m.index ?? (i + 1), title: m.title || m.name || ('#' + (i + 1)) }));
    else if (j && typeof j === 'object') list = Object.entries(j).map(([id, m]) => ({ id, title: (m && (m.title || m.name)) || ('#' + id) }));
    return list;
  }
  async function fetchRewIr(id) { const r = await X().rewReq('GET', `/measurements/${encodeURIComponent(id)}/impulse-response?normalised=false`); if (!r || !r.ok) throw new Error(r && r.msg || 'errore'); return decodeRewIr(r.json); }

  // finestra di importazione: elementi {name, fs, ir, t0}
  function importDialog(items, opts) {
    const old = document.getElementById('rewDlg'); if (old) old.remove();
    const nPts = opts.points, nm = opts.pointName;
    const chs = opts.chans.slice();
    if (chs.includes(3)) for (const k of [8, 9, 10, 11, 12, 13]) if (!chs.includes(k)) chs.push(k);
    const sel = items.map(it => pickCh(it.name, chs)), pt = items.map(it => Math.min(nPts - 1, guessPt(it.name)));
    // prima il riassunto di quello che ha riconosciuto; l'elenco completo si apre da solo se c'è qualcosa da scegliere a mano
    const used = [...new Set(sel.filter(k => k >= 0))], nSp = used.filter(k => k !== 3 && k < 8).length, nSu = used.length - nSp, unk = sel.filter(k => k === -1).length;
    const seen = new Set(), dup = items.filter((_, i) => { if (sel[i] < 0) return false; const k = sel[i] + '|' + pt[i]; if (seen.has(k)) return true; seen.add(k); return false; }).length;
    const row = (it, i) => `<div class="rewrow${sel[i] === -1 ? ' unk' : ''}"><span title="${esc(it.name)}">${esc(it.name)}</span>
        <select data-rc="${i}">${chs.map(k => `<option value="${k}"${sel[i] === k ? ' selected' : ''}>${k >= 8 ? 'Sub ' + (k - 6) : k === 3 ? 'LFE · Sub 1' : LBL[k] + ' · ' + esc(NAMES[k])}</option>`).join('')}<option value="-1"${sel[i] === -1 ? ' selected' : ''}>Non importare</option></select>
        <select data-rp="${i}">${Array.from({ length: nPts }, (_, p) => `<option value="${p}"${pt[i] === p ? ' selected' : ''}>Punto ${p + 1} · ${esc(nm(p))}</option>`).join('')}</select></div>`;
    const d = document.createElement('div'); d.id = 'rewDlg'; d.className = 'rewdlg';
    d.innerHTML = `<div class="rewbox"><h3>Importa misure da REW</h3>${opts.info ? `<p class="note">${esc(opts.info)}</p>` : ''}
      <p class="rewsum"><b>${nSp ? `Ho riconosciuto ${nSp === 1 ? '1 cassa' : nSp + ' casse'}${nSu ? ` e ${nSu} sub` : ''}` : nSu ? `Ho riconosciuto ${nSu} sub` : 'Non ho riconosciuto le casse dai nomi'}</b> <span>Punti: ${new Set(pt.filter((_, i) => sel[i] >= 0)).size}</span></p>
      ${unk ? `<p class="bad">Misure non riconosciute dal nome: ${unk}. Scegli tu la cassa, oppure lasciale su «Non importare».</p>` : ''}${dup ? `<p class="bad">Misure che finiscono sulla stessa cassa e sullo stesso punto: ${dup}. Vale l'ultima: controlla l'elenco.</p>` : ''}
      <details class="rewdet"${unk || dup || !used.length ? ' open' : ''}><summary>Vedi i dettagli</summary><div class="rewlist">${items.map((it, i) => i).sort((x, y) => (sel[x] === -1 ? 0 : 1) - (sel[y] === -1 ? 0 : 1) || x - y).map(i => row(items[i], i)).join('')}</div></details>
      <p class="note">Le misure importate prendono il posto di quelle di RoomCurve, perché sono su un'altra scala di livello.</p>
      <label class="chk"><input type="checkbox" id="rewTime"${opts.timing ? ' checked' : ''}> Le misure di REW hanno un riferimento di tempo (loopback o acustico): usa i loro tempi per calcolare i ritardi</label>
      <label class="chk"><input type="checkbox" id="rewCal"> Applica il file di calibrazione del microfono 1 (lascialo spento se in REW era già applicato)</label>
      <div class="row"><button class="act" id="rewGo">Importa</button><button id="rewNo">Annulla</button></div></div>`;
    document.body.appendChild(d);
    return new Promise(res => {
      d.querySelector('#rewNo').onclick = () => { d.remove(); res(null); };
      d.querySelector('#rewGo').onclick = () => {
        const out = items.map((it, i) => ({ ...it, ch: +d.querySelector(`[data-rc="${i}"]`).value, pt: +d.querySelector(`[data-rp="${i}"]`).value })).filter(x => x.ch >= 0);
        const o = { timing: d.querySelector('#rewTime').checked, cal: d.querySelector('#rewCal').checked }; d.remove(); res({ items: out, opts: o });
      };
    });
  }
  const LV = () => window.RCLavoro || { passo: async () => {} };   // fa vedere a che punto è la lettura
  async function fromWavFiles() {
    const fl = await X().openWavs(); if (!fl || !fl.length) return [];
    const items = []; let i = 0;
    for (const f of fl) {
      await LV().passo(`File ${++i} di ${fl.length}`, i, fl.length);
      try { const w = wavDecode(b64ToAb(f.b64)); w.chs.forEach((ch, c) => items.push({ name: f.name.replace(/\.wav$/i, '') + (w.chs.length > 1 ? ` (canale ${c + 1})` : ''), fs: w.fs, ir: ch, t0: 0 })); }
      catch (e) { (items.bad = items.bad || []).push(f.name); }
    }
    return items;
  }
  // .mdat di REW: lettura sicura dei soli dati (vedi jser.js); prende la risposta all'impulso di ogni misura
  // ricampionamento con sinc a finestra (Blackman, 32 campioni), per portare un impulso decimato alla frequenza della scheda
  function upsampleIr(x, f1, f2) {
    const r = f1 / f2, n = Math.min(Math.round(x.length / r), 4 * 1048576), y = new Float32Array(n), H = 16, g = Math.min(1, 1 / r);
    for (let j = 0; j < n; j++) { const t = j * r, i0 = Math.floor(t); let acc = 0;
      for (let k = i0 - H + 1; k <= i0 + H; k++) { if (k < 0 || k >= x.length) continue; const u = t - k, w = 0.42 + 0.5 * Math.cos(Math.PI * u / H) + 0.08 * Math.cos(2 * Math.PI * u / H), z = Math.PI * u * g;
        acc += x[k] * (Math.abs(u) < 1e-9 ? 1 : Math.sin(z) / z) * (Math.abs(u) < H ? w : 0); }
      y[j] = acc * g * r; } // × r: un impulso ricampionato deve avere la stessa energia per secondo (stesso livello in dB)
    return y;
  }
  function mdatItems(buf) {
    const J = window.RCJser; if (!J) throw new Error('lettore .mdat mancante');
    let all; try { all = J.parse(buf); } catch (e) { throw new Error('file .mdat non leggibile (' + e.message + ')'); }
    if (typeof all[0] !== 'string' || !/^REW Measurement Data File/.test(all[0])) throw new Error('non è un file di misure di REW (.mdat)');
    const notes = all.find(x => typeof x === 'string' && /^Notes:/.test(x)) || '';
    const items = [], skipped = [];
    for (const m of all) {
      if (!m || m.$class !== 'roomeqwizard.MeasData') continue;
      const name = String(m.shortDesc || m.sourceFileName || m.title || ('misura ' + (items.length + skipped.length + 1)));
      const d = m.irData, ir = d && d.ir, data = ir && ir.data;
      if (!(data instanceof Float32Array) || data.length < 256) { skipped.push(name); continue; }
      // REW salva le misure dei sub «decimate»: meno campioni (T più lungo). La frequenza vera è 1/T, poi si riporta a quella della scheda
      const fs = Math.round(+m.sampleRate || (ir.T ? 1 / ir.T : 0)); if (!(fs >= 8000 && fs <= 384000)) { skipped.push(name); continue; }
      const irFs = ir.T > 0 ? 1 / ir.T : fs; if (!(irFs >= 100 && irFs <= 400000)) { skipped.push(name); continue; }
      let mx = 0, ok = true; for (let i = 0; i < data.length; i++) { const v = data[i]; if (!isFinite(v)) { ok = false; break; } const a = Math.abs(v); if (a > mx) mx = a; }
      if (!ok || !(mx > 0)) { skipped.push(name); continue; }
      const inv = d.invertImpulse && d.invertImpulse.value === true;
      let a = inv ? Float32Array.from(data, v => -v) : Float32Array.from(data);
      if (Math.abs(irFs - fs) > 0.5) a = upsampleIr(a, irFs, fs);
      const fmax = +d.endFreq > 0 && +d.endFreq < fs / 2 * 0.95 ? +d.endFreq : null;
      items.push({ name, fs, ir: a, t0: (+ir.startTime || 0) + (+d.timingOffset || 0), usedRef: !!(d.usedTimingRef && d.usedTimingRef.value), fmax, splOffset: +d.splOffset || null });
    }
    if (!items.length) throw new Error('nel file .mdat non ci sono risposte all\'impulso');
    return { items, skipped, notes: notes.replace(/^Notes:/, ''), timing: /shared timing|timing reference|riferimento/i.test(notes) || items.some(x => x.usedRef) };
  }
  async function fromMdat() {
    const f = await X().openMdat(); if (!f) return null;
    if (f.error === 'too-big') throw new Error(f.name + ': file troppo grande (oltre 1 GB)');
    await LV().passo(`Cerco le misure dentro «${f.name}»`);
    const r = mdatItems(f.data); r.file = f.name; return r;
  }
  async function fromRewApi() {
    const list = await listRew(); if (!list.length) throw new Error('In REW non ci sono misure aperte');
    const items = [];
    let i = 0; for (const m of list) { await LV().passo(`Misura ${++i} di ${list.length}`, i, list.length); try { const r = await fetchRewIr(m.id); items.push({ name: m.title, ...r }); } catch (e) { } }
    if (!items.length) throw new Error('REW non ha dato le risposte all\'impulso');
    return items;
  }

  /* ---------- REW: prima e dopo la correzione, in file (non serve l'API di REW) ---------- */
  // Cartella 1: PRIMA (media misurata dei punti) e DOPO calcolato (media + correzione di Curve e filtri): c'è sempre.
  // Cartella 2: PRIMA e DOPO misurato, dalla Misura di verifica (punto 1, senza e poi con la correzione, livelli veri: il pareggio del volume è tolto).
  // Cartella 3: le misure dei punti, tutte senza correzione. I .txt hanno già il file del microfono (come i grafici), i .wav no.
  // I .wav hanno tutti lo stesso guadagno (il più forte a -6 dBFS) così si vedono anche in un editor; i rapporti tra loro restano.
  const BA = {
    it: { B: 'PRIMA', A: 'DOPO', Ac: 'DOPO calcolato', Am: 'DOPO misurato', C: 'Calibrazione', avg: 'media', P: 'P', wo: 'senza correzione', w: 'con la correzione',
      f1: '1 PRIMA e DOPO calcolato - media dei punti', f2: '2 PRIMA e DOPO misurato - punto 1 (Misura di verifica)', f3: '3 Misure della calibrazione - senza correzione',
      dir: 'RoomCurve per REW - prima e dopo', hz: 'frequenza Hz, livello dB' },
    en: { B: 'BEFORE', A: 'AFTER', Ac: 'AFTER calculated', Am: 'AFTER measured', C: 'Calibration', avg: 'average', P: 'P', wo: 'without correction', w: 'with correction',
      f1: '1 BEFORE and AFTER calculated - average of the points', f2: '2 BEFORE and AFTER measured - point 1 (Verification measurement)', f3: '3 Calibration measurements - without correction',
      dir: 'RoomCurve for REW - before and after', hz: 'frequency Hz, level dB' },
    de: { B: 'VORHER', A: 'NACHHER', Ac: 'NACHHER berechnet', Am: 'NACHHER gemessen', C: 'Kalibrierung', avg: 'Mittelwert', P: 'P', wo: 'ohne Korrektur', w: 'mit Korrektur',
      f1: '1 VORHER und NACHHER berechnet - Mittelwert der Punkte', f2: '2 VORHER und NACHHER gemessen - Punkt 1 (Kontrollmessung)', f3: '3 Kalibrierungsmessungen - ohne Korrektur',
      dir: 'RoomCurve für REW - vorher und nachher', hz: 'Frequenz Hz, Pegel dB' }
  };
  function beforeAfterFiles(M, R, info) {
    info = info || {}; const CL = window.CinemaCal || CAL, G = CL.GRID, fs = M && M.fs || 48000, T = BA[info.lang] || BA.it, files = [], wavs = [];
    const lb = k => (info.lbl && info.lbl[k]) || LBL[k] || ('CH' + k), p2 = n => String(n).padStart(2, '0'), day = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
    const date = info.date || day(new Date()); // data e ora del computer, non UTC
    const txt = (title, mag) => '* RoomCurve - ' + title + '\n* ' + T.hz + '\n' + G.map((f, i) => f.toFixed(2) + ' ' + (+mag[i]).toFixed(2)).join('\n') + '\n';
    const keys = o => Object.keys(o || {}).map(Number).sort((a, b) => a - b);
    const V = M && M.verify, out = { files, nVer: 0, nIr: 0, nPts: 0, nAvg: 0, nCalc: 0, verDate: V && V.date || null, wavGainDb: 0 };
    // 1) prima e dopo calcolato (media dei punti, filtri di Curve e filtri)
    if (R && R.ch) for (const k of keys(R.ch)) {
      const r = R.ch[k]; if (!r || !r.meas) continue; const nb = `${T.B} ${T.avg} ${lb(k)}`;
      files.push({ name: `${T.f1}/${nb}.txt`, text: txt(`${nb} (${T.wo})`, r.meas) }); out.nAvg++;
      if (r.pred) { const na = `${T.Ac} ${T.avg} ${lb(k)}`; files.push({ name: `${T.f1}/${na}.txt`, text: txt(`${na} (${T.w})`, r.pred) }); out.nCalc++; }
    }
    // 2) prima e dopo misurato (Misura di verifica)
    if (V && V.ch && V.before) {
      for (const k of keys(V.ch)) {
        const b = V.before[k], a = V.ch[k]; if (!a || !b || !a.mag || !b.mag) continue;
        const nb = `${T.B} ${T.P}1 ${lb(k)}`, na = `${T.Am} ${T.P}1 ${lb(k)}`;
        files.push({ name: `${T.f2}/${nb}.txt`, text: txt(`${nb} (${T.wo})`, b.mag) });
        files.push({ name: `${T.f2}/${na}.txt`, text: txt(`${na} (${T.w})`, a.mag) });
        if (a.ir && b.ir) { wavs.push({ name: `${T.f2}/${nb}.wav`, h: CL.irDec(b.ir) }, { name: `${T.f2}/${na}.wav`, h: CL.irDec(a.ir) }); out.nIr++; }
        out.nVer++;
      }
    }
    // 3) misure dei punti (le casse dello stesso punto tengono i tempi di arrivo relativi, come con «Invia a REW»)
    (M && M.positions || []).forEach((p, i) => {
      if (!p || !p.ch) return; const arrs = Object.values(p.ch).filter(e => e && e.ir).map(e => e.arr || 0); if (!arrs.length) return; const a0 = Math.min(...arrs);
      for (const k of keys(p.ch)) {
        const e = p.ch[k]; if (!e || !e.ir) continue; const ir = CL.irDec(e.ir), sh = Math.max(0, Math.round(((e.arr || 0) - a0) * fs)), h = new Float32Array(sh + ir.length); h.set(ir, sh);
        wavs.push({ name: `${T.f3}/${T.C} ${T.P}${i + 1} ${lb(k)}.wav`, h }); out.nPts++;
      }
    });
    // un solo guadagno per tutti i .wav: il picco più alto a -6 dBFS (le differenze di livello tra i file restano uguali)
    let pk = 0; for (const w of wavs) for (let i = 0; i < w.h.length; i++) { const v = Math.abs(w.h[i]); if (v > pk) pk = v; }
    const g = pk > 1e-12 ? 0.5 / pk : 1; out.wavGainDb = Math.round(20 * Math.log10(g) * 10) / 10;
    for (const w of wavs) { const h = Float32Array.from(w.h, v => v * g); files.push({ name: w.name, b64: abToB64(wavEncode([h], fs)) }); }
    const vt = V && V.date ? new Date(V.date) : null, vd = vt && isFinite(vt) ? day(vt) + ' ' + p2(vt.getHours()) + ':' + p2(vt.getMinutes()) : null;
    const gd = (out.wavGainDb > 0 ? '+' : '') + String(out.wavGainDb);
    const it = [`RoomCurve - PRIMA E DOPO LA CORREZIONE, PER REW (${date})`, info.slot ? `Calibrazione: ${info.slot}` : '', vd ? `Misura di verifica: ${vd}` : 'Misura di verifica: non ancora fatta', '',
      'PRIMA = senza correzione. DOPO = con la correzione.',
      'Cartella 1: PRIMA è la media dei punti misurati, DOPO calcolato è la stessa media con la correzione della pagina Ascolta, come nel grafico di RoomCurve. C\'è sempre, anche senza rimisurare.',
      'Cartella 2: PRIMA e DOPO misurato vengono dalla «Misura di verifica», nello stesso punto (punto 1) e con lo stesso microfono, una subito dopo l\'altra, con i livelli veri, gli stessi dei grafici: il pareggio del volume tra «Audio senza correzione» e «con correzione» è già tolto.',
      'Cartella 3: le misure fatte per calcolare la correzione, tutte senza correzione (una per punto e per cassa).', '',
      'Come aprirle in REW:',
      '- .txt (risposta in frequenza): File › Import › Import frequency response. Hanno già il file di calibrazione del microfono e gli stessi livelli dei grafici di RoomCurve: sono quelli da sovrapporre per confrontare prima e dopo.',
      `- .wav (risposta all'impulso): File › Import › Import impulse response. Non sono audio da ascoltare: mezzo secondo con un piccolo «clic». Sono come le ha registrate il microfono, senza il file di calibrazione, tutti alzati dello stesso guadagno (${gd} dB) per vederli anche in un editor: le differenze di livello tra i file restano quelle vere. Servono per fase, decadimento e waterfall.`,
      '- In REW il nome della misura è il nome del file, per esempio «PRIMA media L», «DOPO calcolato media L», «PRIMA P1 L», «DOPO misurato P1 L».'];
    const en = [`RoomCurve - BEFORE AND AFTER CORRECTION, FOR REW (${date})`, info.slot ? `Calibration: ${info.slot}` : '', vd ? `Verification measurement: ${vd}` : 'Verification measurement: not done yet', '',
      'BEFORE = without correction. AFTER = with correction.',
      'Folder 1: BEFORE is the average of the measured points, AFTER calculated is the same average with the correction from Curves and filters, as in the RoomCurve graph. It is always there, even without measuring again.',
      'Folder 2: BEFORE and AFTER measured come from the "Verification measurement", at the same point (point 1) with the same microphone, one right after the other, with the real levels, the same as the graphs: the volume match between "Audio without correction" and "with correction" is already removed.',
      'Folder 3: the measurements used to calculate the correction, all without correction (one per point and per speaker).', '',
      'Opening them in REW:',
      '- .txt (frequency response): File › Import › Import frequency response. They already include the microphone calibration file and the same levels as the RoomCurve graphs: overlay these to compare before and after.',
      `- .wav (impulse response): File › Import › Import impulse response. They are not audio to listen to: half a second with a small "click". As recorded by the microphone, without the calibration file, all raised by the same gain (${gd} dB) so they are visible in an editor too: the level differences between files stay the real ones. For phase, decay and waterfall.`,
      '- In REW the measurement name is the file name, for example "BEFORE average L", "AFTER calculated average L", "BEFORE P1 L", "AFTER measured P1 L".'];
    if (!out.nVer) {
      it.push('', 'La cartella 2 (DOPO misurato) manca: salva e attiva la calibrazione, avvia l\'audio con la correzione, metti il microfono sul punto 1 e premi «Misura di verifica» (Esperto › Ascolta › dettagli › Prima e dopo). Poi esporta di nuovo.');
      en.push('', 'Folder 2 (AFTER measured) is missing: save and activate the calibration, start the audio with correction, put the microphone on point 1 and press "Verification measurement" (Expert › Calibration › Curves and filters › Before and after). Then export again.');
    } else if (out.nIr < out.nVer) {
      it.push('', 'La Misura di verifica è stata fatta con una versione precedente: nella cartella 2 ci sono solo i .txt. Rifalla per avere anche i .wav.');
      en.push('', 'The verification measurement was made with an earlier version: folder 2 has only the .txt files. Repeat it to get the .wav files too.');
    }
    files.push({ name: 'LEGGIMI - README.txt', text: it.filter((l, i) => l || i > 2).join('\n') + '\n\n----------\n\n' + en.filter((l, i) => l || i > 2).join('\n') + '\n' });
    out.folder = T.dir + ' ' + date;
    return out;
  }
  async function exportBeforeAfter(M, R, info) {
    const r = beforeAfterFiles(M, R, info);
    const dir = await X().saveBundle({ folder: r.folder, title: (info && info.title) || undefined, files: r.files.map(f => f.text != null ? { name: f.name, text: f.text.replace(/\r?\n/g, '\r\n') } : f) });
    return dir ? Object.assign({ dir }, r, { files: undefined }) : null;
  }

  window.RCRew = { mdatItems, fromMdat, guessCh, guessChs, pickCh, guessPt, upsampleIr, adyApply, makeZip, crc32, roonZip, resampleFir, peqGeneric, targetCurveText, wavEncode, wavDecode, exportFilters, exportSigmaStudio, sendToRew, beforeAfterFiles, exportBeforeAfter, importDialog, fromWavFiles, fromRewApi, fullFir, rewLine, miniDsp, sigmaHex, sigmaBiquad, sigmaStudioText, LBL };
})();
