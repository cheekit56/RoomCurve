// Offline dB envelopes at 1 ms resolution. No PCM, audio graph or device API.
const RCHeadroom = (() => {
  const bounds = [[-24,30],[-60,0],[1,20],[-12,0],[0,100],[1,1000]];

  const scenarios=[
    [-36,-24,-18,-12,-6,-3,0,-24],
    [-42,-36,-30,-3,0,-36,-12,-42],
    [-60,-60,0,0,0,0,-60,-60]
  ];

  function run(gain,threshold,ratio,ceiling,attack,release,scenario=0,points) {
    const args=[gain,threshold,ratio,ceiling,attack,release];
    if (!args.every((x,i)=>Number.isFinite(x) && x>=bounds[i][0] && x<=bounds[i][1])) return null;
    let reduction=0;
    if (!Number.isInteger(scenario) || !scenarios[scenario]) return null;
    return scenarios[scenario].map((input,i)=>{
      const level=input+gain;
      const target=Math.max(0,level-threshold)*(1-1/ratio);
      let peak=-Infinity;
      for (let ms=0;ms<250;ms++) {
        const tau=target>reduction?attack:release;
        reduction=tau ? target+(reduction-target)*Math.exp(-1/tau) : target;
        peak=Math.max(peak,level-reduction);
        // Keep the first and last millisecond of every step, including attack peaks.
        if (points && (ms%5===0 || ms===249)) points.push([i*250+ms,input,level-reduction,reduction]);
      }
      return {input,reduction,peak,margin:ceiling-peak};
    });
  }

  function graph(points,ceiling,it) {
    const values=points.flatMap(p=>p.slice(1));
    const hi=Math.ceil(Math.max(0,...values)/6)*6,lo=Math.floor(Math.min(ceiling,...values)/6)*6;
    const y=v=>(12+144*(hi-v)/(hi-lo)).toFixed(1);
    const labels=it?['Ingresso','Uscita','Riduzione','Limite']:['Input','Output','Reduction','Ceiling'];
    const colors=['#4196dd','currentColor','#d88a30','#dd5555'];
    return `<svg viewBox="0 0 640 206" width="100%" fill="currentColor" font-size="13">
      ${[hi,0,lo].filter((v,i,a)=>a.indexOf(v)===i).map(v=>`<text y="${+y(v)+4}">${v}</text><path d="M48 ${y(v)}h560" stroke="currentColor" opacity=".25"/>`).join('')}
      ${Array.from({length:9},(_,i)=>`<path stroke="currentColor" opacity=".15" d="M${48+70*i} 12v144"/><text text-anchor="middle" x="${48+70*i}" y="174">${i*250}</text>`).join('')}
      <text x="5" y="174">ms</text>
      ${colors.map((color,i)=>`<text x="${42+146*i}" y="200" fill="${color}">${labels[i]} (${i===2?'dB':'dBFS'})</text>`).join('')}
      ${colors.slice(0,3).map((color,i)=>`<path fill="none" stroke="${color}" stroke-width="2" d="${points.map((p,j)=>
        (j?'L':'M')+(48+p[0]*.28).toFixed(1)+' '+y(p[i+1])).join('')}"/>`).join('')}
      <path stroke="${colors[3]}" stroke-width="2" stroke-dasharray="6 4" d="M48 ${y(ceiling)}h560"/></svg>`;
  }

  function mount(box,it) {
    const labels=it ? ['Guadagno','Soglia','Rapporto','Limite','Attacco','Rilascio'] :
      ['Gain','Threshold','Ratio','Ceiling','Attack','Release'];
    const units=['dB','dBFS',':1','dBFS','ms','ms'];
    box.innerHTML=`<summary>${it?'Prova di un compressore · solo simulazione':'Compression and headroom · simulation'}</summary>
      <p class="note">${it?'Mostra cosa farebbe un compressore con questi valori. Non cambia il suono e non misura le casse.':
      'Synthetic 250 ms steps before limiting. No playback or SPL prediction.'}</p>
      <div class="row">${[6,-12,2,-1,10,150].map((v,i)=>`<label>${labels[i]}
        <input type="number" value="${v}" min="${bounds[i][0]}" max="${bounds[i][1]}" step="any"> ${units[i]}</label>`).join('')}</div>
      <div class="row">${(it?['Musica','Picco cinema','Gradino 0 dBFS']:['Music','Cinema Burst','0 dBFS Step']).map((name,i)=>
        `<button class="sm${i===0?' act':''}" type="button" aria-pressed="${i===0}">${name}</button>`).join('')}</div>
      <div aria-live="polite"></div>`;
    const fields=[...box.querySelectorAll('input')];
    const result=box.lastElementChild;
    let scenario=0;
    const buttons=box.querySelectorAll('button');
    buttons.forEach((b,i)=>b.onclick=()=>{
      scenario=i;
      buttons.forEach(t=>{t.setAttribute('aria-pressed',t===b);t.classList.toggle('act',t===b);});
      update();
    });
    function update() {
      const points=[],args=fields.map(t=>t.valueAsNumber);
      const rows=run(...args,scenario,points);
      if (!rows) {
        result.textContent=it?'Controlla i valori':'Check input ranges';
        return;
      }
      const margin=Math.min(...rows.map(r=>r.margin));
      const status=margin<0?(it?'Oltre il limite':'Over ceiling'):(it?'Margine':'Headroom');
      result.innerHTML=`<p class="note"><strong class="${margin<0?'bad':'ok'}">${status} · ${Math.abs(margin).toFixed(2)} dB</strong></p>
        ${graph(points,args[3],it)}
        <table><thead><tr><th>In (dBFS)</th><th>${it?'Riduzione finale':'End reduction'} (dB)</th>
        <th>${it?'Picco':'Peak'} (dBFS)</th><th>${it?'Margine':'Margin'} (dB)</th></tr></thead>
        <tbody>${rows.map(r=>`<tr><td>${r.input}</td><td>${r.reduction.toFixed(2)}</td>
          <td>${r.peak.toFixed(2)}</td><td>${r.margin.toFixed(2)}</td></tr>`).join('')}</tbody></table>`;
    }
    box.oninput=update;
    update();
  }
  return {run,mount};
})();
if (typeof module!=='undefined') module.exports=RCHeadroom;
