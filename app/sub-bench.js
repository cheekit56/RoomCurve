// Complex response at one seat. Never combine phases across seats.
const RCSubBench = (() => {
  function sample(e, i, f, trim = {}) {
    const a = e?.re?.[i], b = e?.im?.[i], db = e?.mag?.[i];
    if (![a,b,db].every(Number.isFinite) || !(a || b)) return null;
    const phase = Math.atan2(b,a) - 2*Math.PI*f*(trim.ms || 0)/1000 + (trim.inv ? Math.PI : 0);
    const amp = 10 ** ((db + (trim.db || 0))/20);
    return [amp*Math.cos(phase), amp*Math.sin(phase)];
  }

  function sum(v) {
    if (!v.length || v.includes(null)) return null;
    const [x,y] = v.reduce(([x,y],[a,b]) => [x+a,y+b], [0,0]);
    const amp = Math.hypot(x,y);
    return [20*Math.log10(Math.max(1e-9,amp)), amp < 1e-9 ? null : Math.atan2(y,x)*180/Math.PI];
  }

  function mount(box, positions, grid, keys, colors, it) {
    const seats = positions.map((p,i) => p && keys.every(k => p.ch[k]?.re && p.ch[k].im) ? i : null).filter(i => i != null);
    if (!seats.length) {
      box.textContent = it ? 'Manca la fase per uno o più sub.' : 'No shared seat with phase for all subs.';
      return;
    }
    const palette = [...keys.map(k => colors[k]), 'currentColor'];
    box.innerHTML = `<p class="note">${it ? 'Simulazione locale · punto' : 'Local simulation · seat'}
      <select>${seats.map(i => `<option value="${i}">${i+1}</option>`).join('')}</select>
      · 20–300 Hz · Σ <button type="button" class="sm">Reset</button></p>
      ${keys.map((k,j) => `<div class="row"><b style="color:${palette[j]}">Sub ${k===3?1:k-6}</b>
        <label>dB <input type="number" min="-12" max="12" step=".1" value="0"></label>
        <label>ms <input type="number" min="-30" max="30" step=".1" value="0"></label>
        <label><input type="checkbox"> Ø 180°</label></div>`).join('')}
      <div></div>`;
    const fields = [...box.querySelectorAll('input')];
    function draw() {
      const ch = positions[+box.querySelector('select').value].ch;
      const rows = grid.map((f,i) => {
        const vectors = keys.map((k,j) => sample(ch[k],i,f,{
          db: Math.max(-12,Math.min(12,+fields[j*3].value)),
          ms: Math.max(-30,Math.min(30,+fields[j*3+1].value)), inv: fields[j*3+2].checked
        }));
        return { f, data: [...vectors.map(v => sum([v])),sum(vectors)] };
      }).filter(r => r.f>=20 && r.f<=300);
      const top = Math.ceil(Math.max(-120,...rows.flatMap(r => r.data.map(d => d?.[0] ?? -180)))/5)*5;
      const chart = (axis,hi,span,unit) => {
        const x = f => 80+680*Math.log(f/20)/Math.log(15);
        const paths = palette.map((color,j) => {
          let prev = null, path = '';
          for (const r of rows) {
            const v = r.data[j]?.[axis];
            if (v != null) {
              const jump = axis && Math.abs(prev-v)>180;
              path += (prev==null || jump ? 'M':'L')+x(r.f)+' '+(18+140*Math.min(1,(hi-v)/span));
            }
            prev = v;
          }
          return `<path d="${path}" fill="none" stroke="${color}" stroke-width="${j===keys.length?3:1.6}"/>`;
        });
        return `<svg viewBox="0 0 800 190" width="100%" fill="currentColor" font-size="14">
          ${[0,1,2,3,4].map(t => `<text x="4" y="${23+t*35}">${hi-span*t/4}${unit}</text><path stroke="currentColor" opacity=".15" d="M80 ${18+t*35}h680"/>`).join('')}
          ${[20,30,50,80,120,200,300].map(f => `<text text-anchor="middle" x="${x(f)}" y="180">${f} Hz</text>`).join('')}
          ${paths.join('')}</svg>`;
      };
      box.lastElementChild.innerHTML = chart(0,top,60,' dB') + chart(1,180,360,'°');
    }
    box.oninput = draw;
    box.querySelector('button').onclick = () => {
      fields.forEach(t => { if (t.type==='checkbox') t.checked=false; else t.value=0; });
      draw();
    };
    draw();
  }
  return { sample, sum, mount };
})();
if (typeof module !== 'undefined') module.exports = RCSubBench;
