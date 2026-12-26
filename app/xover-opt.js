// One LR4 frequency across bass-managed groups. Only consider frequencies
// at or above every measured floor. calui prefilters scores at the rounded
// recommendation, which is capped at 150 Hz and later replaced by the best
// score. Keep the original, uncapped floors separate for the shared search.
const RCXover = (() => {
  function rank(scores, overrides={}, floors={}) {
    const groups=Object.keys(scores).filter(g=>overrides[g]!=='large');
    if (!groups.length) return [];
    const rows=[];
    for (const hz of [60,70,80,90,100,110,120,150]) {
      if (groups.some(g=>g in floors && (!Number.isFinite(floors[g]) || hz<floors[g]))) continue;
      const values=groups.map(g=>scores[g]?.[hz]?.s);
      if (!values.every(Number.isFinite)) continue;
      const mean=values.reduce((a,b)=>a+b,0)/values.length;
      const worst=Math.max(...values);
      rows.push({hz,mean,worst,cost:(mean+worst)/2,groups});
    }
    return rows.sort((a,b)=>a.cost-b.cost || a.hz-b.hz);
  }

  function apply(c,rows) {
    const best=rows[0];
    if (!best || !c.bm?.on || best.groups.some(g=>c.bmx?.[g]==='large')) return false;
    c.bm.xover=best.hz;
    c.bmx={...c.bmx};
    for (const g of best.groups) c.bmx[g]=null;
    return true;
  }

  function panel(rows,it) {
    if (!rows.length) return '';
    return `<details><summary>${it?'Ottimizza incrocio comune':'Optimize shared crossover'} · ${rows[0].hz} Hz</summary>
      <p class="note">${it?
      'Media e massimo dei punteggi dei gruppi. Più basso è meglio. Sostituisce gli incroci dei gruppi, escluse le casse grandi.':
      'Average and worst group score, lower is better. Replaces group crossovers and keeps full-range groups.'}</p>
      <table class="peqt"><thead><tr><th>Hz</th><th>${it?'Media':'Avg'}</th><th>Max</th><th>½ (${it?'Media':'Avg'} + Max)</th></tr></thead>
      <tbody>${rows.map(r=>`<tr><th>${r.hz}</th><td>${r.mean.toFixed(2)}</td><td>${r.worst.toFixed(2)}</td><td>${r.cost.toFixed(2)}</td></tr>`).join('')}</tbody></table>
      <button class="sm" data-c="xoShared">${it?'Applica':'Apply'} ${rows[0].hz} Hz</button></details>`;
  }
  return {rank,apply,panel};
})();
if (typeof module!=='undefined') module.exports=RCXover;
