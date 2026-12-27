// Complex response at one seat. Never combine phases across seats.
const RCSubBench = (() => {
  function sample(e, i, f, trim = {}) {
    const a = e?.re?.[i], b = e?.im?.[i], db = e?.mag?.[i];
    if (![a,b,db,f,trim.ms ?? 0,trim.db ?? 0].every(Number.isFinite) || !(a || b)) return null;
    const phase = Math.atan2(b,a) - 2*Math.PI*f*(trim.ms || 0)/1000 + (trim.inv ? Math.PI : 0);
    const amp = 10 ** ((db + (trim.db || 0))/20);
    return Number.isFinite(amp) ? [amp*Math.cos(phase), amp*Math.sin(phase)] : null;
  }

  function sum(v) {
    if (!v.length || v.includes(null)) return null;
    const [x,y] = v.reduce(([x,y],[a,b]) => [x+a,y+b], [0,0]);
    const amp = Math.hypot(x,y);
    if (!Number.isFinite(amp)) return null;
    return [20*Math.log10(Math.max(1e-9,amp)), amp < 1e-9 ? null : Math.atan2(y,x)*180/Math.PI];
  }

  function summary(rows) {
    const db = rows.filter(r => r.f>=20 && r.f<=120).map(r => r.data.at(-1)?.[0]).filter(Number.isFinite);
    if (!db.length) return null;
    const min = Math.min(...db), max = Math.max(...db);
    return {min,max,range:max-min};
  }

  // Only magnitudes of complete, per-seat sums enter the spatial statistics.
  function spread(seats,grid,keys,trims) {
    if (seats.length<2 || keys.length<2) return null;
    let total=0, peak=0, count=0;
    grid.forEach((f,i)=>{
      if (f<30 || f>100) return;
      const db=seats.map(p=>sum(keys.map((k,j)=>sample(p.ch?.[k],i,f,trims[j])))?.[0]);
      if (!db.every(Number.isFinite)) return;
      const mean=db.reduce((a,b)=>a+b)/db.length;
      const delta=db.map(v=>Math.abs(v-mean));
      peak=Math.max(peak,...delta);
      total+=Math.sqrt(delta.reduce((a,b)=>a+b*b,0)/db.length);
      count++;
    });
    return count ? {sd:total/count,peak} : null;
  }

  // One coordinate at a time, keeping the reference and the other subs fixed.
  function suggest(ch,grid,keys,current,gain) {
    if (keys.length<2) return null;
    const band=grid.map((f,i)=>({f,i})).filter(({f,i})=>f>=30 && f<=100 && keys.every(k=>sample(ch[k],i,f)));
    if (band.length<2) return null;
    const trims=current.map(t=>({...t}));
    for (let j=1;j<keys.length;j++) {
      const bins=band.map(({f,i})=>{
        let x=0,y=0;
        keys.forEach((k,n)=>{
          if (n===j) return;
          const [a,b]=sample(ch[k],i,f,trims[n]);
          x+=a; y+=b;
        });
        return {x,y,w:2*Math.PI*f/1000,v:sample(ch[keys[j]],i,f)};
      });
      function score({ms,db,inv}) {
        const g=(inv?-1:1)*10**(db/20);
        let lo=Infinity,hi=-Infinity,mean=0,m2=0,n=0;
        for (const {x,y,w,v:[a,b]} of bins) {
          const c=g*Math.cos(w*ms),s=g*Math.sin(w*ms);
          const level=10*Math.log10(Math.max(1e-18,(x+a*c+b*s)**2+(y+b*c-a*s)**2));
          lo=Math.min(lo,level); hi=Math.max(hi,level);
          const diff=level-mean;
          mean+=diff/++n; m2+=diff*(level-mean);
        }
        // A sum pinned to the numerical floor has no measurable ripple.
        return hi> -180 && Number.isFinite(hi) ? {range:hi-lo,rms:Math.sqrt(m2/n)} : null;
      }
      let best=score(trims[j]);
      if (!best) return null;
      function scan(start,end,step,levels) {
        for (const inv of [false,true]) for (let t=start;t<=end;t+=step) for (const db of levels) {
          const trial={inv,ms:t/10,db}, next=score(trial);
          if (next && next.range<=best.range && next.rms<=best.rms && next.range+next.rms<best.range+best.rms-1e-8) {
            trims[j]=trial; best=next;
          }
        }
      }
      const levels=gain?[0,-1,-2,-3,-4,-5,-6]:[trims[j].db];
      scan(-300,300,10,levels);
      const t=Math.round(trims[j].ms*10);
      scan(Math.max(-300,t-9),Math.min(300,t+9),1,levels);
      if (gain && (trims[j].db>0 || trims[j].db< -6)) return null;
    }
    return trims;
  }

  function mount(box, positions, grid, keys, colors, it, name) {
    box.oninput = null;
    if (keys.length<2) { box.textContent = ''; return; }
    const seats = positions.map((p,i) => p && grid.some((f,n) => f>=20 && f<=300 && keys.every(k => sample(p.ch?.[k],n,f))) ? i : null).filter(i => i != null);
    if (!seats.length) {
      box.textContent = it ? 'A queste misure manca la fase di uno o più sub.' : 'No shared seat with phase for all subs.';
      return;
    }
    const palette = [...keys.map(k => colors[k] || 'currentColor'), 'currentColor'];
    box.innerHTML = `<p class="note">${it ? 'Prova sulle misure, non cambia niente · punto' : 'Local simulation · seat'}
      <select class="nofull" aria-label="${it?'Punto':'Seat'}">${seats.map(i => `<option value="${i}">${i+1}</option>`).join('')}</select>
      · 20–300 Hz · Σ <button type="button" class="sm">${it?'Azzera':'Reset'}</button></p>
      ${keys.map((k,j) => `<div class="row"><b style="color:${palette[j]}"></b>
        <label>dB <input type="number" min="-12" max="12" step=".1" value="0"></label>
        <label>ms <input type="number" min="-30" max="30" step=".1" value="0"></label>
        <label><input type="checkbox"> Ø 180°</label></div>`).join('')}
      <div class="row"><span>30–100 Hz · ${it?'Riferimento':'Reference'} 1</span>
        <label><input type="checkbox"> −6…0 dB</label>
        <button type="button" class="sm">${it?'Trova da solo':'Fill suggestion'}</button>
        <button type="button" class="sm" disabled>${it?'Torna indietro':'Restore'}</button><output></output></div>
      <div></div>`;
    box.querySelectorAll('b').forEach((el,j) => { el.textContent = name(keys[j]); });
    const fields = [...box.querySelectorAll('input')];
    const [reset,fill,restore]=box.querySelectorAll('button'), gain=fields.pop();
    const seat=()=>positions[+box.querySelector('select').value];
    const read=()=>keys.map((_,j)=>({
      db:Math.max(-12,Math.min(12,+fields[j*3].value)),
      ms:Math.max(-30,Math.min(30,+fields[j*3+1].value)),inv:fields[j*3+2].checked
    }));
    let saved;
    function set(trims) {
      trims.forEach(({db,ms,inv},j)=>{
        fields[j*3].value=db; fields[j*3+1].value=ms; fields[j*3+2].checked=inv;
      });
      draw();
    }
    function draw() {
      box.querySelector('output').textContent='';
      const ch=seat().ch, trims=read();
      const rows = grid.map((f,i) => {
        const vectors = keys.map((k,j) => sample(ch[k],i,f,trims[j]));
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
              const jump = prev != null && axis===1 && Math.abs(prev-v)>180;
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
      const space=spread(seats.map(i=>positions[i]),grid,keys,trims);
      const spatial=space ? '<br>30–100 Hz · '+seats.length+(it?' punti · σ media ':' seats · mean σ ')+space.sd.toFixed(2)+' dB · max |Δ| '+space.peak.toFixed(2)+' dB' : '';
      const stats = summary(rows);
      const label = stats ? 'Σ 20–120 Hz · min '+stats.min.toFixed(1)+' dB · max '+stats.max.toFixed(1)+' dB · Δ '+stats.range.toFixed(1)+' dB' : '';
      box.lastElementChild.innerHTML = '<p class="note">'+label+spatial+'</p>' + chart(0,top,60,' dB') + chart(1,180,360,'°');
    }
    box.oninput = draw;
    reset.onclick=()=>{restore.disabled=true; set(keys.map(()=>({db:0,ms:0,inv:false})));};
    fill.onclick=()=>{
      const before=read(), next=suggest(seat().ch,grid,keys,before,gain.checked);
      if (!next) {
        box.querySelector('output').textContent=it?'Nessuna proposta valida':'No valid suggestion';
        return;
      }
      saved=before; restore.disabled=false; set(next);
    };
    restore.onclick=()=>{restore.disabled=true; set(saved);};
    draw();
  }
  return { sample, sum, summary, spread, suggest, mount };
})();
if (typeof module !== 'undefined') module.exports = RCSubBench;
