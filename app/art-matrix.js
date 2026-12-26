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

  function table(a,channels,subs,label,it,outputsAvailable=channels) {
    if (!subs.length) return '';
    const name=k=>String(label(k)).replaceAll('&','&amp;').replaceAll('<','&lt;')
      .replaceAll('>','&gt;').replaceAll('"','&quot;');
    const mains=a.on ? outputsAvailable.filter(k=>k!==3 && k<8 && (a.set==='all'||k<2)) : [];
    const outputs=[...subs,...mains];
    const rows=channels.map(j=>{
      const cells=outputs.map(s=>{
        const on=allowed(a,j,s,mains,subs);
        const locked=!eligible(a,j,s,mains) || (on && subs.includes(s) &&
          !subs.some(k=>k!==s && allowed(a,j,k,mains,subs)));
        return `<td><input type="checkbox" data-support="${j}-${s}"
          aria-label="${name(j)} → ${name(s)}"${on?' checked':''}${locked?' disabled':''}></td>`;
      });
      return '<tr><th scope="row">'+name(j)+'</th>'+cells.join('')+'</tr>';
    });
    return `<details open><summary>${it?'Matrice di supporto':'Support matrix'}</summary>
      <p class="note">${it?'Sorgente → uscita. Mantieni almeno un sub. Ricalcolo al salvataggio.':
      'Source → output. Keep at least one eligible sub. Recomputed on slot save.'}</p>
      <div style="overflow:auto"><table class="peqt"><thead><tr><th>→</th>
      ${outputs.map(k=>'<th scope="col">'+name(k)+'</th>').join('')}</tr></thead>
      <tbody>${rows.join('')}</tbody></table></div></details>`;
  }
  return {eligible,allowed,table};
})();
if (typeof module!=='undefined') module.exports=RCArtMatrix;
