// Offline dB envelopes at 1 ms resolution. No PCM, audio graph or device API.
const RCHeadroom = (() => {
  const bounds = [[-24,30],[-60,0],[1,20],[-12,0],[0,100],[1,1000]];

  function run(gain,threshold,ratio,ceiling,attack,release) {
    const args=[gain,threshold,ratio,ceiling,attack,release];
    if (!args.every((x,i)=>Number.isFinite(x) && x>=bounds[i][0] && x<=bounds[i][1])) return null;
    let reduction=0;
    return [-36,-24,-18,-12,-6,-3,0,-24].map(input=>{
      const level=input+gain;
      const target=Math.max(0,level-threshold)*(1-1/ratio);
      let peak=-Infinity;
      for (let ms=0;ms<250;ms++) {
        const tau=target>reduction?attack:release;
        reduction=tau ? target+(reduction-target)*Math.exp(-1/tau) : target;
        peak=Math.max(peak,level-reduction);
      }
      return {input,reduction,peak,margin:ceiling-peak};
    });
  }

  function mount(box,it) {
    const labels=it ? ['Guadagno','Soglia','Rapporto','Limite','Attacco','Rilascio'] :
      ['Gain','Threshold','Ratio','Ceiling','Attack','Release'];
    const units=['dB','dBFS',':1','dBFS','ms','ms'];
    box.innerHTML=`<summary>${it?'Compressione e margine · simulazione':'Compression and headroom · simulation'}</summary>
      <p class="note">${it?'Solo dati sintetici. Gradini di 250 ms, senza limitatore. Nessuna misura SPL.':
      'Synthetic 250 ms steps before limiting. No playback or SPL prediction.'}</p>
      <div class="row">${[6,-12,2,-1,10,150].map((v,i)=>`<label>${labels[i]}
        <input type="number" value="${v}" min="${bounds[i][0]}" max="${bounds[i][1]}" step="any"> ${units[i]}</label>`).join('')}</div>
      <div aria-live="polite"></div>`;
    const fields=[...box.querySelectorAll('input')];
    const result=box.lastElementChild;
    function update() {
      const rows=run(...fields.map(t=>t.valueAsNumber));
      if (!rows) {
        result.textContent=it?'Controlla i valori':'Check input ranges';
        return;
      }
      const margin=Math.min(...rows.map(r=>r.margin));
      const status=margin<0?(it?'Oltre il limite':'Over ceiling'):(it?'Margine':'Headroom');
      result.innerHTML=`<p class="note"><strong class="${margin<0?'bad':'ok'}">${status} · ${Math.abs(margin).toFixed(2)} dB</strong></p>
        <table class="peqt"><thead><tr><th>In (dBFS)</th><th>${it?'Riduzione finale':'End reduction'} (dB)</th>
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
