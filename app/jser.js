// RoomCurve - lettore sicuro di file "Java serialization" (es. i .mdat di REW).
// Legge solo i DATI secondo la specifica pubblica del formato (Java Object Serialization Stream Protocol):
// nessun codice viene caricato o eseguito, le classi sono solo nomi. Scritto da zero per RoomCurve (GPL-3.0).
(function (root) {
  'use strict';
  const TC = { NULL: 0x70, REFERENCE: 0x71, CLASSDESC: 0x72, OBJECT: 0x73, STRING: 0x74, ARRAY: 0x75, CLASS: 0x76, BLOCKDATA: 0x77,
    ENDBLOCKDATA: 0x78, RESET: 0x79, BLOCKDATALONG: 0x7A, EXCEPTION: 0x7B, LONGSTRING: 0x7C, PROXYCLASSDESC: 0x7D, ENUM: 0x7E };
  const SC_WRITE = 0x01, SC_SERIAL = 0x02, SC_EXTERN = 0x04, SC_BLOCK = 0x08, BASE = 0x7E0000;
  const LIMIT_ITEMS = 50e6; // protezione contro file assurdi

  function parse(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let p = 0, handles = [], count = 0;
    const need = n => { if (p + n > u8.length) throw new Error('file troncato'); };
    const u1 = () => { need(1); return u8[p++]; }, i2 = () => { need(2); const v = dv.getInt16(p); p += 2; return v; },
      u2 = () => { need(2); const v = dv.getUint16(p); p += 2; return v; }, i4 = () => { need(4); const v = dv.getInt32(p); p += 4; return v; },
      i8 = () => { need(8); const v = Number(dv.getBigInt64(p)); p += 8; return v; };
    const utf = n => { need(n); const s = new TextDecoder().decode(u8.subarray(p, p + n)); p += n; return s; };
    const tick = () => { if (++count > LIMIT_ITEMS) throw new Error('troppi oggetti'); };
    if (u2() !== 0xACED || u2() !== 5) throw new Error('non è un file Java serialization');
    const newH = o => { handles.push(o); return handles.length - 1; };
    const prim = t => {
      switch (t) {
        case 'B': { need(1); return dv.getInt8(p++); } case 'C': return u2(); case 'D': { need(8); const v = dv.getFloat64(p); p += 8; return v; }
        case 'F': { need(4); const v = dv.getFloat32(p); p += 4; return v; } case 'I': return i4(); case 'J': return i8();
        case 'S': return i2(); case 'Z': return u1() !== 0;
      } throw new Error('tipo ' + t);
    };
    function classDesc() {
      const tc = u1();
      if (tc === TC.NULL) return null;
      if (tc === TC.REFERENCE) return handles[i4() - BASE];
      if (tc === TC.PROXYCLASSDESC) { const d = { name: '<proxy>', fields: [], flags: SC_SERIAL }; newH(d); const n = i4(); for (let i = 0; i < n; i++) utf(u2()); annotations(); d.super = classDesc(); return d; }
      if (tc !== TC.CLASSDESC) throw new Error('descrittore atteso a ' + (p - 1));
      const name = utf(u2()); p += 8; const d = { name, fields: [] }; newH(d); d.flags = u1();
      const nf = i2();
      for (let i = 0; i < nf; i++) { const t = String.fromCharCode(u1()), fn = utf(u2()); let cn = null; if (t === '[' || t === 'L') cn = content(); d.fields.push({ t, n: fn, cn }); }
      annotations(); d.super = classDesc(); return d;
    }
    function annotations() { const out = []; for (;;) { const c = content(true); if (c === END) return out; out.push(c); } }
    const END = { end: true };
    function arrayElems(cd, n) {
      const et = cd.name[1];
      if (et === 'F') { need(4 * n); const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = dv.getFloat32(p + 4 * i); p += 4 * n; return a; }
      if (et === 'D') { need(8 * n); const a = new Float64Array(n); for (let i = 0; i < n; i++) a[i] = dv.getFloat64(p + 8 * i); p += 8 * n; return a; }
      if (et === 'I') { need(4 * n); const a = new Int32Array(n); for (let i = 0; i < n; i++) a[i] = dv.getInt32(p + 4 * i); p += 4 * n; return a; }
      if (et === 'B') { need(n); const a = u8.slice(p, p + n); p += n; return a; }
      if (et === 'S' || et === 'C') { need(2 * n); const a = new Array(n); for (let i = 0; i < n; i++) a[i] = et === 'S' ? dv.getInt16(p + 2 * i) : dv.getUint16(p + 2 * i); p += 2 * n; return a; }
      if ('JZ'.includes(et)) { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = prim(et); return a; }
      const a = new Array(n); for (let i = 0; i < n; i++) a[i] = content(); return a;
    }
    function content(allowEnd) {
      tick(); const tc = u1();
      switch (tc) {
        case TC.NULL: return null;
        case TC.REFERENCE: { const h = i4() - BASE; if (h < 0 || h >= handles.length) throw new Error('riferimento non valido'); return handles[h]; }
        case TC.STRING: { const h = newH(null); const s = utf(u2()); handles[h] = s; return s; }
        case TC.LONGSTRING: { const h = newH(null); const n = i8(); if (n > u8.length) throw new Error('stringa troppo lunga'); const s = utf(n); handles[h] = s; return s; }
        case TC.CLASSDESC: case TC.PROXYCLASSDESC: p--; return classDesc();
        case TC.CLASS: { const cd = classDesc(); const o = { $class: cd && cd.name }; newH(o); return o; }
        case TC.ARRAY: { const cd = classDesc(); const h = newH(null); const n = i4(); if (n < 0 || n > u8.length) throw new Error('lunghezza non valida'); const a = arrayElems(cd, n); handles[h] = a; return a; }
        case TC.ENUM: { const cd = classDesc(); const o = { $enum: cd && cd.name }; newH(o); o.value = content(); return o; }
        case TC.BLOCKDATA: { const n = u1(); need(n); const b = { $block: u8.slice(p, p + n) }; p += n; return b; }
        case TC.BLOCKDATALONG: { const n = i4(); if (n < 0) throw new Error('blocco non valido'); need(n); const b = { $block: u8.slice(p, p + n) }; p += n; return b; }
        case TC.ENDBLOCKDATA: if (allowEnd) return END; throw new Error('fine blocco inattesa a ' + (p - 1));
        case TC.RESET: handles = []; return content(allowEnd);
        case TC.OBJECT: {
          const cd = classDesc(); const o = { $class: cd && cd.name }; newH(o);
          const chain = []; for (let c = cd; c; c = c.super) chain.unshift(c);
          for (const c of chain) {
            if (c.flags & SC_EXTERN) { if (!(c.flags & SC_BLOCK)) throw new Error('oggetto esterno non leggibile: ' + c.name); o['$ext:' + c.name] = annotations(); continue; }
            for (const f of c.fields) o[f.n] = (f.t === 'L' || f.t === '[') ? content() : prim(f.t);
            if (c.flags & SC_WRITE) o['$extra:' + c.name] = annotations();
          }
          return o;
        }
        case TC.EXCEPTION: throw new Error('il file contiene un errore Java salvato');
      }
      throw new Error('codice sconosciuto 0x' + tc.toString(16) + ' a ' + (p - 1));
    }
    const items = []; while (p < u8.length) items.push(content(true));
    return items;
  }
  const api = { parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RCJser = api;
})(typeof window !== 'undefined' ? window : globalThis);
