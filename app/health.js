// Read only the stored evidence. No distances inferred from a clock offset,
// and no claim about missing frames in recordings that were never saved.
(function(root){
  'use strict';
  const cal=root.CinemaCal||require('./calmath.js');
  const labels=['L','R','C','LFE','Ls','Rs','Lb','Rb','Sub 2','Sub 3','Sub 4','Sub 5','Sub 6'];
  function inspect(m,channels,minSnr=12){
    const positions=Array.isArray(m?.positions)?m.positions:[], rows=[];
    channels=[...new Set(Array.isArray(channels)?channels:[])].filter(k=>Number.isInteger(k)&&k>=0&&k<labels.length);
    const main=channels.filter(k=>k<8&&k!==3), ref=positions[0];
    const valid=Number.isFinite, rate=valid(m?.fs)&&m.fs>0&&m.fs<=768000;
    function impulse(x){
      if(!rate||typeof x?.ir!=='string'||!x.ir)return null;
      try{
        const ir=cal.irDec(x.ir);
        return ir.every(valid)&&ir.some(v=>v!==0)?ir:null;
      }catch{return null}
    }
    // Keep usable pairs even when another channel is missing. The solver
    // applies its stricter correlation threshold to single-point evidence.
    const impulses=positions.map(p=>{
      const ch={};
      for(const k of main)if(impulse(p?.ch?.[k]))ch[k]=p.ch[k];
      return {ch};
    });
    let polarity=null;
    if(impulses.some(p=>[0,4,6].some(k=>p.ch[k]&&p.ch[k+1]))){
      try{
        polarity=cal.polarityCheck(impulses,main,m.fs).map(x=>({
          channels:[labels[x.k],labels[x.k2]].filter(Boolean),opposite:x.opp,total:x.n
        }));
      }catch{ /* Missing or incompatible impulse format. */ }
    }
    positions.forEach((p,i)=>{
      if(!p||typeof p!=='object'||Array.isArray(p))return;
      const problems=[],unknown=[],snr=[],missing=[],weak=[],below=[],late=[];
      for(const k of channels){
        const x=p.ch?.[k],name=labels[k];
        if(!x||typeof x!=='object'||Array.isArray(x)){missing.push(name);continue}
        if(main.includes(k)&&!impulses[i].ch[k])unknown.push(name);
        if(valid(x.snr)){
          snr.push(x.snr);
          if(x.snr<minSnr)below.push(name);
          else if(x.snr<25)weak.push(name);
        }
        if(k===3||k>=8){
          const ir=impulse(x);
          if(!ir){unknown.push(name);continue}
          try{
            const ms=cal.lateOnset(ir,m.fs,valid(x.snr)?x.snr:undefined);
            if(valid(ms)&&ms>0)late.push({name,ms});
          }catch{unknown.push(name)}
        }
      }
      const safe=!!p.tb;   // 3.21.0: differenze d'arrivo prese con le casse insieme, uno scivolamento durante lo sweep non conta più
      const timing=safe?true:typeof p.tref?.ok==='boolean' && valid(p.tref.ms)?p.tref.ok:null;
      const repeats=safe&&p.rep?true:Number.isInteger(p.rep?.n) && p.rep.n>=2 && typeof p.rep.ok==='boolean' && valid(p.rep.ms)?p.rep.ok:null;
      if(missing.length)problems.push('missing');
      if(below.length)problems.push('below');
      if(weak.length)problems.push('weak');
      if(timing===false)problems.push('clock');
      if(repeats===false)problems.push('repeat');
      if(late.length)problems.push('onset');
      if(!channels.length)unknown.push('channels');
      if(timing===null)unknown.push('clock');
      if((!i||p.rep)&&repeats===null)unknown.push('repeat');
      if(snr.length+missing.length<channels.length)unknown.push('SNR');
      const usable=main.filter(k=>valid(p.ch?.[k]?.arr)&&valid(ref?.ch?.[k]?.arr));
      const delta=i&&usable.length>=2?cal.pointShift(p,ref,usable):null;
      const shift=valid(delta?.ms)&&valid(delta.d)?delta:null;
      if(i&&!shift)unknown.push('shift');
      if(shift?.d>cal.PT_FAR)problems.push(shift.common?'offset':'shift');
      rows.push({point:i+1,found:channels.length-missing.length,expected:channels.length,
        minSnr:snr.length?Math.min(...snr):null,clockMs:timing===null?null:p.tref?.ms??null,
        repeatMs:repeats===null?null:p.rep.ms,shiftMs:shift?.ms??null,
        problems,unknown,missing,below,weak,late});
    });
    return {rows,polarity};
  }
  if(typeof module==='object'&&module.exports){module.exports=inspect;return}
  root.RCHealth=function(host,m,channels,minSnr,save){
    if(!host||!Array.isArray(channels)||!channels.length||!Array.isArray(m?.positions)||!m.positions.some(Boolean))return;
    const T=(en,it,de)=>({it,de})[root.RC_LANG]||en;
    const title=T('Calibration health: every point checked','Qualità della misura: controllo di ogni punto','Messqualität: jeder Punkt geprüft');
    const panel=document.createElement('details');panel.id='rcHealth';
    panel.innerHTML='<summary>'+title+'</summary><section></section>';
    host.append(panel);
    panel.ontoggle=()=>{
      if(!panel.open)return;
      const report=inspect(m,channels,minSnr),{rows,polarity}=report;
      const review=T('Review','Verifica','Prüfen'),partial=T('Partial','Parziale','Teilweise');
      const messages={
        missing:T('Missing channels','Canali mancanti','Fehlende Kanäle'),
        below:T('Below SNR minimum','Sotto la soglia SNR','Unter SNR-Grenze'),
        weak:T('Low SNR','SNR basso','Niedriger SNR'),
        clock:T('Clock jump','Salto di tempo','Zeitsprung'),
        repeat:T('Repeat mismatch','Passate discordanti','Abweichende Durchgänge'),
        offset:T('Common time offset','Scarto comune','Gemeinsamer Versatz'),
        shift:T('Check position','Controlla la posizione','Position prüfen'),
        onset:T('Uncertain sub arrival','Arrivo del sub dubbio','Unsichere Sub-Ankunft')
      };
      const fmt=n=>n==null?'—':String(+n.toFixed(3));
      const issues=rows.filter(r=>r.problems.length);
      const card=(v,k)=>'<div><strong>'+v+'</strong> '+k+'</div>';
      const detail=(r,k)=>messages[k]+' '+(k==='onset'?r.late.map(x=>x.name+' ('+x.ms+' ms)').join(', '):(r[k]||[]).join(', '));
      const box=panel.querySelector('section');
      box.innerHTML='<div class="rhCards">'+card(rows.length,T('Saved points','Punti salvati','Messpunkte'))+
        card(rows.reduce((n,r)=>n+r.found,0),T('Channels recorded','Canali registrati','Kanalmessungen'))+
        card(issues.length,review)+'</div>'+
        '<div style="overflow:auto"><table><thead><tr><th>'+T('Point','Punto','Punkt')+'</th><th>CH</th><th>Min SNR · dB</th><th>'+T('Clock','Tempo','Takt')+' · ms</th><th>'+T('Repeat','Passate','Streuung')+' · ms</th><th>Δ P1 · ms</th><th>'+T('Status','Stato','Status')+'</th></tr></thead><tbody>'+
        rows.map(r=>'<tr><th>P'+r.point+'</th><td>'+r.found+'/'+r.expected+'</td><td>'+fmt(r.minSnr)+'</td><td>'+fmt(r.clockMs)+'</td><td>'+fmt(r.repeatMs)+'</td><td>'+fmt(r.shiftMs)+'</td><td class="'+(r.problems.length?'rhWarn':r.unknown.length?'':'rhOk')+'">'+(r.problems.length?review:r.unknown.length?partial:'OK')+'</td></tr>').join('')+
        '</tbody></table></div>'+
        issues.map(r=>'<p class="rhWarn">P'+r.point+' · '+r.problems.map(k=>detail(r,k)).join(' / ')+'</p>').join('')+
        '<p>'+T('Polarity','Polarità','Polarität')+' · '+(polarity===null?'—':polarity.length?review+' '+polarity.map(x=>x.channels.join('/')+' ('+x.opposite+'/'+x.total+')').join(', '):T('No warning','Nessun avviso','Keine Warnung'))+'</p>'+
        '<small>'+T('Δ P1 is the median arrival change, not distance. Dashes indicate unavailable checks. Only saved points are included.','Δ P1 è la variazione mediana di arrivo, non la distanza. Trattino: controllo non disponibile. Solo punti salvati.','Δ P1 ist die mediane Laufzeitänderung, keine Entfernung. Strich: keine Daten. Nur gespeicherte Punkte.')+'</small>'+
        '<div><button type="button" class="sm">'+T('Export summary','Esporta riepilogo','Bericht speichern')+' · JSON</button></div>';
      box.querySelector('button').onclick=()=>save('roomcurve-health.json',JSON.stringify(report,null,2));
    };
  };
})(typeof window==='undefined'?globalThis:window);
