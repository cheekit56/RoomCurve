// Match calibration deltas only when both estimates share a baseline.
const RCSlotAB = (() => {
  function plan(a,b,ha,hb) {
    const x=a?.calib, y=b?.calib;
    if (!x?.meas || x.meas!==y?.meas || a.id===b.id ||
        x.eqLevelV!==2 || y.eqLevelV!==2 || a.spk!==b.spk ||
        ![x.eqLevel,y.eqLevel,ha,hb].every(Number.isFinite)) return null;
    const levels=[x.eqLevel-ha,y.eqLevel-hb];
    if (!levels.every(Number.isFinite) || Math.abs(levels[0]-levels[1])>6) return null;
    const floor=Math.min(...levels);
    const trims=levels.map(v => Math.round((floor-v)*10)/10);
    return trims;
  }

  function mount(box,slots,headroom,apply,it) {
    box.hidden=slots.length<2;
    if (box.hidden) return;
    const options=slots.map(({i}) => '<option>Slot '+(i+1)+'</option>').join('');
    box.innerHTML='<p class="note">'+(it ?
      'Stima A/B dalla stessa misura. Sostituisce i due ritocchi. Solo attenuazione, fino a 6 dB.' :
      'A/B estimate from the same measurement. Replaces both trims. Attenuation only, up to 6 dB.')+
      '</p><div class="row"><label>A <select>'+options+'</select></label><label>B <select>'+options+
      '</select></label><button type="button">Auto A/B</button><output></output><button type="button" disabled>'+
      (it?'Applica':'Apply')+'</button></div>';
    const [left,right]=box.querySelectorAll('select'), [preview,commit]=box.querySelectorAll('button');
    const output=box.querySelector('output');
    right.selectedIndex=1;
    let revision=0;
    const reset=()=>{ revision++; commit.disabled=true; commit.onclick=null; output.textContent=''; };
    left.onchange=right.onchange=reset;
    preview.onclick=async()=>{
      reset();
      const id=revision, pair=[left,right].map(s=>slots[s.selectedIndex].p);
      if (pair[0].id===pair[1].id) {
        output.textContent=it?'Scegli due slot diversi.':'Choose two different slots.';
        return;
      }
      if (pair.some(p=>p.calib?.eqLevelV!==2)) {
        output.textContent=it?'Stima livello assente o precedente. Ricalcola e salva entrambi gli slot.':
          'Missing or legacy level estimate. Recalculate and save both slots.';
        return;
      }
      const snapshot=JSON.stringify(pair);
      const hr=await Promise.all(pair.map(async p=>headroom(p))).catch(()=>[]);
      if (id!==revision || !box.contains(preview) || snapshot!==JSON.stringify(pair)) return;
      const trims=plan(...pair,...hr);
      if (!trims) {
        output.textContent=it?'Stima non disponibile o oltre 6 dB':'Incompatible slots, missing data or gap over 6 dB';
        return;
      }
      output.textContent=trims.map(t=>t.toFixed(1)+' dB').join(' / ');
      commit.disabled=false;
      commit.onclick=()=>{
        reset();
        const ok=snapshot===JSON.stringify(pair) && apply(pair,trims);
        output.textContent=ok?(it?'Salvato':'Saved'):(it?'Verifica slot e pareggio':'Check slots and enable level matching');
      };
    };
  }
  return {plan,mount};
})();
if (typeof module!=='undefined') module.exports=RCSlotAB;
