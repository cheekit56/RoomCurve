// One LR4 frequency across bass-managed groups. Only consider frequencies
// above every measured extension floor, with a valid score for every group.
const RCXover = (() => {
  function rank(scores, overrides={}) {
    const groups=Object.keys(scores).filter(g=>overrides[g]!=='large');
    if (!groups.length) return [];
    const rows=[];
    for (const hz of [60,70,80,90,100,110,120,150]) {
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
    if (!best || !c.bm.on) return;
    c.bm.xover=best.hz;
    c.bmx={...c.bmx};
    for (const g of best.groups) c.bmx[g]=null;
  }

  function panel(rows,it) {
    if (!rows.length) return '';
    return `<details><summary>${it?'Ottimizza incrocio comune':'Optimize shared crossover'} · ${rows[0].hz} Hz</summary>
      <p class="note">${it?
      'Media e massimo dei punteggi dei gruppi. Più basso è meglio. Sostituisce gli incroci dei gruppi, escluse le casse grandi.':
      'Average and worst group score, lower is better. Replaces group crossovers and keeps full-range groups.'}</p>
      <table class="peqt"><thead><tr><th>Hz</th><th>Avg</th><th>Max</th><th>½ (Avg + Max)</th></tr></thead>
      <tbody>${rows.map(r=>`<tr><th>${r.hz}</th><td>${r.mean.toFixed(2)}</td><td>${r.worst.toFixed(2)}</td><td>${r.cost.toFixed(2)}</td></tr>`).join('')}</tbody></table>
      <button class="sm" data-c="xoShared">${it?'Applica':'Apply'} ${rows[0].hz} Hz</button></details>`;
  }
  return {rank,apply,panel};
})();
if (typeof module!=='undefined') module.exports=RCXover;
