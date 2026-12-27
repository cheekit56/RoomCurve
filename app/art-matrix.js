// Exclusions can narrow the solver's candidate set, never expand it.
const RCArtMatrix = (() => {
  function eligible(a,j,s,mains) {
    if (s!==3 && s<8) return mains.includes(s);
    if (!a.stereo || j===2 || j===3) return true;
    const side=a.sides?.[s] || 'C';
    return side==='C' || (side==='L' && [0,4,6].includes(j)) ||
      (side==='R' && [1,5,7].includes(j));
  }

  function allowed(a,j,s,mains,subs) {
    if (!subs.includes(s) && !mains.includes(s)) return false;
    if (!eligible(a,j,s,mains)) return false;
    if (a.exclude?.[j+'-'+s]!==true) return true;
    // A layout or side change may remove the last remaining sub.
    return subs.includes(s) && !subs.some(k =>
      eligible(a,j,k,mains) && a.exclude[j+'-'+k]!==true);
  }

  const helpers=(a,outputs)=>a.on ? outputs.filter(k=>k!==3 && k<8 && (a.set==='all'||k<2)) : [];

  // Rebuild from the current layout, dropping stale, ineligible and redundant keys.
  function exclusions(a,channels,subs,outputs,mode='keep') {
    const mains=helpers(a,outputs), result={};
    for (const j of channels) for (const s of [...subs,...mains]) {
      if (!eligible(a,j,s,mains)) continue;
      const exclude=mode==='keep' ? !allowed(a,j,s,mains,subs) :
        mains.includes(s) && (mode==='subs' || (mode==='front' && s>1));
      if (exclude) result[j+'-'+s]=true;
    }
    return result;
  }

  function table(a,channels,subs,label,it,outputsAvailable=channels) {
    if (!subs.length) return '';
    const name=k=>String(label(k)).replaceAll('&','&amp;').replaceAll('<','&lt;')
      .replaceAll('>','&gt;').replaceAll('"','&quot;');
    const mains=helpers(a,outputsAvailable);
    const outputs=[...subs,...mains];
    const counts=outputs.map(()=>0);
    const rows=channels.map(j=>{
      let count=0;
      const cells=outputs.map((s,i)=>{
        const on=allowed(a,j,s,mains,subs);
        if (on) { count++; counts[i]++; }
        const locked=!eligible(a,j,s,mains) || (on && subs.includes(s) &&
          !subs.some(k=>k!==s && allowed(a,j,k,mains,subs)));
        return `<td><input type="checkbox" data-support="${j}-${s}"
          aria-label="${name(j)} → ${name(s)}"${on?' checked':''}${locked?' disabled':''}></td>`;
      });
      return '<tr><th scope="row">'+name(j)+' · '+(count<=1?'<span class="bad">'+count+' !</span>':count)+'</th>'+cells.join('')+'</tr>';
    });
    return `<details><summary>${it?'Chi aiuta chi: canale per canale':'Support matrix'}</summary>
      <p class="note">${it?'Riga: il canale. Colonna: la cassa che ne suona i bassi. Almeno un sub resta sempre acceso. Si ricalcola quando salvi.':
      'Source → output. Keep at least one eligible sub. Recomputed on slot save.'}</p>
      <div class="row">${[['all',it?'Tutte le casse':'All eligible'],['subs',it?'Solo sub':'Subs only'],
        ['front',it?'Frontali + sub':'Fronts + Subs']].map(([v,t])=>`<button type="button" class="sm" data-c="artPreset" data-v="${v}">${t}</button>`).join('')}</div>
      <div style="overflow:auto"><table class="peqt"><thead><tr><th>→</th>
      ${outputs.map((k,i)=>'<th scope="col">'+name(k)+' · '+(counts[i]||'<span class="bad">0 '+(it?'inattiva':'unused')+'</span>')+'</th>').join('')}</tr></thead>
      <tbody>${rows.join('')}</tbody></table></div></details>`;
  }
  return {eligible,allowed,exclusions,table};
})();
if (typeof module!=='undefined') module.exports=RCArtMatrix;
