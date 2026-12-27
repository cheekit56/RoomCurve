// Match calibration deltas only when both estimates share a baseline.
const RCSlotAB = (() => {
  function compare(a,b,ha,hb) {
    const x=a?.calib, y=b?.calib;
    const levels=[x?.eqLevel,y?.eqLevel].map((v,i)=>{
      const h=i?hb:ha;
      return Number.isFinite(v) && Number.isFinite(h) && h>=0 ? v-h : NaN;
    });
    const gap=levels[1]-levels[0];
    let warning='';
    if (x?.eqLevelV!==2 || y?.eqLevelV!==2) warning='legacy';
    else if (!x.meas || x.meas!==y.meas || a.id===b.id || a.spk!==b.spk || !Number.isFinite(gap)) warning='invalid';
    else if (Math.abs(gap)>6) warning='limit';
    const floor=Math.min(...levels);
    return {levels,gap,warning,trims:warning?null:levels.map(v=>Math.round((floor-v)*10)/10)};
  }

  function plan(...args) { return compare(...args).trims; }

  function mount(box,slots,headroom,apply,it) {
    box.hidden=slots.length<2;
    if (box.hidden) return;
    const options=slots.map(({i}) => '<option>'+(it?'Banco ':'Bank ')+(i+1)+'</option>').join('');
    box.innerHTML='<p class="note">'+(it ?
      'Fa suonare due banchi alla stessa forza, per un confronto onesto. Calcola sulla stessa misura e abbassa solo il più forte, al massimo di 6 dB.' :
      'A/B estimate from the same measurement. Replaces both trims. Attenuation only, up to 6 dB.')+
      '</p><div class="row"><label>A <select>'+options+'</select></label><label>B <select>'+options+
      '</select></label><button type="button">'+(it?'Calcola':'Calculate')+'</button><output></output><button type="button" disabled>'+
      (it?'Applica':'Apply')+'</button><button type="button">A ↔ B</button></div><div style="overflow:auto"></div>';
    const [left,right]=box.querySelectorAll('select'), [preview,commit,swap]=box.querySelectorAll('button');
    const output=box.querySelector('output');
    const details=box.lastElementChild;
    right.selectedIndex=1;
    swap.onclick=()=>{
      [left.selectedIndex,right.selectedIndex]=[right.selectedIndex,left.selectedIndex];
      return preview.onclick();
    };
    let revision=0;
    const reset=()=>{ revision++; commit.disabled=true; commit.onclick=null; details.textContent=''; output.textContent=''; };
    left.onchange=right.onchange=reset;
    preview.onclick=async()=>{
      reset();
      const id=revision, pair=[left,right].map(s=>slots[s.selectedIndex].p);
      if (pair[0].id===pair[1].id) {
        output.textContent=it?'Scegli due banchi diversi.':'Choose two different slots.';
        return;
      }
      const snapshot=JSON.stringify(pair);
      const hr=await Promise.all(pair.map(async p=>headroom(p))).catch(()=>[]);
      if (id!==revision || !box.contains(preview) || snapshot!==JSON.stringify(pair)) return;
      const {levels,gap,warning,trims}=compare(...pair,...hr);
      const reason={legacy:it?'Da salvare di nuovo':'Missing or legacy estimate',
        invalid:it?'Misure diverse':'Incompatible data',limit:'> 6 dB'}[warning];
      const db=v=>Number.isFinite(v)?v.toFixed(2):'—';
      details.innerHTML=`<table class="peqt"><caption>dB · Δ = B − A</caption><thead><tr>
        <th>${it?'Banco':'Bank'}</th><th>${it?'Correzione':'Correction'}</th><th>${it?'Margine':'Headroom'}</th><th>${it?'Livello':'Effective'}</th>
        <th>Δ</th><th>${it?'Attenuazione':'Trim'}</th><th>${it?'Stato':'Status'}</th></tr></thead>
        <tbody>${pair.map((p,i)=>`<tr><th>${i?'B':'A'} · ${slots[(i?right:left).selectedIndex].i+1}</th>
          <td>${db(p.calib?.eqLevel)}</td><td>${db(hr[i])}</td><td>${db(levels[i])}</td>
          <td>${i?db(gap):'—'}</td><td>${db(trims?.[i])}</td><td>${reason||'OK'}</td></tr>`).join('')}</tbody></table>`;
      if (!trims) {
        output.textContent=reason;
        return;
      }
      output.textContent=trims.map(t=>t.toFixed(1)+' dB').join(' / ');
      commit.disabled=false;
      commit.onclick=()=>{
        reset();
        const ok=snapshot===JSON.stringify(pair) && apply(pair,trims);
        output.textContent=ok?(it?'Salvato':'Saved'):(it?'Controlla i banchi e accendi il pareggio del volume':'Check slots and enable level matching');
      };
    };
  }
  return {plan,compare,mount};
})();
if (typeof module!=='undefined') module.exports=RCSlotAB;
